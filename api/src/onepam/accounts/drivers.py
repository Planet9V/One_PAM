"""Target-system Break-Glass rotation drivers for PostgreSQL 18, OpenBao KV v2, and SSH CA."""

from __future__ import annotations

import re
from typing import TYPE_CHECKING, Protocol

import asyncpg

from onepam.accounts.drivers_targets import (
    ActiveDirectoryLDAPSRotationDriver,
    LinuxSSHRotationDriver,
    MSSQLRotationDriver,
    NetworkSwitchSSHRotationDriver,
)
from onepam.accounts.vault import (
    AccountRecordOut,
    OpenBaoVault,
    SSHCAIssuer,
    VaultAccountStore,
)
from onepam.core.logging import get_logger

_logger = get_logger(__name__)

if TYPE_CHECKING:
    from onepam.assets.store import AssetOut

__all__ = [
    "ActiveDirectoryLDAPSRotationDriver",
    "LinuxSSHRotationDriver",
    "MSSQLRotationDriver",
    "NetworkSwitchSSHRotationDriver",
    "OpenBaoDynamicDBDriver",
    "OpenBaoKV2RotationDriver",
    "PostgresRoleRotationDriver",
    "SSHCAKeyRotationDriver",
    "TargetRotationDriver",
    "VaultOnlyRotationDriver",
    "select_rotation_driver",
]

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
    asset: AssetOut | None = None,
    verify_ssl: bool = True,
    production_mode: bool = False,
) -> TargetRotationDriver:
    """Select the appropriate target rotation driver for an account and asset.

    When ``asset`` specifies ``rotation_protocol`` (or ``protocol``), the target driver
    is ALWAYS selected first so target-system rotation executes before syncing to
    ``VaultAccountStore`` / OpenBao.
    """
    if asset is not None:
        raw_rot_proto = str(getattr(asset, "rotation_protocol", "") or "").strip().lower()
        raw_proto = str(getattr(asset, "protocol", "") or "").strip().lower()
        proto = raw_rot_proto or raw_proto
        if proto:
            meta = getattr(asset, "rotation_meta", None) or {}
            host_fp = str(getattr(asset, "ssh_host_key_fingerprint", "") or "")
            if proto in {"linux_ssh", "ssh"}:
                return LinuxSSHRotationDriver(
                    vault_store=vault_store,
                    address=asset.address,
                    ssh_host_key_fingerprint=host_fp,
                    rotation_meta=meta,
                    production_mode=production_mode,
                )
            if proto in {"ad_ldaps", "ldaps"}:
                return ActiveDirectoryLDAPSRotationDriver(
                    vault_store=vault_store,
                    ldaps_url=str(meta.get("ldaps_url") or asset.address),
                    target_dn=str(meta.get("target_dn") or ""),
                    bind_dn=str(meta.get("bind_dn") or ""),
                    verify_ssl=verify_ssl,
                )
            if proto == "network_ssh":
                return NetworkSwitchSSHRotationDriver(
                    vault_store=vault_store,
                    address=asset.address,
                    vendor=str(meta.get("vendor") or "cisco_ie"),
                    ssh_host_key_fingerprint=host_fp,
                    production_mode=production_mode,
                )
            if proto == "mssql":
                return MSSQLRotationDriver(
                    vault_store=vault_store,
                    address=asset.address,
                    database=str(meta.get("database") or "master"),
                )
            if proto in {"postgres", "postgresql"}:
                return PostgresRoleRotationDriver(
                    vault_store=vault_store,
                    target_dsn=str(meta.get("target_dsn") or postgres_target_dsn),
                )
            if proto == "ssh_ca" and ssh_ca is not None:
                return SSHCAKeyRotationDriver(vault_store=vault_store, ssh_ca=ssh_ca)
            if proto == "openbao_kv2":
                return OpenBaoKV2RotationDriver(vault_store)
            if proto == "vault_only":
                return VaultOnlyRotationDriver(vault_store)
            if raw_rot_proto:
                raise ValueError(
                    f"Unsupported explicit rotation_protocol: {asset.rotation_protocol!r}"
                )

    if isinstance(vault_store.backend, OpenBaoVault):
        return OpenBaoKV2RotationDriver(vault_store)
    if account.asset_id == "ast:pg-core" or account.username.startswith("pg_"):
        return PostgresRoleRotationDriver(
            vault_store=vault_store,
            target_dsn=postgres_target_dsn,
        )
    if ssh_ca is not None and ("k8s" in account.asset_id or "ssh" in account.username):
        return SSHCAKeyRotationDriver(vault_store=vault_store, ssh_ca=ssh_ca)
    return VaultOnlyRotationDriver(vault_store)


class OpenBaoDynamicDBDriver:
    """Dynamic PostgreSQL/database credential lease issuer via OpenBao database secrets engine."""

    def __init__(
        self,
        *,
        base_url: str,
        token: str,
        mount: str = "database",
        verify_ssl: bool = True,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.token = token
        self.mount = mount.strip("/")
        self.verify_ssl = verify_ssl

    async def issue_dynamic_credentials(
        self,
        *,
        role: str,
        ttl_seconds: int = 1800,
    ) -> dict[str, object]:
        """Request ephemeral database credentials from OpenBao with 3x retry & fail-closed."""
        import httpx

        from onepam.accounts.vault import VaultUnavailableError
        from onepam.core.retry import async_retry

        if not self.base_url or not self.token:
            raise VaultUnavailableError("OpenBao dynamic database engine not configured")
        if not re.fullmatch(r"^[A-Za-z0-9_.-]{1,128}$", role) or ".." in role:
            raise ValueError(f"Invalid OpenBao dynamic DB role identifier: {role!r}")

        url = f"{self.base_url}/v1/{self.mount}/creds/{role}"
        headers = {"X-Vault-Token": self.token}

        async def _req() -> dict[str, object]:
            async with httpx.AsyncClient(timeout=6.0, verify=self.verify_ssl) as client:
                resp = await client.get(
                    url, params={"ttl": f"{ttl_seconds}s"}, headers=headers
                )
                resp.raise_for_status()
                body = resp.json()
            data = body.get("data", {})
            return {
                "role": role,
                "username": str(data.get("username", "")),
                "password": str(data.get("password", "")),
                "lease_id": str(body.get("lease_id", "")),
                "lease_duration": int(body.get("lease_duration", ttl_seconds)),
            }

        try:
            return await async_retry(
                _req, max_attempts=3, base_delay=0.25, operation_name="openbao_dyn_db"
            )
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-vault] OpenBao dynamic DB fail-closed error: {exc}")
            raise VaultUnavailableError(
                f"OpenBao dynamic DB credentials unavailable (fail-closed): {exc}"
            ) from exc

    async def revoke_lease(self, lease_id: str) -> None:
        """Revoke an active dynamic database lease on session close or JIT expiry."""
        import httpx

        from onepam.core.retry import async_retry

        if not self.base_url or not self.token or not lease_id:
            return
        url = f"{self.base_url}/v1/sys/leases/revoke"
        headers = {"X-Vault-Token": self.token}

        async def _revoke() -> None:
            async with httpx.AsyncClient(timeout=6.0, verify=self.verify_ssl) as client:
                resp = await client.put(url, json={"lease_id": lease_id}, headers=headers)
                resp.raise_for_status()

        try:
            await async_retry(
                _revoke, max_attempts=3, base_delay=0.25, operation_name="openbao_lease_revoke"
            )
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-vault] OpenBao lease revoke error: {exc}")
