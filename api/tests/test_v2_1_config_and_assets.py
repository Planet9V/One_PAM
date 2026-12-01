"""TDD unit tests for Milestone P0: schema 0008, asset field persistence & fail-closed guard."""

from __future__ import annotations

import importlib.util
from pathlib import Path
from unittest.mock import AsyncMock

import pytest

from onepam.assets.store import ASSET_SCHEMA_STATEMENTS, AssetOut, AssetStore
from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.factory import create_app


def _make_fake_pool(fetch_rows: list[dict[str, object]] | None = None):
    conn = AsyncMock()
    conn.execute = AsyncMock()
    conn.fetch = AsyncMock(side_effect=[[], fetch_rows or []])
    acquire_cm = AsyncMock()
    acquire_cm.__aenter__ = AsyncMock(return_value=conn)
    acquire_cm.__aexit__ = AsyncMock(return_value=False)
    pool = AsyncMock()
    pool.acquire = lambda: acquire_cm
    return pool, conn


async def test_asset_store_persists_all_ot_and_v2_1_fields() -> None:
    """Verify AssetStore SQL DDL, INSERT, SELECT, and upsert preserve all v2.1 asset fields."""
    ddl_joined = "\n".join(ASSET_SCHEMA_STATEMENTS)
    for col in (
        "read_only",
        "http_url",
        "serial_host",
        "serial_port",
        "historian_engine",
        "historian_dsn_ref",
        "ssh_host_key_fingerprint",
        "rotation_protocol",
        "rotation_meta",
    ):
        assert col in ddl_joined

    reloaded_rows = [
        {
            "id": "ast:rtac-01",
            "node_id": "node-ot-scada",
            "name": "Substation RTAC",
            "address": "172.30.1.10:22",
            "zone": "ot-scada",
            "gateway": "airlock-native-gw",
            "protocols": '["SSH/SFTP", "HTTPS OT Proxy"]',
            "platform": "Linux/RTAC",
            "criticality": 98,
            "read_only": True,
            "http_url": "https://172.30.1.10:8443",
            "serial_host": "172.30.1.11",
            "serial_port": 2217,
            "historian_engine": "postgresql",
            "historian_dsn_ref": "ast:rtac-01:dsn",
            "ssh_host_key_fingerprint": "SHA256:abc123",
            "rotation_protocol": "linux_ssh",
            "rotation_meta": '{"sudo": true}',
        }
    ]
    pool, conn = _make_fake_pool(fetch_rows=reloaded_rows)
    store = AssetStore()
    store.attach_pool(pool)
    await store.ensure_schema_and_seed()

    loaded = store.get_asset("ast:rtac-01")
    assert loaded is not None
    assert loaded.read_only is True
    assert loaded.http_url == "https://172.30.1.10:8443"
    assert loaded.serial_host == "172.30.1.11"
    assert loaded.serial_port == 2217
    assert loaded.historian_engine == "postgresql"
    assert loaded.historian_dsn_ref == "ast:rtac-01:dsn"
    assert loaded.ssh_host_key_fingerprint == "SHA256:abc123"
    assert loaded.rotation_protocol == "linux_ssh"
    assert loaded.rotation_meta == {"sudo": True}

    updated = AssetOut(
        id="ast:rtac-01",
        node_id="node-ot-scada",
        name="Substation RTAC",
        address="172.30.1.10:2222",
        zone="ot-scada",
        gateway="airlock-native-gw",
        protocols=["SSH/SFTP"],
        platform="Linux/RTAC",
        criticality=99,
        read_only=False,
        http_url="https://172.30.1.10:9443",
        serial_host="172.30.1.12",
        serial_port=2218,
        historian_engine="timescaledb",
        historian_dsn_ref="ast:rtac-01:hist",
        ssh_host_key_fingerprint="SHA256:xyz789",
        rotation_protocol="linux_ssh",
        rotation_meta={"sudo": False},
    )
    await store.create_asset(updated)
    last_call_args = conn.execute.call_args.args
    assert "historian_engine = EXCLUDED.historian_engine" in last_call_args[0]
    assert "timescaledb" in last_call_args
    assert '{"sudo": false}' in last_call_args


def test_production_mode_fail_closed_validation() -> None:
    """Verify fail-closed startup enforcement for dev secrets and sandbox fallbacks."""
    dev_cfg = AirlockSettings(master_key=generate_master_key())
    assert dev_cfg.effective_sandbox_fallback is True
    dev_cfg.validate_production_security()

    auth_only = AirlockSettings(
        master_key=generate_master_key(),
        auth_enforced=True,
        sandbox_fallback_enabled=False,
    )
    assert auth_only.effective_sandbox_fallback is False

    # Missing auth_enforced in production_mode
    with pytest.raises(RuntimeError, match="AIRLOCK_AUTH_ENFORCED=true"):
        create_app(
            settings=AirlockSettings(
                master_key=generate_master_key(),
                production_mode=True,
                auth_enforced=False,
                bootstrap_admin_password="StrongProdPassword!2026",
                bootstrap_token="strong-prod-bootstrap-token-999",
            )
        )

    # Default admin password rejected in production_mode
    with pytest.raises(RuntimeError, match="AIRLOCK_BOOTSTRAP_ADMIN_PASSWORD"):
        create_app(
            settings=AirlockSettings(
                master_key=generate_master_key(),
                production_mode=True,
                auth_enforced=True,
                bootstrap_token="strong-prod-bootstrap-token-999",
            )
        )

    # Default bootstrap token rejected in production_mode
    with pytest.raises(RuntimeError, match="AIRLOCK_BOOTSTRAP_TOKEN"):
        create_app(
            settings=AirlockSettings(
                master_key=generate_master_key(),
                production_mode=True,
                auth_enforced=True,
                bootstrap_admin_password="StrongProdPassword!2026",
            )
        )

    # Sandbox fallback explicitly enabled rejected in production_mode
    with pytest.raises(RuntimeError, match="AIRLOCK_SANDBOX_FALLBACK_ENABLED"):
        create_app(
            settings=AirlockSettings(
                master_key=generate_master_key(),
                production_mode=True,
                auth_enforced=True,
                bootstrap_admin_password="StrongProdPassword!2026",
                bootstrap_token="strong-prod-bootstrap-token-999",
                sandbox_fallback_enabled=True,
            )
        )

    # Hardened production config succeeds cleanly
    prod_app = create_app(
        settings=AirlockSettings(
            master_key=generate_master_key(),
            production_mode=True,
            auth_enforced=True,
            bootstrap_admin_password="StrongProdPassword!2026",
            bootstrap_token="strong-prod-bootstrap-token-999",
            allowed_hosts=["testserver", "localhost"],
        )
    )
    assert prod_app.state.airlock.settings.effective_sandbox_fallback is False


def test_alembic_0008_migration_loads_cleanly() -> None:
    """Verify Alembic 0008 revision metadata chains cleanly from 0007."""
    mig_path = (
        Path(__file__).resolve().parents[1]
        / "alembic"
        / "versions"
        / "0008_v2_1_0_production_cutover.py"
    )
    spec = importlib.util.spec_from_file_location("mig_0008", mig_path)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    assert mod.revision == "0008_v2_1_0_production_cutover"
    assert mod.down_revision == "0007_v1_2_0_schema_hygiene"
