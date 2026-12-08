"""TDD tests for Airlock v2.3.0 Read-Only OT Discovery & CMDB Asset Importers and Alembic 0012."""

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


def test_ot_importers_sources_dry_run_commit_and_idempotent_updates() -> None:
    """Test Claroty, Dragos, Nozomi, NetBox, ServiceNow, CSV, JSON preview and commit flows."""
    settings = _make_settings()
    app = create_app(settings=settings)
    headers = _admin_headers(settings)

    with TestClient(app) as client:
        sources_resp = client.get("/api/v1/importers/sources", headers=headers)
        assert sources_resp.status_code == 200
        source_ids = {s["id"] for s in sources_resp.json()}
        assert source_ids == {
            "claroty",
            "dragos",
            "nozomi",
            "netbox",
            "servicenow",
            "csv",
            "json",
        }

        claroty_payload = {
            "assets": [
                {
                    "id": "cl-plc-1",
                    "name": "SIS-Trip-PLC",
                    "ip_list": ["10.44.1.10"],
                    "asset_type": "Safety PLC",
                    "purdue_level": "1",
                    "site_name": "ot-safety",
                }
            ]
        }
        prev_resp = client.post(
            "/api/v1/importers/preview",
            headers=headers,
            json={"source": "claroty", "payload": claroty_payload},
        )
        assert prev_resp.status_code == 200
        prev = prev_resp.json()
        assert prev["dry_run"] is True
        assert prev["created_count"] == 1
        assert prev["assets"][0]["read_only"] is True
        assert prev["assets"][0]["action"] == "create"
        assert len(prev["nodes_to_create"]) >= 1

        # Confirm AssetStore was NOT modified during dry-run preview
        assets_before = client.get("/api/v1/assets", headers=headers).json()
        assert all(a["name"] != "SIS-Trip-PLC" for a in assets_before)

        # Commit Claroty import -> creates ltree node + asset
        commit_resp = client.post(
            "/api/v1/importers/commit",
            headers=headers,
            json={"source": "claroty", "payload": claroty_payload},
        )
        assert commit_resp.status_code == 200
        committed = commit_resp.json()
        assert committed["dry_run"] is False
        assert committed["created_count"] == 1

        assets_after = client.get("/api/v1/assets", headers=headers).json()
        assert any(a["name"] == "SIS-Trip-PLC" and a["read_only"] is True for a in assets_after)

        # Second dry-run preview sees the existing asset as an idempotent update
        second_prev = client.post(
            "/api/v1/importers/preview",
            headers=headers,
            json={"source": "claroty", "payload": claroty_payload},
        ).json()
        assert second_prev["created_count"] == 0
        assert second_prev["updated_count"] == 1
        assert second_prev["assets"][0]["action"] == "update"

        # Test CSV normalization & commit
        csv_text = (
            "name,address,zone,protocols,site,platform\n"
            "Substation-RTU-7,10.50.3.7,ot-substation,ssh|modbus,substation_west,SEL-3555"
        )
        csv_res = client.post(
            "/api/v1/importers/commit",
            headers=headers,
            json={"source": "csv", "csv_text": csv_text},
        ).json()
        assert csv_res["created_count"] == 1
        assert csv_res["assets"][0]["zone"] == "ot-substation"

        # Test Dragos, Nozomi, NetBox, ServiceNow, and JSON normalizers cleanly
        samples = [
            (
                "dragos",
                {
                    "assets": [
                        {
                            "id": "dr-1",
                            "hostname": "Dragos-HMI",
                            "ip": "10.60.0.5",
                            "ports": [443, 502],
                        }
                    ]
                },
            ),
            (
                "nozomi",
                {
                    "nodes": [
                        {
                            "id": "nz-1",
                            "label": "Nozomi-Relay",
                            "ip": "10.61.0.8",
                            "risk": 8.5,
                        }
                    ]
                },
            ),
            (
                "netbox",
                {
                    "results": [
                        {
                            "id": 99,
                            "name": "Core-SW-1",
                            "primary_ip4": {"address": "10.70.1.2/24"},
                            "site": {"slug": "eu-prod"},
                            "role": {"slug": "switch"},
                        }
                    ]
                },
            ),
            (
                "servicenow",
                {
                    "result": [
                        {
                            "sys_id": "sn-1",
                            "name": "Scada-Win-Host",
                            "ip_address": "10.80.2.4",
                            "sys_class_name": "Windows Server",
                        }
                    ]
                },
            ),
            (
                "json",
                [
                    {
                        "name": "Generic-OT-Box",
                        "address": "10.90.0.3",
                        "zone": "ot-scada",
                        "protocols": ["ssh"],
                    }
                ],
            ),
        ]
        for source, payload in samples:
            p = client.post(
                "/api/v1/importers/preview",
                headers=headers,
                json={"source": source, "payload": payload},
            )
            assert p.status_code == 200, f"{source} failed: {p.text}"
            body = p.json()
            assert body["created_count"] == 1
            assert len(body["assets"]) == 1

        # Runs ledger records committed executions
        runs = client.get("/api/v1/importers/runs", headers=headers).json()
        assert len(runs) == 2
        assert runs[0]["actor"] == "admin"


def test_ot_importer_mocked_https_pull() -> None:
    """Verify read-only remote HTTPS pull integration with NetBox Token header."""
    settings = _make_settings()
    app = create_app(settings=settings)
    headers = _admin_headers(settings)

    with TestClient(app) as client:
        remote_body = {
            "results": [
                {
                    "id": 701,
                    "name": "NetBox-Remote-Firewall",
                    "primary_ip4": {"address": "172.16.8.1/24"},
                    "site": {"slug": "ot-substation"},
                    "role": {"slug": "firewall"},
                }
            ]
        }
        with patch.object(
            app.state.airlock.importer_service,
            "pull_remote_payload",
            new=AsyncMock(return_value=remote_body),
        ) as mock_pull:
            resp = client.post(
                "/api/v1/importers/commit",
                headers=headers,
                json={
                    "source": "netbox",
                    "endpoint_url": "https://netbox.internal.local/api/dcim/devices/",
                    "api_token": "nb-readonly-secret",
                },
            )
            assert resp.status_code == 200
            mock_pull.assert_awaited_once()
            data = resp.json()
            assert data["created_count"] == 1
            assert data["assets"][0]["address"] == "172.16.8.1"
            assert data["assets"][0]["name"] == "NetBox-Remote-Firewall"


def test_alembic_0012_migration_chain_and_upgrade() -> None:
    """Verify Alembic 0012 links from 0011 and defines Wave 2 DDL cleanly."""
    mig_path = (
        REPO_ROOT
        / "api"
        / "alembic"
        / "versions"
        / "0012_v2_3_0_edge_scim_importers.py"
    )
    assert mig_path.exists()
    spec = importlib.util.spec_from_file_location("mig_0012", mig_path)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    assert mod.revision == "0012_v2_3_0_edge_scim_importers"
    assert mod.down_revision == "0011_v2_2_1_onboarding_defaults"
    src = mig_path.read_text(encoding="utf-8")
    for required_table in (
        "pam_edge_nodes",
        "pam_scim_tokens",
        "pam_scim_groups",
        "pam_asset_import_runs",
        "revoked_before",
    ):
        assert required_table in src
