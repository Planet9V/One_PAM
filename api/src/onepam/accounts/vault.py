"""Envelope AES-256-GCM vault, fail-closed OpenBao backend, and Ed25519 SSH CA issuer."""

from __future__ import annotations

import base64
import hashlib
import json
import sys
import time
import uuid
from typing import TYPE_CHECKING, Protocol

import asyncpg
import httpx
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from pydantic import BaseModel, Field

from onepam.core.crypto import EnvelopeCrypto
from onepam.core.retry import async_retry

if TYPE_CHECKING:
    from onepam.core.config import AirlockSettings


class VaultUnavailableError(Exception):
    """Raised when a configured external vault is unreachable (fail-closed)."""


class VaultBackend(Protocol):
    """Protocol implemented by local AES-256-GCM and external fail-closed Vaults."""

    async def write_secret(self, path: str, secret: str) -> str:
        """Persist a secret and return an opaque storage reference or ciphertext."""

    async def read_secret(self, path: str, ref: str) -> str:
        """Retrieve plaintext secret from reference, failing closed on errors."""


class LocalEnvelopeVault:
    """Default local vault using per-record DEK + AES-256-GCM envelope encryption."""

    def __init__(self, crypto: EnvelopeCrypto) -> None:
        self.crypto = crypto

    async def write_secret(self, path: str, secret: str) -> str:
        """Encrypt secret with AAD bound to its account path."""
        return self.crypto.encrypt_secret(secret, aad=f"onepam:vault:{path}")

    async def read_secret(self, path: str, ref: str) -> str:
        """Decrypt and verify envelope ciphertext."""
        return self.crypto.decrypt_secret(ref, aad=f"onepam:vault:{path}")


