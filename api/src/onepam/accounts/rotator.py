"""Automated Break-Glass credential rotation worker for Eigenia Airlock ``--profile ops``."""

from __future__ import annotations

import asyncio
import secrets
import sys
import uuid
from datetime import UTC, datetime
from typing import Any

import asyncpg
from pydantic import BaseModel

from onepam.accounts.drivers import select_rotation_driver
from onepam.accounts.vault import SSHCAIssuer, VaultAccountStore, build_vault_backend
from onepam.audits.compliance import AuditChainService
from onepam.core.config import get_settings
from onepam.core.crypto import EnvelopeCrypto


class RotationJobOut(BaseModel):
    """Status record for a vaulted Break-Glass credential rotation job."""

    job_id: str
    account_id: str
    asset_id: str
    driver_used: str = "local_vault"
    status: str
    attempts: int
    last_error: str = ""
    created_at: str
    completed_at: str | None = None


class CredentialRotator:
    """Drains ``rotation_pending`` accounts using target drivers, retries, and audits."""

    def __init__(
        self,
        *,
        vault_store: VaultAccountStore,
        audit_service: AuditChainService,
        ssh_ca: SSHCAIssuer | None = None,
        postgres_target_dsn: str = "",
        asset_store: Any = None,
        verify_ssl: bool = True,
        production_mode: bool = False,
    ) -> None:
        self.vault_store = vault_store
        self.audit_service = audit_service
        self.ssh_ca = ssh_ca
        self.postgres_target_dsn = postgres_target_dsn
        self.asset_store = asset_store
        self.verify_ssl = verify_ssl
        self.production_mode = production_mode
        self._pool: asyncpg.Pool | None = None
        self._jobs: list[RotationJobOut] = []

    def attach_pool(self, pool: asyncpg.Pool | None) -> None:
        """Attach shared PostgreSQL connection pool for durable rotation job tracking."""
        self._pool = pool

    async def ensure_schema(self) -> None:
        """Ensure ``pam_rotation_jobs`` table exists and load recent rotation history."""
        if self._pool is None:
            return
        async with self._pool.acquire() as conn:
            await conn.execute(
                """
                CREATE TABLE IF NOT EXISTS pam_rotation_jobs (
                    job_id TEXT PRIMARY KEY,
                    account_id TEXT NOT NULL,
                    asset_id TEXT NOT NULL,
                    status TEXT NOT NULL DEFAULT 'pending',
                    attempts INT NOT NULL DEFAULT 0,
                    last_error TEXT NOT NULL DEFAULT '',
                    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                    completed_at TIMESTAMPTZ NULL
                );
                """
            )
            rows = await conn.fetch(
                """
                SELECT job_id, account_id, asset_id, status, attempts,
                       last_error, created_at, completed_at
                FROM pam_rotation_jobs
                ORDER BY created_at DESC
                LIMIT 50
                """
            )
        self._jobs = [
            RotationJobOut(
                job_id=row["job_id"],
                account_id=row["account_id"],
                asset_id=row["asset_id"],
                status=row["status"],
                attempts=row["attempts"],
                last_error=row["last_error"],
                created_at=row["created_at"].astimezone(UTC).isoformat(),
                completed_at=(
                    row["completed_at"].astimezone(UTC).isoformat()
                    if row["completed_at"]
                    else None
                ),
            )
            for row in rows
        ]

    async def _persist_job(self, job: RotationJobOut) -> None:
        """Upsert a rotation job status row into PostgreSQL."""
        if self._pool is None:
            return
        try:
            async with self._pool.acquire() as conn:
                await conn.execute(
                    """
                    INSERT INTO pam_rotation_jobs (
                        job_id, account_id, asset_id, status, attempts,
                        last_error, created_at, completed_at
                    ) VALUES ($1, $2, $3, $4, $5, $6, $7::timestamptz, $8::timestamptz)
                    ON CONFLICT (job_id) DO UPDATE SET
                        status = EXCLUDED.status,
                        attempts = EXCLUDED.attempts,
                        last_error = EXCLUDED.last_error,
                        completed_at = EXCLUDED.completed_at
                    """,
                    job.job_id,
                    job.account_id,
                    job.asset_id,
                    job.status,
                    job.attempts,
                    job.last_error,
                    datetime.fromisoformat(job.created_at),
                    datetime.fromisoformat(job.completed_at) if job.completed_at else None,
                )
        except Exception as exc:  # noqa: BLE001
            print(f"[onepam-rotator] Failed to persist rotation job: {exc}", file=sys.stderr)

    async def drain_pending(self) -> list[RotationJobOut]:
        """Rotate all ``rotation_pending`` accounts with 3-attempt retry and audit events."""
        pending = [acc for acc in self.vault_store.list_accounts() if acc.rotation_pending]
        executed: list[RotationJobOut] = []
        for account in pending:
            job_id = f"rot_{uuid.uuid4().hex[:12]}"
            created_ts = datetime.now(UTC).isoformat()
            attempts = 0
            last_error = ""
            rotated_ok = False

            asset = (
                self.asset_store.get_asset(account.asset_id)
                if self.asset_store is not None
                else None
            )
            for attempt in range(1, 4):
                attempts = attempt
                try:
                    new_secret = f"Rot!{secrets.token_urlsafe(18)}"
                    driver = select_rotation_driver(
                        account=account,
                        vault_store=self.vault_store,
                        ssh_ca=self.ssh_ca,
                        postgres_target_dsn=self.postgres_target_dsn,
                        asset=asset,
                        verify_ssl=self.verify_ssl,
                        production_mode=self.production_mode,
                    )
                    driver_meta = await driver.rotate(account, new_secret)
                    await self.audit_service.record_event(
                        event_category="vault",
                        actor="credential-rotator-ops",
                        zone="ot-scada" if "scada" in account.asset_id else "eu-prod",
                        action="credential_rotated",
                        target=account.id,
                        payload={
                            "job_id": job_id,
                            "asset_id": account.asset_id,
                            "driver_used": driver.driver_name,
                            "driver_meta": driver_meta,
                            "attempts": attempt,
                        },
                    )
                    rotated_ok = True
                    break
                except Exception as exc:  # noqa: BLE001
                    last_error = str(exc)
                    print(
                        f"[onepam-rotator] Rotation attempt {attempt}/3 failed for "
                        f"{account.id}: {exc}",
                        file=sys.stderr,
                    )
                    if attempt < 3:
                        await asyncio.sleep(0.05 * attempt)

            driver_name = select_rotation_driver(
                account=account,
                vault_store=self.vault_store,
                ssh_ca=self.ssh_ca,
                postgres_target_dsn=self.postgres_target_dsn,
                asset=asset,
                verify_ssl=self.verify_ssl,
                production_mode=self.production_mode,
            ).driver_name
            job = RotationJobOut(
                job_id=job_id,
                account_id=account.id,
                asset_id=account.asset_id,
                driver_used=driver_name,
                status="completed" if rotated_ok else "failed",
                attempts=attempts,
                last_error=last_error,
                created_at=created_ts,
                completed_at=datetime.now(UTC).isoformat(),
            )
            self._jobs.insert(0, job)
            self._jobs = self._jobs[:50]
            await self._persist_job(job)
            executed.append(job)

        return executed

    def list_jobs(self, limit: int = 50) -> list[RotationJobOut]:
        """Return recent Break-Glass rotation jobs newest first."""
        return self._jobs[:limit]


