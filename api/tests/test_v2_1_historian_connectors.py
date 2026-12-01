"""TDD tests for Milestone P2: external Historian read-only SQL connectors & fail-closed guard."""

from __future__ import annotations

import builtins
import sys
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from onepam.accounts.vault import AccountRecordIn, LocalEnvelopeVault, VaultAccountStore
from onepam.assets.store import AssetOut, AssetStore
from onepam.core.config import generate_master_key
from onepam.core.crypto import EnvelopeCrypto
from onepam.gateways.historian_sql_proxy import HistorianQueryProxy, HistorianSQLBlockedError


async def test_historian_external_postgres_readonly_tx_and_never_touches_internal_pool() -> None:
    """Verify PG historian resolves vaulted external DSN and runs READ ONLY transaction."""
    crypto = EnvelopeCrypto(generate_master_key())
    assets = AssetStore()
    await assets.create_asset(
        AssetOut(
            id="ast:ext-hist-pg",
            node_id="node-ot-scada",
            name="Substation Timescale Historian",
            address="172.30.5.10:5432",
            zone="ot-scada",
            gateway="airlock-historian-proxy",
            protocols=["PostgreSQL", "TimescaleDB"],
            platform="TimescaleDB",
            criticality=90,
            historian_engine="postgresql",
            historian_dsn_ref="ast:ext-hist-pg:hist_ro",
        )
    )
    vault = VaultAccountStore(backend=LocalEnvelopeVault(crypto))
    await vault.upsert_account(
        AccountRecordIn(
            asset_id="ast:ext-hist-pg",
            username="hist_ro",
            secret="postgresql://hist_ro:secret@172.30.5.10:5432/telemetry",
            privileged=False,
        )
    )

    tx_cm = AsyncMock()
    tx_cm.__aenter__ = AsyncMock(return_value=None)
    tx_cm.__aexit__ = AsyncMock(return_value=False)

    fake_conn = MagicMock()
    fake_conn.transaction = MagicMock(return_value=tx_cm)
    fake_conn.fetch = AsyncMock(
        return_value=[{"tag": "sub1.kv", "value": 13.8, "api_key": "secret-tok"}]
    )
    fake_conn.close = AsyncMock()

    poison_internal_pool = AsyncMock()
    proxy = HistorianQueryProxy(
        asset_store=assets,
        vault_store=vault,
        sandbox_fallback_enabled=False,
    )

    with patch(
        "onepam.gateways.historian_connectors.asyncpg.connect",
        new=AsyncMock(return_value=fake_conn),
    ) as mock_connect:
        out = await proxy.execute(
            asset_id="ast:ext-hist-pg",
            sql="SELECT tag, value, api_key FROM tags",
            pg_pool=poison_internal_pool,
            actor="elena",
        )

    assert poison_internal_pool.acquire.call_count == 0
    assert out.mode == "external-postgres-readonly-tx"
    assert out.rows[0]["api_key"] == "***MASKED***"
    assert mock_connect.call_args.kwargs["server_settings"]["default_transaction_read_only"] == "on"
    fake_conn.transaction.assert_called_once_with(readonly=True)
    fake_conn.close.assert_awaited_once()


