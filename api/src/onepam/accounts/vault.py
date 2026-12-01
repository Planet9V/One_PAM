"""Envelope AES-256-GCM vault, fail-closed OpenBao backend, and Ed25519 SSH CA issuer."""

from __future__ import annotations

import base64
import hashlib
import secrets
import struct
import sys
import time
from typing import TYPE_CHECKING, Any, Protocol

import asyncpg
import httpx
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import (
    Ed25519PrivateKey,
    Ed25519PublicKey,
)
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


def _ssh_string(data: bytes) -> bytes:
    """Encode a length-prefixed OpenSSH wire string."""
    return struct.pack(">I", len(data)) + data


def _ssh_uint32(val: int) -> bytes:
    """Encode an unsigned 32-bit big-endian integer."""
    return struct.pack(">I", val)


def _ssh_uint64(val: int) -> bytes:
    """Encode an unsigned 64-bit big-endian integer."""
    return struct.pack(">Q", val)


def _read_ssh_string(buf: bytes, offset: int) -> tuple[bytes, int]:
    """Decode one length-prefixed OpenSSH wire string from ``buf``."""
    if offset + 4 > len(buf):
        raise ValueError("Truncated OpenSSH string header")
    length = struct.unpack_from(">I", buf, offset)[0]
    start = offset + 4
    end = start + length
    if end > len(buf):
        raise ValueError("Truncated OpenSSH string payload")
    return buf[start:end], end