async def run_worker_loop() -> None:
    """Run the standalone ``--profile ops`` credential rotation worker polling PG18."""
    cfg = get_settings()
    dsn = cfg.database_url.replace("postgresql+asyncpg://", "postgresql://")
    pool = await asyncpg.create_pool(dsn=dsn, min_size=1, max_size=3, timeout=10.0)
    crypto = EnvelopeCrypto(cfg.master_key)
    vault_store = VaultAccountStore(backend=build_vault_backend(cfg, crypto))
    vault_store.attach_pool(pool)
    audit_service = AuditChainService(signing_key=cfg.master_key)
    audit_service.attach_pool(pool)
    from onepam.assets.store import AssetStore
    from onepam.gateways.ssh_host_keys import HostKeyStore

    asset_store = AssetStore()
    asset_store.attach_pool(pool)
    await asset_store.ensure_schema_and_seed()
    host_key_store = HostKeyStore(crypto=crypto, storage_dir=cfg.storage_dir, pool=pool)
    ssh_ca = SSHCAIssuer(host_key_store=host_key_store)
    await ssh_ca.ensure_loaded()
    rotator = CredentialRotator(
        vault_store=vault_store,
        audit_service=audit_service,
        ssh_ca=ssh_ca,
        postgres_target_dsn=cfg.postgres_target_dsn,
        asset_store=asset_store,
        verify_ssl=cfg.verify_ssl,
        production_mode=cfg.production_mode,
    )
    rotator.attach_pool(pool)

    try:
        await audit_service.ensure_loaded_or_seed()
        await rotator.ensure_schema()
        while True:
            await asset_store.ensure_schema_and_seed()
            await vault_store.ensure_schema_and_load()
            jobs = await rotator.drain_pending()
            if jobs:
                print(
                    f"[onepam-rotator] Drained {len(jobs)} Break-Glass rotation job(s).",
                    file=sys.stderr,
                )
            await asyncio.sleep(cfg.rotator_interval_seconds)
    finally:
        await pool.close()


if __name__ == "__main__":
    asyncio.run(run_worker_loop())
