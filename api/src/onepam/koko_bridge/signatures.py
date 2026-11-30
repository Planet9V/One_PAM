"""HTTP signature + BOOTSTRAP_TOKEN verification with nonce replay protection for KoKo."""

from __future__ import annotations

import hashlib
import hmac
import time


class SignatureError(Exception):
    """Raised when a KoKo component request fails authentication or replays a nonce."""


class KoKoSignatureVerifier:
    """Validates KoKo ``BOOTSTRAP_TOKEN`` registrations and signed component requests."""

    def __init__(self, *, bootstrap_token: str, signing_key: str) -> None:
        self._bootstrap_token = bootstrap_token
        self._signing_key = signing_key.encode("utf-8")
        self._seen_nonces: dict[str, int] = {}

    def verify_bootstrap_token(self, presented: str) -> bool:
        """Verify initial KoKo registration token using constant-time comparison."""
        return bool(presented) and hmac.compare_digest(presented, self._bootstrap_token)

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
