"""TDD tests for Wave 3C: G&T Co-op / MSSP Multi-Node Fleet Dashboard & Alembic 0013."""

from __future__ import annotations

import importlib.util
from pathlib import Path
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from onepam.auth.tokens import issue_token
from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.factory import create_app

REPO_ROOT = Path(__file__).resolve().parents[2]


def _make_settings() -> AirlockSettings:
    return AirlockSettings(
        allowed_hosts=["testserver", "localhost", "127.0.0.1"],
        master_key=generate_master_key(),
        auth_enforced=True,
        embed_base_url="",
        openbao_url="",
    )


def _admin_headers(settings: AirlockSettings) -> dict[str, str]:
    tok = issue_token(
        subject="admin",
        role="SystemAdmin",
        zones=["*"],
        master_key_b64=settings.master_key,
    )
    return {"Authorization": f"Bearer {tok}"}


def test_fleet_multi_node_registration_poll_and_summary() -> None:
    """Verify multi-site registration, encrypted token masking, remote polling, and summary."""
    settings = _make_settings()
    app = create_app(settings=settings)
    headers = _admin_headers(settings)

    with TestClient(app) as client:
        reg1 = client.post(
            "/api/v1/fleet/nodes",
            headers=headers,
            json={
                "name": "Valley Electric Co-op",
                "region": "us-midwest",
                "sector": "electric_coop",
                "base_url": "https://valley-airlock.coop.local",
                "api_token": "secret-readonly-jwt-1",
            },
        )
        assert reg1.status_code == 200
        node1 = reg1.json()
        assert node1["has_token"] is True
        assert "secret-readonly-jwt-1" not in reg1.text

        reg2 = client.post(
            "/api/v1/fleet/nodes",
            headers=headers,
            json={
                "name": "Pine Water District",
                "region": "us-west",
                "sector": "water",
                "base_url": "https://pine-water.local",
            },
        )
        assert reg2.status_code == 200
        node2 = reg2.json()

        async def _mock_fetch(
            *,
            url: str,
            headers: dict[str, str],
            extra_ca_pems: list[str] | None = None,
        ) -> dict[str, object]:
            _ = extra_ca_pems
            if url.startswith("https://valley-airlock.coop.local"):
                assert headers.get("Authorization") == "Bearer secret-readonly-jwt-1"
                if url.endswith("/health"):
                    return {"status": "healthy", "active_sessions": 4, "edge_nodes_online": 3}
                if url.endswith("/api/v1/meta"):
                    return {"version": "2.5.0"}
                if url.endswith("/api/v1/admin/fips/status"):
                    return {"fips_mode_enabled": True}
            raise ConnectionError("Timed out dialing remote site")

        with patch.object(
            app.state.airlock.fleet_store,
            "_fetch_remote_json",
            new=AsyncMock(side_effect=_mock_fetch),
        ):
            poll_all = client.post("/api/v1/fleet/poll-all", headers=headers)
            assert poll_all.status_code == 200
            summary = poll_all.json()
            assert summary["total_nodes"] == 2
            assert summary["healthy_nodes"] == 1
            assert summary["unreachable_nodes"] == 1
            assert summary["fips_compliant_nodes"] == 1
            assert summary["total_active_sessions"] == 4
            assert summary["total_edge_nodes_online"] == 3

        deleted = client.delete(f"/api/v1/fleet/nodes/{node2['id']}", headers=headers)
        assert deleted.status_code == 200
        after_summary = client.get("/api/v1/fleet/summary", headers=headers).json()
        assert after_summary["total_nodes"] == 1


def test_alembic_0013_migration_chain_and_ddl() -> None:
    """Verify Alembic 0013 links from 0012 and creates pam_fleet_nodes cleanly."""
    mig_path = (
        REPO_ROOT
        / "api"
        / "alembic"
        / "versions"
        / "0013_v2_4_0_fleet_fips_db_proxy.py"
    )
    assert mig_path.exists()
    spec = importlib.util.spec_from_file_location("mig_0013", mig_path)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    assert mod.revision == "0013_v2_4_0_fleet_fips_db_proxy"
    assert mod.down_revision == "0012_v2_3_0_edge_scim_importers"
    assert "pam_fleet_nodes" in mig_path.read_text(encoding="utf-8")