class SSHCAIssuer:
    """Ed25519 ephemeral SSH certificate / dynamic role issuer for ZSP access."""

    CERT_TYPE_STR = "ssh-ed25519-cert-v01@openssh.com"

    def __init__(
        self,
        *,
        host_key_store: Any | None = None,
        key_id: str = "ssh-user-ca",
    ) -> None:
        self._host_key_store = host_key_store
        self._key_id = key_id
        self._ca_key = Ed25519PrivateKey.generate()
        self._loaded = False

    def attach_host_key_store(self, host_key_store: Any | None) -> None:
        """Attach persistent ``HostKeyStore`` for Ed25519 user CA durability."""
        self._host_key_store = host_key_store

    async def ensure_loaded(self) -> None:
        """Load or create the persistent Ed25519 SSH user CA key via ``host_key_store``."""
        if self._host_key_store is None:
            return
        pem, _ = await self._host_key_store.load_or_create_ed25519(self._key_id)
        loaded = serialization.load_pem_private_key(pem.encode("utf-8"), password=None)
        if not isinstance(loaded, Ed25519PrivateKey):
            raise ValueError(f"Expected Ed25519 private key for {self._key_id}")
        self._ca_key = loaded
        self._loaded = True

    def ca_public_key_openssh(self) -> str:
        """Return the CA public key formatted for ``TrustedUserCAKeys``."""
        raw_pub = self._ca_key.public_key().public_bytes(
            encoding=serialization.Encoding.Raw,
            format=serialization.PublicFormat.Raw,
        )
        blob = _ssh_string(b"ssh-ed25519") + _ssh_string(raw_pub)
        return f"ssh-ed25519 {base64.b64encode(blob).decode('ascii')} eigenia-airlock-ca"

    def sign_ephemeral_certificate(
        self,
        *,
        username: str,
        asset_id: str,
        principal: str = "root",
        ttl_seconds: int = 900,
        user_public_key_raw: bytes | None = None,
    ) -> dict[str, object]:
        """Mint an RFC-compliant binary OpenSSH ``ssh-ed25519-cert-v01@openssh.com`` cert."""
        now = int(time.time())
        serial_int = secrets.randbits(63)
        serial = f"{serial_int:016x}"
        key_id = f"airlock:{username}:{asset_id}:{serial}"
        nonce = secrets.token_bytes(32)

        ephemeral_priv_pem: str | None = None
        if user_public_key_raw is None:
            subject_key = Ed25519PrivateKey.generate()
            subject_pub_raw = subject_key.public_key().public_bytes(
                encoding=serialization.Encoding.Raw,
                format=serialization.PublicFormat.Raw,
            )
            ephemeral_priv_pem = subject_key.private_bytes(
                encoding=serialization.Encoding.PEM,
                format=serialization.PrivateFormat.OpenSSH,
                encryption_algorithm=serialization.NoEncryption(),
            ).decode("utf-8")
        else:
            subject_pub_raw = user_public_key_raw

        valid_principals = _ssh_string(principal.encode("utf-8"))
        extensions = (
            _ssh_string(b"permit-pty")
            + _ssh_string(b"")
            + _ssh_string(b"permit-user-rc")
            + _ssh_string(b"")
        )
        ca_pub_raw = self._ca_key.public_key().public_bytes(
            encoding=serialization.Encoding.Raw,
            format=serialization.PublicFormat.Raw,
        )
        signature_key = _ssh_string(b"ssh-ed25519") + _ssh_string(ca_pub_raw)

        tbs = (
            _ssh_string(self.CERT_TYPE_STR.encode("ascii"))
            + _ssh_string(nonce)
            + _ssh_string(subject_pub_raw)
            + _ssh_uint64(serial_int)
            + _ssh_uint32(1)  # SSH_CERT_TYPE_USER
            + _ssh_string(key_id.encode("utf-8"))
            + _ssh_string(valid_principals)
            + _ssh_uint64(now)
            + _ssh_uint64(now + ttl_seconds)
            + _ssh_string(b"")  # critical options
            + _ssh_string(extensions)
            + _ssh_string(b"")  # reserved
            + _ssh_string(signature_key)
        )
        sig_raw = self._ca_key.sign(tbs)
        sig_wire = _ssh_string(b"ssh-ed25519") + _ssh_string(sig_raw)
        cert_wire = tbs + _ssh_string(sig_wire)
        cert_line = f"{self.CERT_TYPE_STR} {base64.b64encode(cert_wire).decode('ascii')} {key_id}"

        return {
            "serial": serial,
            "key_id": key_id,
            "principal": principal,
            "ttl_seconds": ttl_seconds,
            "valid_before": now + ttl_seconds,
            "certificate": cert_line,
            "ca_public_key": self.ca_public_key_openssh(),
            "fingerprint": hashlib.sha256(cert_wire).hexdigest()[:24],
            "ephemeral_private_key_pem": ephemeral_priv_pem,
        }

    def verify_certificate(self, cert_line: str) -> dict[str, object]:
        """Parse an OpenSSH Ed25519 cert line and cryptographically verify CA signature."""
        parts = cert_line.strip().split(" ", 2)
        if len(parts) < 2 or parts[0] != self.CERT_TYPE_STR:
            raise ValueError("Unsupported OpenSSH certificate header")
        raw = base64.b64decode(parts[1].encode("ascii"))

        off = 0
        cert_type, off = _read_ssh_string(raw, off)
        if cert_type.decode("ascii") != self.CERT_TYPE_STR:
            raise ValueError("Certificate type mismatch")
        _, off = _read_ssh_string(raw, off)  # nonce
        _, off = _read_ssh_string(raw, off)  # subject pubkey
        serial_int = struct.unpack_from(">Q", raw, off)[0]
        off += 8
        role_type = struct.unpack_from(">I", raw, off)[0]
        off += 4
        key_id_b, off = _read_ssh_string(raw, off)
        principals_b, off = _read_ssh_string(raw, off)
        valid_after = struct.unpack_from(">Q", raw, off)[0]
        valid_before = struct.unpack_from(">Q", raw, off + 8)[0]
        off += 16
        _, off = _read_ssh_string(raw, off)  # critical options
        _, off = _read_ssh_string(raw, off)  # extensions
        _, off = _read_ssh_string(raw, off)  # reserved
        sig_key_blob, off = _read_ssh_string(raw, off)
        tbs = raw[:off]
        sig_blob, off = _read_ssh_string(raw, off)
        if off != len(raw):
            raise ValueError("Trailing bytes in OpenSSH certificate")

        # Parse CA public key & Ed25519 signature bytes
        sk_off = 0
        _, sk_off = _read_ssh_string(sig_key_blob, sk_off)
        ca_pub_raw, _ = _read_ssh_string(sig_key_blob, sk_off)

        s_off = 0
        _, s_off = _read_ssh_string(sig_blob, s_off)
        sig_raw, _ = _read_ssh_string(sig_blob, s_off)

        Ed25519PublicKey.from_public_bytes(ca_pub_raw).verify(sig_raw, tbs)

        principals: list[str] = []
        p_off = 0
        while p_off < len(principals_b):
            p_bytes, p_off = _read_ssh_string(principals_b, p_off)
            principals.append(p_bytes.decode("utf-8"))

        return {
            "serial": f"{serial_int:016x}",
            "cert_type": role_type,
            "key_id": key_id_b.decode("utf-8"),
            "valid_principals": principals,
            "valid_after": valid_after,
            "valid_before": valid_before,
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

    async def _refresh_account_from_pg(
        self, account_id: str
    ) -> tuple[AccountRecordOut, str] | None:
        """Hydrate the latest vaulted account metadata and secret_ref from PG18."""
        if self._pool is None:
            return self._accounts.get(account_id)
        try:
            async with self._pool.acquire() as conn:
                rows = await conn.fetch(
                    """
                    SELECT id, asset_id, username, privileged, auto_rotate_after_use,
                           vault_backend, secret_ref, rotation_pending
                    FROM pam_accounts
                    WHERE id = $1
                    """,
                    account_id,
                )
            for row in rows or ():
                if str(row["id"]) == account_id:
                    record = AccountRecordOut(
                        id=str(row["id"]),
                        asset_id=str(row["asset_id"]),
                        username=str(row["username"]),
                        privileged=bool(row["privileged"]),
                        auto_rotate_after_use=bool(row["auto_rotate_after_use"]),
                        rotation_pending=bool(row["rotation_pending"]),
                        vault_backend=str(row["vault_backend"]),
                    )
                    entry = (record, str(row["secret_ref"]))
                    self._accounts[account_id] = entry
                    return entry
        except Exception as exc:  # noqa: BLE001
            print(
                f"[onepam-api] VaultAccountStore PG refresh skipped for {account_id}: {exc}",
                file=sys.stderr,
            )
        return self._accounts.get(account_id)

    async def get_account(self, account_id: str) -> AccountRecordOut | None:
        """Return fresh sanitized account metadata, refreshing from PG18 when attached."""
        entry = await self._refresh_account_from_pg(account_id)
        return entry[0] if entry is not None else None

    async def list_accounts_async(
        self, *, asset_id: str | None = None
    ) -> list[AccountRecordOut]:
        """Refresh accounts from PG18 when attached and list sanitized metadata."""
        if self._pool is not None:
            with_err = False
            try:
                async with self._pool.acquire() as conn:
                    rows = await conn.fetch(
                        """
                        SELECT id, asset_id, username, privileged, auto_rotate_after_use,
                               vault_backend, secret_ref, rotation_pending
                        FROM pam_accounts
                        ORDER BY id ASC
                        """
                    )
                for row in rows or ():
                    rec = AccountRecordOut(
                        id=str(row["id"]),
                        asset_id=str(row["asset_id"]),
                        username=str(row["username"]),
                        privileged=bool(row["privileged"]),
                        auto_rotate_after_use=bool(row["auto_rotate_after_use"]),
                        rotation_pending=bool(row["rotation_pending"]),
                        vault_backend=str(row["vault_backend"]),
                    )
                    self._accounts[rec.id] = (rec, str(row["secret_ref"]))
            except Exception as exc:  # noqa: BLE001
                with_err = True
                print(
                    f"[onepam-api] VaultAccountStore list refresh skipped: {exc}",
                    file=sys.stderr,
                )
            _ = with_err
        return self.list_accounts(asset_id=asset_id)

    async def reveal_secret(self, account_id: str) -> str:
        """Decrypt the credential for authorized KoKo brokering or Break-Glass checkout."""
        entry = await self._refresh_account_from_pg(account_id)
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
        entry = await self._refresh_account_from_pg(account_id)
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

    async def update_account(
        self,
        account_id: str,
        *,
        secret: str | None = None,
        privileged: bool | None = None,
        auto_rotate_after_use: bool | None = None,
        rotation_pending: bool | None = None,
    ) -> AccountRecordOut | None:
        """Update vaulted account metadata and/or rotate its stored secret."""
        entry = await self._refresh_account_from_pg(account_id)
        if entry is None:
            return None
        record, ref = entry
        if secret is not None and secret != "":
            ref = await self.backend.write_secret(record.id, secret)
        updated = record.model_copy(
            update={
                "privileged": record.privileged if privileged is None else privileged,
                "auto_rotate_after_use": (
                    record.auto_rotate_after_use
                    if auto_rotate_after_use is None
                    else auto_rotate_after_use
                ),
                "rotation_pending": (
                    record.rotation_pending if rotation_pending is None else rotation_pending
                ),
                "vault_backend": (
                    "openbao_kv2" if isinstance(self.backend, OpenBaoVault) else "local_aes_gcm"
                ),
            }
        )
        self._accounts[account_id] = (updated, ref)
        await self._persist_account(updated, ref)
        return updated

    async def delete_account(self, account_id: str) -> bool:
        """Delete a vaulted account from memory and PG18 ``pam_accounts``."""
        existed = self._accounts.pop(account_id, None) is not None
        if self._pool is not None:
            async with self._pool.acquire() as conn:
                res = await conn.execute("DELETE FROM pam_accounts WHERE id = $1", account_id)
                if isinstance(res, str) and res.endswith("1"):
                    existed = True
        return existed
