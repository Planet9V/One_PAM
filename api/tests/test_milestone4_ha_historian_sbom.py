"""Tests for Milestone 4 HA failover status, Historian SQL Proxy, and CycloneDX 1.6 SBOM."""

from __future__ import annotations

import importlib.util
from pathlib import Path
from unittest.mock import AsyncMock, patch

import pytest
from fastapi.testclient import TestClient

from onepam import __version__
from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.factory import create_app
from onepam.core.health import check_postgres_health
from onepam.gateways.historian_sql_proxy import (
    HistorianSQLBlockedError,
    HistorianSQLGuard,
    mask_sensitive_rows,
)


def _load_sbom_module():
    script_path = (
        Path(__file__).resolve().parents[2] / "scripts" / "generate_sbom_and_check_licenses.py"
    )
    spec = importlib.util.spec_from_file_location("sbom_gate", script_path)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


async def test_ha_health_status_and_prometheus_metrics() -> None:
    """Verify v2.1.1 metadata, HA role/lag fields, /api/v1/ha/status, and Prometheus gauges."""
    assert __version__ == "2.1.1"

    fake_conn = AsyncMock()
    fake_conn.fetchval = AsyncMock(side_effect=[1, True, 512])
    fake_conn.fetch = AsyncMock(return_value=[{"extname": "vector"}, {"extname": "ltree"}])
    fake_conn.close = AsyncMock()

    with patch("onepam.core.health.asyncpg.connect", new=AsyncMock(return_value=fake_conn)):
        pg = await check_postgres_health("postgresql+asyncpg://u:p@localhost/db")
    assert pg["healthy"] is True
    assert pg["ha_role"] == "standby"
    assert pg["replication_lag_bytes"] == 512

    settings = AirlockSettings(
        allowed_hosts=["testserver", "localhost"],
        master_key=generate_master_key(),
    )
    with TestClient(create_app(settings=settings)) as client:
        meta = client.get("/api/v1/meta")
        assert meta.status_code == 200
        assert meta.json()["version"] == "2.1.1"

        ha = client.get("/api/v1/ha/status")
        assert ha.status_code == 200
        assert ha.json()["architecture"] == "active-passive-2-node-vrrp"
        assert ha.json()["target_rto_seconds"] == 30

        metrics = client.get("/metrics").text
        assert "airlock_ha_is_primary" in metrics
        assert "airlock_ha_replication_lag_bytes" in metrics


def test_historian_sql_guard_masking_and_route() -> None:
    """Verify Read-Only SQL AST guard blocks writes, masks secrets, and logs audit hash."""
    assert (
        HistorianSQLGuard.validate_readonly("SELECT tag_name, value FROM tags;")
        == "SELECT tag_name, value FROM tags"
    )
    assert HistorianSQLGuard.validate_readonly(
        "WITH latest AS (SELECT * FROM tags) SELECT * FROM latest"
    ).startswith("WITH latest")

    for bad_sql in (
        "DROP TABLE tags",
        "UPDATE tags SET value = 0",
        "SELECT 1; DELETE FROM tags",
        "EXEC xp_cmdshell 'whoami'",
        "INSERT INTO tags VALUES ('x', 1)",
    ):
        with pytest.raises(HistorianSQLBlockedError):
            HistorianSQLGuard.validate_readonly(bad_sql)

    masked, cols = mask_sensitive_rows(
        ["tag", "password", "api_key"],
        [{"tag": "bus1", "password": "secret", "api_key": "k1"}],
    )
    assert cols == ["password", "api_key"]
    assert masked[0]["password"] == "***MASKED***"
    assert masked[0]["api_key"] == "***MASKED***"

    settings = AirlockSettings(
        allowed_hosts=["testserver", "localhost"],
        master_key=generate_master_key(),
    )
    with TestClient(create_app(settings=settings)) as client:
        bad = client.post(
            "/api/v1/proxy/historian/ast:pg-core/query",
            json={"sql": "DELETE FROM events"},
        )
        assert bad.status_code == 403

        ok = client.post(
            "/api/v1/proxy/historian/ast:pg-core/query",
            json={"sql": "SELECT tag_name, value FROM historian_tags", "max_rows": 10},
        )
        assert ok.status_code == 200
        body = ok.json()
        assert body["row_count"] >= 1
        assert "operator_token" in body["masked_columns"]
        assert body["rows"][0]["operator_token"] == "***MASKED***"


def test_cyclonedx_sbom_generator_and_forbidden_license_gate(tmp_path: Path) -> None:
    """Verify CycloneDX 1.6 BOM succeeds cleanly on repo and fails if GPL/AGPL injected."""
    sbom_mod = _load_sbom_module()
    repo_root = Path(__file__).resolve().parents[2]
    bom, violations = sbom_mod.build_cyclonedx_sbom(repo_root)
    assert bom["bomFormat"] == "CycloneDX"
    assert bom["specVersion"] == "1.6"
    assert violations == []

    # Verify injected GPLv3 KoKo image triggers non-zero gate failure
    (tmp_path / "api").mkdir()
    (tmp_path / "web").mkdir()
    (tmp_path / "docker").mkdir()
    (tmp_path / "api" / "pyproject.toml").write_text(
        '[project]\nname="x"\nversion="1.0"\ndependencies=[]\n',
        encoding="utf-8",
    )
    (tmp_path / "web" / "package.json").write_text('{"dependencies":{}}', encoding="utf-8")
    (tmp_path / "docker" / "docker-compose.yml").write_text(
        "services:\n  koko:\n    image: jumpserver/koko:v5.2.1-ce\n",
        encoding="utf-8",
    )
    _, bad_violations = sbom_mod.build_cyclonedx_sbom(tmp_path)
    assert len(bad_violations) >= 1
    assert sbom_mod.main(["--repo-root", str(tmp_path), "--check"]) == 1
