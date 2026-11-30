"""Unit tests for Step 2 (GA-2): target rotation drivers & client blueprint export/import."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest
from fastapi.testclient import TestClient

from onepam.accounts.drivers import PostgresRoleRotationDriver, select_rotation_driver
from onepam.accounts.rotator import CredentialRotator
from onepam.accounts.vault import (
    AccountRecordOut,
    LocalEnvelopeVault,
    OpenBaoVault,
    SSHCAIssuer,
    VaultAccountStore,
)
from onepam.audits.compliance import AuditChainService
from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.crypto import EnvelopeCrypto
from onepam.core.factory import create_app


@pytest.mark.asyncio
async def test_target_rotation_drivers_and_identifier_guard() -> None:
    """Verify PostgreSQL, SSH CA, OpenBao driver selection and SQL role validation."""
    key = generate_master_key()
    vault = VaultAccountStore(backend=LocalEnvelopeVault(EnvelopeCrypto(key)))
    await vault.seed_defaults()
    ssh_ca = SSHCAIssuer()

    pg_acc = next(a for a in vault.list_accounts() if a.asset_id == "ast:pg-core")
    k8s_acc = next(a for a in vault.list_accounts() if a.asset_id == "ast:k8s-ctrl")
    scada_acc = next(a for a in vault.list_accounts() if a.asset_id == "ast:scada-hmi")

    assert (
        select_rotation_driver(account=pg_acc, vault_store=vault, ssh_ca=ssh_ca).driver_name
        == "postgres_role"
    )
    assert (
        select_rotation_driver(account=k8s_acc, vault_store=vault, ssh_ca=ssh_ca).driver_name
        == "ssh_ca"
    )
    assert (
        select_rotation_driver(account=scada_acc, vault_store=vault, ssh_ca=ssh_ca).driver_name
        == "local_vault"
    )

    bao_vault = VaultAccountStore(
        backend=OpenBaoVault(base_url="http://openbao:8200", token="dev-token")
    )
    bao_driver = select_rotation_driver(account=pg_acc, vault_store=bao_vault)
    assert bao_driver.driver_name == "openbao_kv2"

    # Malicious PG role name rejected before opening connection
    pg_driver = PostgresRoleRotationDriver(vault_store=vault, target_dsn="postgresql://u:p@db/app")
    bad_acc = AccountRecordOut(
        id="ast:pg-core:bad;DROP",
        asset_id="ast:pg-core",
        username="bad; DROP TABLE users;--",
        privileged=True,
        auto_rotate_after_use=True,
    )
    with pytest.raises(ValueError, match="Invalid PostgreSQL role identifier"):
        await pg_driver.rotate(bad_acc, "SafePass!123")

    # Mocked live asyncpg role rotation uses parameterized pg_temp helper
    fake_conn = AsyncMock()
    with patch("asyncpg.connect", AsyncMock(return_value=fake_conn)):
        meta = await pg_driver.rotate(pg_acc, "NextSecret!2026")
        assert meta["target_applied"] is True
        assert fake_conn.execute.await_count == 2
        fake_conn.close.assert_awaited_once()

    # Rotator records driver_used in job & audit event
    await vault.reveal_secret(scada_acc.id)
    rotator = CredentialRotator(
        vault_store=vault,
        audit_service=AuditChainService(signing_key=key),
        ssh_ca=ssh_ca,
    )
    jobs = await rotator.drain_pending()
    assert len(jobs) == 1
    assert jobs[0].driver_used == "local_vault"


def test_blueprint_export_and_roundtrip_import_updates_stores() -> None:
    """Verify GET /api/v1/blueprint/export and POST /api/v1/blueprint/import round-trip cleanly."""
    app = create_app(
        settings=AirlockSettings(
            allowed_hosts=["testserver", "localhost"],
            master_key=generate_master_key(),
            database_url="",
            redis_url="",
        )
    )
    client = TestClient(app, base_url="http://localhost")
    with client:
        exported = client.get("/api/v1/blueprint/export")
        assert exported.status_code == 200
        bundle = exported.json()
        assert bundle["schema_version"] == "1.0"
        assert len(bundle["board"]["columns"]) == 5
        assert len(bundle["workflows"]) >= 2
        assert len(bundle["assets"]) >= 4
        assert len(bundle["runbooks"]) >= 4

        bundle["board"]["columns"][0]["cards"][0]["title"] = "Imported Hospital IdP"
        bundle["runbooks"].append(
            {
                "id": "rb-imported-hosp",
                "title": "Hospital HL7 Bastion Triage",
                "zone": "ot-scada",
                "commands": ["systemctl status hl7-relay"],
                "guidance": "Inspect HL7 queue before restart.",
            }
        )

        imported = client.post("/api/v1/blueprint/import", json=bundle)
        assert imported.status_code == 200
        re_exp = client.get("/api/v1/blueprint/export").json()
        assert re_exp["board"]["columns"][0]["cards"][0]["title"] == "Imported Hospital IdP"
        assert any(r["id"] == "rb-imported-hosp" for r in re_exp["runbooks"])

        chain = client.get("/api/v1/audits/verify").json()
        assert chain["valid"] is True
        assert chain["total_events"] >= 3
