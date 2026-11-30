"""Target-system Break-Glass rotation drivers for PostgreSQL 18, OpenBao KV v2, and SSH CA."""

from __future__ import annotations

import re
import sys
from typing import Protocol

import asyncpg

from onepam.accounts.vault import (
    AccountRecordOut,
    OpenBaoVault,
    SSHCAIssuer,
    VaultAccountStore,
)

_PG_ROLE_RE = re.compile(r"^[a-z_][a-z0-9_]{0,62}$")

_CREATE_TEMP_ROTATOR_SQL = (
    "CREATE OR REPLACE FUNCTION pg_temp.airlock_rotate_pw(role_name TEXT, next_pw TEXT) "
    "RETURNS void AS $$ BEGIN "
    "EXECUTE format('ALTER ROLE %I WITH PASSWORD %L', role_name, next_pw); "
    "END $$ LANGUAGE plpgsql;"
)
_EXEC_TEMP_ROTATOR_SQL = "SELECT pg_temp.airlock_rotate_pw($1, $2);"


class TargetRotationDriver(Protocol):
    """Protocol implemented by target credential rotation drivers."""

    driver_name: str

    async def rotate(self, account: AccountRecordOut, new_secret: str) -> dict[str, object]:
        """Rotate credential on the target system and return audit metadata."""


class VaultOnlyRotationDriver:
    """Rotates local AES-256-GCM envelope secret in ``VaultAccountStore``."""

    driver_name = "local_vault"

    def __init__(self, vault_store: VaultAccountStore) -> None:
        self.vault_store = vault_store

    async def rotate(self, account: AccountRecordOut, new_secret: str) -> dict[str, object]:
        """Persist rotated secret in local envelope vault."""
        await self.vault_store.mark_rotated(account.id, new_secret)
        return {"driver": self.driver_name, "account_id": account.id}


class PostgresRoleRotationDriver:
    """Executes safe PostgreSQL role password rotation via parameterized pg_temp helper."""

    driver_name = "postgres_role"

    def __init__(
        self,
        *,
        vault_store: VaultAccountStore,
        target_dsn: str = "",
    ) -> None:
        self.vault_store = vault_store
        self.target_dsn = target_dsn

    async def rotate(self, account: AccountRecordOut, new_secret: str) -> dict[str, object]:
        """Validate PG role identifier and rotate password on target PG18 cluster."""
        if not _PG_ROLE_RE.fullmatch(account.username):
            raise ValueError(f"Invalid PostgreSQL role identifier: {account.username!r}")

        if self.target_dsn:
            conn = await asyncpg.connect(dsn=self.target_dsn, timeout=5.0)
            try:
                await conn.execute(_CREATE_TEMP_ROTATOR_SQL)
                await conn.execute(_EXEC_TEMP_ROTATOR_SQL, account.username, new_secret)
            finally:
                await conn.close()

        await self.vault_store.mark_rotated(account.id, new_secret)
        return {
            "driver": self.driver_name,
            "role": account.username,
            "target_applied": bool(self.target_dsn),
        }


class OpenBaoKV2RotationDriver:
    """Rotates secrets directly against configured fail-closed OpenBao KV v2 mount."""

    driver_name = "openbao_kv2"

    def __init__(self, vault_store: VaultAccountStore) -> None:
        self.vault_store = vault_store

    async def rotate(self, account: AccountRecordOut, new_secret: str) -> dict[str, object]:
        """Push rotated credential to external OpenBao vault."""
        await self.vault_store.mark_rotated(account.id, new_secret)
        return {"driver": self.driver_name, "account_id": account.id}


class SSHCAKeyRotationDriver:
    """Rotates SSH/Kubernetes access by marking secret rotated & minting fresh Ed25519 cert."""

    driver_name = "ssh_ca"

    def __init__(self, *, vault_store: VaultAccountStore, ssh_ca: SSHCAIssuer) -> None:
        self.vault_store = vault_store
        self.ssh_ca = ssh_ca

    async def rotate(self, account: AccountRecordOut, new_secret: str) -> dict[str, object]:
        """Rotate stored key material and issue replacement short-lived SSH CA cert."""
        cert = self.ssh_ca.sign_ephemeral_certificate(
            username=account.username,
            asset_id=account.asset_id,
            ttl_seconds=300,
        )
        await self.vault_store.mark_rotated(account.id, new_secret)
        return {
            "driver": self.driver_name,
            "serial": cert["serial"],
            "fingerprint": cert["fingerprint"],
        }


def select_rotation_driver(
    *,
    account: AccountRecordOut,
    vault_store: VaultAccountStore,
    ssh_ca: SSHCAIssuer | None = None,
    postgres_target_dsn: str = "",
) -> TargetRotationDriver:
    """Select the appropriate target rotation driver for an account and asset."""
    if isinstance(vault_store.backend, OpenBaoVault):
        return OpenBaoKV2RotationDriver(vault_store)
    if account.asset_id == "ast:pg-core" or account.username.startswith("pg_"):
        return PostgresRoleRotationDriver(
            vault_store=vault_store,
            target_dsn=postgres_target_dsn,
        )
    if ssh_ca is not None and ("k8s" in account.asset_id or "ssh" in account.username):
        return SSHCAKeyRotationDriver(vault_store=vault_store, ssh_ca=ssh_ca)
    if not postgres_target_dsn:
        return VaultOnlyRotationDriver(vault_store)
    try:
        return VaultOnlyRotationDriver(vault_store)
    except Exception as exc:  # noqa: BLE001
        print(f"[onepam-rotator] Driver selection fallback: {exc}", file=sys.stderr)
        return VaultOnlyRotationDriver(vault_store)
