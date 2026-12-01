"""Encrypted persistent SSH host key store backed by PG18 and local envelope crypto."""

from __future__ import annotations

import os
import sys
from pathlib import Path

import asyncpg
import asyncssh
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from onepam.core.crypto import EnvelopeCrypto

HOST_KEY_SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS pam_gateway_host_keys (
    id TEXT PRIMARY KEY,
    algorithm TEXT NOT NULL,
    encrypted_private_key TEXT NOT NULL,
    public_key TEXT NOT NULL,
    fingerprint TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
"""


def compute_ed25519_metadata(private_key_pem: str) -> tuple[str, str]:
    """Compute OpenSSH public key string and SHA-256 fingerprint for a PEM key."""
    ssh_key = asyncssh.import_private_key(private_key_pem)
    public_key = ssh_key.export_public_key().decode("utf-8").strip()
    fingerprint = ssh_key.get_fingerprint("sha256")
    return public_key, fingerprint


class HostKeyStore:
    """Loads, generates once, and persists encrypted Ed25519 SSH host keys."""

    def __init__(
        self,
        *,
        crypto: EnvelopeCrypto,
        storage_dir: str = "",
        pool: asyncpg.Pool | None = None,
    ) -> None:
        self.crypto = crypto
        self.storage_dir = storage_dir
        self._pool = pool
        self._cache: dict[str, tuple[str, str]] = {}

    def attach_pool(self, pool: asyncpg.Pool | None) -> None:
        """Attach shared PostgreSQL 18 connection pool."""
        self._pool = pool

    def _file_path(self, key_id: str) -> Path | None:
        if not self.storage_dir:
            return None
        safe_id = "".join(ch for ch in key_id if ch.isalnum() or ch in ("-", "_")) or "host"
        return Path(self.storage_dir) / f"ssh_host_{safe_id}.enc"

    async def load_or_create_ed25519(self, key_id: str = "native-ssh-gateway") -> tuple[str, str]:
        """Return persisted ``(private_key_pem, sha256_fingerprint)`` generating once if absent."""
        cached = self._cache.get(key_id)
        if cached is not None:
            return cached

        aad = f"onepam:ssh-host-key:{key_id}"

        if self._pool is not None:
            try:
                async with self._pool.acquire() as conn:
                    await conn.execute(HOST_KEY_SCHEMA_SQL)
                    row = await conn.fetchrow(
                        """
                        SELECT encrypted_private_key, fingerprint
                        FROM pam_gateway_host_keys
                        WHERE id = $1
                        """,
                        key_id,
                    )
                    if row is not None:
                        pem = self.crypto.decrypt_secret(row["encrypted_private_key"], aad=aad)
                        pair = (pem, str(row["fingerprint"]))
                        self._cache[key_id] = pair
                        return pair
            except Exception as exc:  # noqa: BLE001
                print(
                    f"[onepam-ssh-gw] HostKeyStore PG load skipped for {key_id}: {exc}",
                    file=sys.stderr,
                )

        file_path = self._file_path(key_id)
        if file_path is not None and file_path.is_file():
            try:
                ciphertext = file_path.read_text(encoding="utf-8").strip()
                pem = self.crypto.decrypt_secret(ciphertext, aad=aad)
                _, fp = compute_ed25519_metadata(pem)
                pair = (pem, fp)
                self._cache[key_id] = pair
                return pair
            except Exception as exc:  # noqa: BLE001
                print(
                    f"[onepam-ssh-gw] HostKeyStore file load failed ({file_path}): {exc}",
                    file=sys.stderr,
                )

        # Generate fresh Ed25519 host key once and encrypt/persist it
        priv = Ed25519PrivateKey.generate()
        pem = priv.private_bytes(
            encoding=serialization.Encoding.PEM,
            format=serialization.PrivateFormat.PKCS8,
            encryption_algorithm=serialization.NoEncryption(),
        ).decode("utf-8")
        public_key, fingerprint = compute_ed25519_metadata(pem)
        encrypted_pem = self.crypto.encrypt_secret(pem, aad=aad)

        if self._pool is not None:
            try:
                async with self._pool.acquire() as conn:
                    await conn.execute(HOST_KEY_SCHEMA_SQL)
                    await conn.execute(
                        """
                        INSERT INTO pam_gateway_host_keys (
                            id, algorithm, encrypted_private_key, public_key, fingerprint
                        ) VALUES ($1, $2, $3, $4, $5)
                        ON CONFLICT (id) DO NOTHING
                        """,
                        key_id,
                        "ssh-ed25519",
                        encrypted_pem,
                        public_key,
                        fingerprint,
                    )
            except Exception as exc:  # noqa: BLE001
                print(
                    f"[onepam-ssh-gw] HostKeyStore PG persist skipped for {key_id}: {exc}",
                    file=sys.stderr,
                )

        if file_path is not None:
            try:
                file_path.parent.mkdir(parents=True, exist_ok=True)
                fd = os.open(file_path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
                with os.fdopen(fd, "w", encoding="utf-8") as fh:
                    fh.write(encrypted_pem)
            except Exception as exc:  # noqa: BLE001
                print(
                    f"[onepam-ssh-gw] HostKeyStore file persist skipped ({file_path}): {exc}",
                    file=sys.stderr,
                )

        pair = (pem, fingerprint)
        self._cache[key_id] = pair
        return pair