class OpenBaoVault:
    """External OpenBao / Vault KVv2 backend strictly enforcing fail-closed behavior."""

    def __init__(
        self,
        *,
        base_url: str,
        token: str,
        mount: str = "secret",
        verify_ssl: bool = True,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self._token = token
        self.mount = mount.strip("/") or "secret"
        self.verify_ssl = verify_ssl

    async def write_secret(self, path: str, secret: str) -> str:
        """Write secret to OpenBao KVv2; never silently falls back to local storage."""
        url = f"{self.base_url}/v1/{self.mount}/data/{path.lstrip('/')}"
        headers = {"X-Vault-Token": self._token}

        async def _call() -> str:
            async with httpx.AsyncClient(timeout=5.0, verify=self.verify_ssl) as client:
                resp = await client.post(url, headers=headers, json={"data": {"value": secret}})
                resp.raise_for_status()
                return f"openbao://{path}"

        try:
            return await async_retry(_call, max_attempts=3, operation_name="openbao_write")
        except Exception as exc:  # noqa: BLE001
            print(f"[onepam-api] OpenBao fail-closed write error: {exc}", file=sys.stderr)
            raise VaultUnavailableError(f"OpenBao unavailable (fail-closed): {exc}") from exc

    async def read_secret(self, path: str, ref: str) -> str:
        """Read secret from OpenBao KVv2; fails closed on any HTTP/TLS/connectivity error."""
        url = f"{self.base_url}/v1/{self.mount}/data/{path.lstrip('/')}"
        headers = {"X-Vault-Token": self._token}

        async def _call() -> str:
            async with httpx.AsyncClient(timeout=5.0, verify=self.verify_ssl) as client:
                resp = await client.get(url, headers=headers)
                resp.raise_for_status()
                return str(resp.json()["data"]["data"]["value"])

        try:
            return await async_retry(_call, max_attempts=3, operation_name="openbao_read")
        except Exception as exc:  # noqa: BLE001
            print(f"[onepam-api] OpenBao fail-closed read error: {exc}", file=sys.stderr)
            raise VaultUnavailableError(f"OpenBao unavailable (fail-closed): {exc}") from exc


def build_vault_backend(cfg: AirlockSettings, crypto: EnvelopeCrypto) -> VaultBackend:
    """Select OpenBao KVv2 when configured (fail-closed) or LocalEnvelopeVault otherwise."""
    if cfg.openbao_url.strip():
        if not cfg.openbao_token.strip():
            raise ValueError(
                "AIRLOCK_OPENBAO_TOKEN is required when AIRLOCK_OPENBAO_URL is set"
            )
        return OpenBaoVault(
            base_url=cfg.openbao_url,
            token=cfg.openbao_token,
            mount=cfg.openbao_mount,
            verify_ssl=cfg.verify_ssl,
        )
    return LocalEnvelopeVault(crypto)


class SSHCAIssuer:
    """Ed25519 ephemeral SSH certificate / dynamic role issuer for ZSP access."""

    def __init__(self) -> None:
        self._ca_key = Ed25519PrivateKey.generate()

    def sign_ephemeral_certificate(
        self,
        *,
        username: str,
        asset_id: str,
        principal: str = "root",
        ttl_seconds: int = 900,
    ) -> dict[str, object]:
        """Mint a short-lived signed ephemeral SSH certificate metadata envelope."""
        now = int(time.time())
        serial = uuid.uuid4().hex[:16]
        claims = {
            "serial": serial,
            "key_id": f"airlock:{username}:{asset_id}:{serial}",
            "valid_principals": [principal],
            "valid_after": now,
            "valid_before": now + ttl_seconds,
        }
        body = json.dumps(claims, sort_keys=True, separators=(",", ":")).encode("utf-8")
        sig = base64.urlsafe_b64encode(self._ca_key.sign(body)).decode("ascii")
        cert_blob = f"ssh-ed25519-cert-airlock-v1 {base64.urlsafe_b64encode(body).decode()} {sig}"
        return {
            "serial": serial,
            "principal": principal,
            "ttl_seconds": ttl_seconds,
            "valid_before": now + ttl_seconds,
            "certificate": cert_blob,
            "fingerprint": hashlib.sha256(body).hexdigest()[:24],
        }


class AccountRecordIn(BaseModel):
    """Input payload creating a vaulted privileged target account."""

    asset_id: str
    username: str
    secret: str = Field(min_length=1)
    privileged: bool = True
    auto_rotate_after_use: bool = False


class AccountRecordOut(BaseModel):
    """Sanitized vaulted account metadata (never exposes plaintext secret in listings)."""

    id: str
    asset_id: str
    username: str
    privileged: bool
    auto_rotate_after_use: bool
    rotation_pending: bool = False
    vault_backend: str = "local_aes_gcm"


class VaultAccountStore:
    """Stores privileged target credentials encrypted via ``VaultBackend``."""

    def __init__(self, *, backend: VaultBackend) -> None:
        self.backend = backend
        self._pool: asyncpg.Pool | None = None
        self._accounts: dict[str, tuple[AccountRecordOut, str]] = {}

    def attach_pool(self, pool: asyncpg.Pool | None) -> None:
        """Attach shared PostgreSQL pool."""
        self._pool = pool

    async def ensure_schema_and_load(self) -> None:
        """Create ``pam_accounts`` table if missing and hydrate or seed vaulted accounts."""
        if self._pool is None:
            await self.seed_defaults()
            return
        async with self._pool.acquire() as conn:
            await conn.execute(
                """
                CREATE TABLE IF NOT EXISTS pam_accounts (
                    id TEXT PRIMARY KEY,
                    asset_id TEXT NOT NULL,
                    username TEXT NOT NULL,
                    auth_mode TEXT NOT NULL DEFAULT 'vault_secret',
                    privileged BOOLEAN NOT NULL DEFAULT TRUE,
                    auto_rotate_after_use BOOLEAN NOT NULL DEFAULT FALSE,
                    vault_backend TEXT NOT NULL DEFAULT 'local_aes_gcm',
                    secret_ref TEXT NOT NULL,
                    secret_version INT NOT NULL DEFAULT 1,
                    rotation_pending BOOLEAN NOT NULL DEFAULT FALSE,
                    last_rotated_at TIMESTAMPTZ NOT NULL DEFAULT now()
                );
                """
            )
            rows = await conn.fetch(
                """
                SELECT id, asset_id, username, privileged, auto_rotate_after_use,
                       vault_backend, secret_ref, rotation_pending
                FROM pam_accounts
                ORDER BY id ASC
                """
            )
        if rows:
            for row in rows:
                record = AccountRecordOut(
                    id=row["id"],
                    asset_id=row["asset_id"],
                    username=row["username"],
                    privileged=bool(row["privileged"]),
                    auto_rotate_after_use=bool(row["auto_rotate_after_use"]),
                    rotation_pending=bool(row["rotation_pending"]),
                    vault_backend=row["vault_backend"],
                )
                self._accounts[record.id] = (record, row["secret_ref"])
            return
        await self.seed_defaults()

    async def _persist_account(self, record: AccountRecordOut, secret_ref: str) -> None:
        """Persist vaulted account metadata and encrypted reference to PostgreSQL."""
        if self._pool is None:
            return
        try:
            async with self._pool.acquire() as conn:
                await conn.execute(
                    """
                    INSERT INTO pam_accounts (
                        id, asset_id, username, auth_mode, privileged,
                        auto_rotate_after_use, vault_backend, secret_ref,
                        rotation_pending, last_rotated_at
                    ) VALUES (
                        $1, $2, $3, 'vault_secret', $4, $5, $6, $7, $8, now()
                    )
                    ON CONFLICT (id) DO UPDATE SET
                        privileged = EXCLUDED.privileged,
                        auto_rotate_after_use = EXCLUDED.auto_rotate_after_use,
                        vault_backend = EXCLUDED.vault_backend,
                        secret_ref = EXCLUDED.secret_ref,
                        secret_version = pam_accounts.secret_version + 1,
                        rotation_pending = EXCLUDED.rotation_pending,
                        last_rotated_at = now()
                    """,
                    record.id,
                    record.asset_id,
                    record.username,
                    record.privileged,
                    record.auto_rotate_after_use,
                    record.vault_backend,
                    secret_ref,
                    record.rotation_pending,
                )
        except Exception as exc:  # noqa: BLE001
            print(f"[onepam-api] VaultAccountStore persist skipped: {exc}", file=sys.stderr)

    async def seed_defaults(self) -> None:
        """Seed representative vaulted accounts using AES-256-GCM envelope encryption."""
        defaults = [
            AccountRecordIn(
                asset_id="ast:pg-core",
                username="pg_sre_jit",
                secret="EphemPG!Rotate#2026",
                privileged=True,
                auto_rotate_after_use=False,
            ),
            AccountRecordIn(
                asset_id="ast:scada-hmi",
                username="scada-breakglass",
                secret="OT!BreakGlass#991",
                privileged=True,
                auto_rotate_after_use=True,
            ),
            AccountRecordIn(
                asset_id="ast:k8s-ctrl",
                username="k8s-ops-ephem",
                secret="K8sCert!ShortTTL",
                privileged=True,
                auto_rotate_after_use=False,
            ),
        ]
        for item in defaults:
            key = f"{item.asset_id}:{item.username}"
            if key not in self._accounts:
                await self.upsert_account(item)

    async def upsert_account(self, payload: AccountRecordIn) -> AccountRecordOut:
        """Encrypt and persist a privileged account credential."""
        acc_id = f"{payload.asset_id}:{payload.username}"
        ref = await self.backend.write_secret(acc_id, payload.secret)
        record = AccountRecordOut(
            id=acc_id,
            asset_id=payload.asset_id,
            username=payload.username,
            privileged=payload.privileged,
            auto_rotate_after_use=payload.auto_rotate_after_use,
            vault_backend=(
                "openbao_kv2" if isinstance(self.backend, OpenBaoVault) else "local_aes_gcm"
            ),
        )
        self._accounts[acc_id] = (record, ref)
        await self._persist_account(record, ref)
        return record

    async def reveal_secret(self, account_id: str) -> str:
        """Decrypt the credential for authorized KoKo brokering or Break-Glass checkout."""
        entry = self._accounts.get(account_id)
        if entry is None:
            raise KeyError(f"Vaulted account '{account_id}' not found")
        record, ref = entry
        secret = await self.backend.read_secret(record.id, ref)
        if record.auto_rotate_after_use:
            updated = record.model_copy(update={"rotation_pending": True})
            self._accounts[account_id] = (updated, ref)
            await self._persist_account(updated, ref)
        return secret

    async def mark_rotated(self, account_id: str, new_secret: str) -> AccountRecordOut:
        """Rotate credential after Break-Glass session closure."""
        entry = self._accounts.get(account_id)
        if entry is None:
            raise KeyError(f"Vaulted account '{account_id}' not found")
        record, _ = entry
        new_ref = await self.backend.write_secret(record.id, new_secret)
        updated = record.model_copy(update={"rotation_pending": False})
        self._accounts[account_id] = (updated, new_ref)
        await self._persist_account(updated, new_ref)
        return updated

    def list_accounts(self, *, asset_id: str | None = None) -> list[AccountRecordOut]:
        """List sanitized vaulted accounts."""
        items = [rec for rec, _ in self._accounts.values()]
        if asset_id:
            items = [item for item in items if item.asset_id == asset_id]
        return items