async def test_historian_pi_web_api_and_fail_closed_when_unconfigured() -> None:
    """Verify PI Web API GET connector + masking and fail-closed 503 when DSN absent."""
    crypto = EnvelopeCrypto(generate_master_key())
    assets = AssetStore()
    await assets.create_asset(
        AssetOut(
            id="ast:pi-web",
            node_id="node-ot-scada",
            name="AVEVA PI Historian",
            address="172.30.5.20:443",
            zone="ot-scada",
            gateway="airlock-historian-proxy",
            protocols=["HTTPS"],
            platform="AVEVA PI",
            criticality=90,
            http_url="https://pi.ot.internal",
            historian_engine="pi_web_api",
            historian_dsn_ref="ast:pi-web:pi_ro",
        )
    )
    await assets.create_asset(
        AssetOut(
            id="ast:unconfigured-hist",
            node_id="node-ot-scada",
            name="Unconfigured Historian",
            address="172.30.5.30:5432",
            zone="ot-scada",
            gateway="airlock-historian-proxy",
            protocols=["PostgreSQL"],
            platform="PostgreSQL",
            criticality=80,
        )
    )
    vault = VaultAccountStore(backend=LocalEnvelopeVault(crypto))
    await vault.upsert_account(
        AccountRecordIn(
            asset_id="ast:pi-web",
            username="pi_ro",
            secret="pi-bearer-token-2026",
            privileged=False,
        )
    )

    resp = MagicMock()
    resp.raise_for_status = MagicMock()
    resp.json = MagicMock(
        return_value={
            "Items": [
                {"Tag": "TURBINE.RPM", "Value": 3600, "password_hash": "leak"},
            ]
        }
    )
    fake_http = AsyncMock()
    fake_http.__aenter__ = AsyncMock(return_value=fake_http)
    fake_http.__aexit__ = AsyncMock(return_value=False)
    fake_http.get = AsyncMock(return_value=resp)

    proxy = HistorianQueryProxy(
        asset_store=assets,
        vault_store=vault,
        sandbox_fallback_enabled=False,
    )
    with patch("onepam.gateways.historian_connectors.httpx.AsyncClient", return_value=fake_http):
        pi_out = await proxy.execute(asset_id="ast:pi-web", sql="SELECT * FROM streamsets")
    assert pi_out.mode == "pi-web-api-readonly"
    assert pi_out.rows[0]["Tag"] == "TURBINE.RPM"
    assert pi_out.rows[0]["password_hash"] == "***MASKED***"

    # Unconfigured historian must fail closed with 503 when sandbox_fallback_enabled=False
    with pytest.raises(HistorianSQLBlockedError) as exc_fc:
        await proxy.execute(asset_id="ast:unconfigured-hist", sql="SELECT 1")
    assert exc_fc.value.status_code == 503


async def test_historian_mssql_connector_optional_and_mocked_pytds() -> None:
    """Verify MSSQL connector executes read-only via pytds and fails closed if absent."""
    crypto = EnvelopeCrypto(generate_master_key())
    assets = AssetStore()
    await assets.create_asset(
        AssetOut(
            id="ast:mssql-hist",
            node_id="node-ot-scada",
            name="Wonderware MSSQL Historian",
            address="172.30.5.40:1433",
            zone="ot-scada",
            gateway="airlock-historian-proxy",
            protocols=["MSSQL"],
            platform="MSSQL",
            criticality=90,
            historian_engine="mssql",
            historian_dsn_ref="ast:mssql-hist:ww_ro",
            rotation_meta={"db_username": "ww_ro", "database": "Runtime"},
        )
    )
    vault = VaultAccountStore(backend=LocalEnvelopeVault(crypto))
    await vault.upsert_account(
        AccountRecordIn(
            asset_id="ast:mssql-hist",
            username="ww_ro",
            secret="MSSQLRead!2026",
            privileged=False,
        )
    )
    proxy = HistorianQueryProxy(
        asset_store=assets,
        vault_store=vault,
        sandbox_fallback_enabled=False,
    )

    fake_cur = MagicMock()
    fake_cur.description = [("TagName",), ("Value",), ("secret_salt",)]
    fake_cur.fetchall = MagicMock(return_value=[("FLOW.GPM", 412.5, "abc")])
    fake_cur.__enter__ = MagicMock(return_value=fake_cur)
    fake_cur.__exit__ = MagicMock(return_value=False)

    fake_conn = MagicMock()
    fake_conn.cursor = MagicMock(return_value=fake_cur)
    fake_conn.__enter__ = MagicMock(return_value=fake_conn)
    fake_conn.__exit__ = MagicMock(return_value=False)

    fake_pytds = SimpleNamespace(connect=MagicMock(return_value=fake_conn))
    with patch.dict(sys.modules, {"pytds": fake_pytds}):
        ms_out = await proxy.execute(
            asset_id="ast:mssql-hist",
            sql="SELECT TagName, Value FROM History",
        )
    assert ms_out.mode == "external-mssql-readonly"
    assert ms_out.rows[0]["TagName"] == "FLOW.GPM"
    assert ms_out.rows[0]["secret_salt"] == "***MASKED***"

    # Without pytds installed, raises explicit fail-closed 503
    real_import = builtins.__import__

    def _no_pytds(name, *args, **kwargs):
        if name == "pytds":
            raise ImportError("No module named 'pytds'")
        return real_import(name, *args, **kwargs)

    with patch.object(builtins, "__import__", side_effect=_no_pytds):
        with pytest.raises(HistorianSQLBlockedError) as exc_missing:
            await proxy.execute(asset_id="ast:mssql-hist", sql="SELECT 1")
        assert exc_missing.value.status_code == 503
