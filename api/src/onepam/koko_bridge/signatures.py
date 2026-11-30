"""HTTP signature + BOOTSTRAP_TOKEN verification with nonce replay protection for KoKo."""

from __future__ import annotations

import base64
import hashlib
import hmac
import re
import time
from typing import Any

from fastapi import Depends, HTTPException, Request, WebSocket

from onepam.auth.rbac import get_current_principal, has_permission
from onepam.core.state import AirlockState, StateDep

_SIG_PARAM_RE = re.compile(r'(\w+)="([^"]*)"')


class SignatureError(Exception):
    """Raised when a KoKo component request fails authentication or replays a nonce."""


class KoKoSignatureVerifier:
    """Validates KoKo ``BOOTSTRAP_TOKEN`` registrations and signed component requests."""

    def __init__(self, *, bootstrap_token: str, signing_key: str) -> None:
        self._bootstrap_token = bootstrap_token
        self._signing_key = signing_key.encode("utf-8")
        self._seen_nonces: dict[str, int] = {}
        self._access_keys: dict[str, str] = {}
        self._pool: Any | None = None

    def attach_pool(self, pool: Any | None) -> None:
        """Attach shared PostgreSQL pool for persistent KoKo AccessKeys."""
        self._pool = pool

    async def ensure_schema_and_load(self) -> None:
        """Create ``koko_access_keys`` if missing and load persisted keys across restarts."""
        if self._pool is None:
            return
        async with self._pool.acquire() as conn:
            await conn.execute(
                """
                CREATE TABLE IF NOT EXISTS koko_access_keys (
                    key_id TEXT PRIMARY KEY,
                    secret TEXT NOT NULL,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
                );
                """
            )
            rows = await conn.fetch("SELECT key_id, secret FROM koko_access_keys")
        for row in rows:
            self._access_keys[str(row["key_id"])] = str(row["secret"])

    def verify_bootstrap_token(self, presented: str) -> bool:
        """Verify initial KoKo registration token using constant-time comparison."""
        return bool(presented) and hmac.compare_digest(presented, self._bootstrap_token)

    def register_access_key(self, key_id: str, secret: str) -> None:
        """Persist a registered KoKo component AccessKey ID/secret pair in memory."""
        if key_id and secret:
            self._access_keys[key_id] = secret

    async def register_access_key_async(self, key_id: str, secret: str) -> None:
        """Register AccessKey in memory and flush durably to PostgreSQL."""
        self.register_access_key(key_id, secret)
        if self._pool is not None and key_id and secret:
            async with self._pool.acquire() as conn:
                await conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS koko_access_keys (
                        key_id TEXT PRIMARY KEY,
                        secret TEXT NOT NULL,
                        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
                    );
                    """
                )
                await conn.execute(
                    """
                    INSERT INTO koko_access_keys (key_id, secret)
                    VALUES ($1, $2)
                    ON CONFLICT (key_id) DO UPDATE SET secret = EXCLUDED.secret
                    """,
                    key_id,
                    secret,
                )

    def sign_payload(self, *, nonce: str, timestamp: int, body: bytes) -> str:
        """Compute expected HMAC-SHA256 signature for KoKo/service-account requests."""
        msg = f"{timestamp}:{nonce}:".encode() + body
        return hmac.new(self._signing_key, msg, hashlib.sha256).hexdigest()

    def verify_nonce(self, nonce: str, *, ttl_seconds: int = 300) -> None:
        """Reject empty or replayed nonces within the active window."""
        if not nonce or len(nonce) < 8:
            raise SignatureError("Missing or too-short KoKo request nonce")
        now = int(time.time())
        expired = [k for k, ts in self._seen_nonces.items() if ts + ttl_seconds < now]
        for k in expired:
            self._seen_nonces.pop(k, None)
        if nonce in self._seen_nonces:
            raise SignatureError("Replayed KoKo request nonce rejected")
        self._seen_nonces[nonce] = now

    def verify_http_signature(
        self,
        *,
        auth_header: str,
        method: str,
        path_with_query: str,
        headers: dict[str, str],
    ) -> str | None:
        """Verify JumpServer ``sdk-go`` HTTP Signature (``Authorization: Signature ...``).

        Returns the authenticated ``keyId`` when valid, or ``None`` if invalid/unknown.
        """
        if not auth_header.startswith("Signature "):
            return None
        params = dict(_SIG_PARAM_RE.findall(auth_header.removeprefix("Signature ")))
        key_id = params.get("keyId", "")
        signature_b64 = params.get("signature", "")
        signed_headers = [h.strip().lower() for h in params.get("headers", "date").split() if h]
        secret = self._access_keys.get(key_id)
        if not key_id or not signature_b64 or not secret:
            return None

        lines: list[str] = []
        lower_headers = {k.lower(): v for k, v in headers.items()}
        for name in signed_headers:
            if name == "(request-target)":
                lines.append(f"(request-target): {method.lower()} {path_with_query}")
            else:
                lines.append(f"{name}: {lower_headers.get(name, '')}")
        signing_str = "\n".join(lines).encode("utf-8")
        expected_sig = base64.b64encode(
            hmac.new(secret.encode("utf-8"), signing_str, hashlib.sha256).digest()
        ).decode("ascii")
        if hmac.compare_digest(signature_b64, expected_sig):
            return key_id
        return None


async def verify_koko_ws_auth(websocket: WebSocket, state: AirlockState) -> bool:
    """Authenticate ``WS /ws/terminal-task/`` from KoKo component credentials."""
    auth_header = websocket.headers.get("authorization", "")
    verifier = state.koko_verifier
    if auth_header.startswith("BootstrapToken "):
        token = auth_header.removeprefix("BootstrapToken ").strip()
        return verifier.verify_bootstrap_token(token)
    if auth_header.startswith("Signature "):
        path = websocket.url.path
        if websocket.url.query:
            path = f"{path}?{websocket.url.query}"
        key_id = verifier.verify_http_signature(
            auth_header=auth_header,
            method="GET",
            path_with_query=path,
            headers=dict(websocket.headers),
        )
        return key_id is not None
    return not state.settings.auth_enforced


async def require_koko_component_auth(request: Request, state: StateDep) -> str:
    """Verify KoKo component auth (BootstrapToken, HTTP Signature, Airlock Sig, or SystemAdmin).

    Always rejects invalid component credentials; when ``auth_enforced=False`` and no
    credentials are supplied, preserves local dev/unit test continuity.
    """
    auth_header = request.headers.get("Authorization", "")
    verifier = state.koko_verifier

    if auth_header.startswith("BootstrapToken "):
        token = auth_header.removeprefix("BootstrapToken ").strip()
        if not verifier.verify_bootstrap_token(token):
            raise HTTPException(status_code=403, detail="Invalid KoKo BOOTSTRAP_TOKEN")
        return "koko:bootstrap"

    if auth_header.startswith("Signature "):
        path = request.url.path
        if request.url.query:
            path = f"{path}?{request.url.query}"
        key_id = verifier.verify_http_signature(
            auth_header=auth_header,
            method=request.method,
            path_with_query=path,
            headers=dict(request.headers),
        )
        if key_id is None:
            raise HTTPException(status_code=403, detail="Invalid KoKo HTTP Signature")
        return f"koko:{key_id}"

    sig_header = request.headers.get("X-Airlock-Signature", "")
    if sig_header:
        nonce = request.headers.get("X-Airlock-Nonce", "")
        ts_raw = request.headers.get("X-Airlock-Timestamp", "0")
        try:
            verifier.verify_nonce(nonce)
            ts_int = int(ts_raw)
        except (SignatureError, ValueError) as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc
        body = await request.body()
        expected = verifier.sign_payload(nonce=nonce, timestamp=ts_int, body=body)
        if not hmac.compare_digest(sig_header, expected):
            raise HTTPException(status_code=403, detail="Invalid X-Airlock-Signature")
        return f"koko:hmac:{nonce}"

    if auth_header.startswith("Bearer ") or "airlock_session" in request.cookies:
        principal = await get_current_principal(request, state)
        if not has_permission(principal.role, "assets:write", zones=principal.zones):
            raise HTTPException(status_code=403, detail="Insufficient privileges for KoKo bridge")
        return f"principal:{principal.username}"

    if state.settings.auth_enforced:
        raise HTTPException(status_code=401, detail="KoKo component authentication required")
    return "koko:dev-unenforced"


KoKoAuthDep = Depends(require_koko_component_auth)
