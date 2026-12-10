"""Tests for GRFICSv3 Chemical Plant + Malcolm `/graph` seed pack & simulator."""

from __future__ import annotations

import importlib.util
import struct
import sys
import threading
import urllib.request
from pathlib import Path

from fastapi.testclient import TestClient

from onepam.auth.tokens import issue_token
from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.factory import create_app

REPO_ROOT = Path(__file__).resolve().parents[2]
SIM_PATH = REPO_ROOT / "docker" / "lab-simulators" / "grfics_chemical_sim.py"


def _make_settings() -> AirlockSettings:
    return AirlockSettings(
        allowed_hosts=["testserver", "localhost", "127.0.0.1"],
        master_key=generate_master_key(),
        auth_enforced=True,
        embed_base_url="",
        llm_base_url="",
        openbao_url="",
    )


def _headers(
    settings: AirlockSettings, role: str = "SystemAdmin", subject: str = "admin"
) -> dict[str, str]:
    tok = issue_token(
        subject=subject,
        role=role,
        zones=["*"],
        master_key_b64=settings.master_key,
    )
    return {"Authorization": f"Bearer {tok}"}


def test_grfics_seed_pack_lifecycle_graph_and_readiness() -> None:
    """Verify listing, RBAC fail-closed, idempotent GRFICSv3 seeding, and 6-gate test."""
    settings = _make_settings()
    app = create_app(settings=settings)
    admin_hdrs = _headers(settings, role="SystemAdmin", subject="admin")
    approver_hdrs = _headers(settings, role="Approver", subject="elena")
    readonly_hdrs = _headers(settings, role="ReadOnly", subject="viewer")

    with TestClient(app) as client:
        # 1. Seed pack starts uninstalled (GRFICSv3 alongside Energy/Water/Transit packs)
        list_resp = client.get("/api/v1/graph/onboarding/seed-packs", headers=admin_hdrs)
        assert list_resp.status_code == 200
        packs = list_resp.json()
        assert len(packs) == 4
        grfics_pack = next(p for p in packs if p["id"] == "grfics_chemical_plant")
        assert grfics_pack["installed"] is False

        # 2. ReadOnly user cannot apply; unknown pack returns 404
        assert (
            client.post(
                "/api/v1/graph/onboarding/seed-packs/grfics_chemical_plant",
                headers=readonly_hdrs,
            ).status_code
            == 403
        )
        assert (
            client.post(
                "/api/v1/graph/onboarding/seed-packs/nonexistent-pack",
                headers=admin_hdrs,
            ).status_code
            == 404
        )

        # 3. Apply GRFICSv3 Chemical Plant seed pack as Approver (elena)
        apply_resp = client.post(
            "/api/v1/graph/onboarding/seed-packs/grfics_chemical_plant",
            headers=approver_hdrs,
        )
        assert apply_resp.status_code == 200
        applied = apply_resp.json()
        assert applied["already_installed"] is False
        assert applied["zone"] == "ot-grfics-plant"
        assert applied["assets_created"] == [
            "ast:grfics-openplc",
            "ast:grfics-scada-hmi",
            "ast:grfics-ews",
            "ast:grfics-malcolm-soc",
        ]
        assert len(applied["blueprint_ids"]) == 3
        assert len(applied["vault_accounts_created"]) == 4

        # 4. Graph topology includes Purdue DMZ choke point and OpenPLC asset
        topo_resp = client.get("/api/v1/graph/topology", headers=admin_hdrs)
        assert topo_resp.status_code == 200
        node_ids = {n["id"] for n in topo_resp.json()["nodes"]}
        assert "gw:grfics-airlock-dmz" in node_ids
        assert "jit:grfics-chem-4eyes" in node_ids
        assert "ast:grfics-openplc" in node_ids
        assert "ast:grfics-malcolm-soc" in node_ids

        # 5. Re-applying seed pack is idempotent and preserves blueprint count
        reapply_resp = client.post(
            "/api/v1/graph/onboarding/seed-packs/grfics_chemical_plant",
            headers=admin_hdrs,
        )
        assert reapply_resp.status_code == 200
        assert reapply_resp.json()["already_installed"] is True

        bps_resp = client.get("/api/v1/graph/onboarding/blueprints", headers=admin_hdrs)
        assert bps_resp.status_code == 200
        assert len(bps_resp.json()) == 3

        packs_after = client.get("/api/v1/graph/onboarding/seed-packs", headers=admin_hdrs).json()
        grfics_after = next(p for p in packs_after if p["id"] == "grfics_chemical_plant")
        assert grfics_after["installed"] is True

        # 6. Run 6-Gate Live Readiness Test against ast:grfics-openplc
        test_resp = client.post(
            "/api/v1/graph/onboarding/test",
            headers=admin_hdrs,
            json={
                "asset_id": "ast:grfics-openplc",
                "zone": "ot-grfics-plant",
                "test_subject": "Operator",
                "test_source_ip": "10.10.2.25",
                "test_command": "write_single_coil",
            },
        )
        assert test_resp.status_code == 200
        report = test_resp.json()
        assert report["overall_ready"] is True
        assert report["audit_chain_verified"] is True
        by_gate = {g["gate_id"]: g for g in report["gates"]}
        assert by_gate["vault_integrity"]["passed"] is True
        assert by_gate["sentinel_soft_exit"]["passed"] is True
        assert by_gate["sentinel_soft_exit"]["evidence"]["allow_hard_kill"] is False


def test_grfics_chemical_simulator_modbus_and_hmi() -> None:
    """Verify GRFICSv3 chemical reactor simulator Modbus/TCP and SVG/JSON HMI."""
    spec = importlib.util.spec_from_file_location("lab_grfics_chemical_sim", SIM_PATH)
    assert spec is not None and spec.loader is not None
    sim = importlib.util.module_from_spec(spec)
    sys.modules["lab_grfics_chemical_sim"] = sim
    spec.loader.exec_module(sim)

    physics = sim.ChemicalReactorPhysics()

    # Modbus FC03 Read Holding Registers (pressure_kpa)
    req_fc03 = struct.pack(">HHHBBHH", 1, 0, 6, 1, 0x03, 0, 2)
    resp_fc03 = sim.handle_modbus_frame(req_fc03, physics)
    assert resp_fc03[7] == 0x03
    assert resp_fc03[8] == 4

    # Modbus FC06 Write Single Register (Feed A valve = 85%)
    req_fc06 = struct.pack(">HHHBBHH", 2, 0, 6, 1, 0x06, 2, 85)
    resp_fc06 = sim.handle_modbus_frame(req_fc06, physics)
    assert resp_fc06 == req_fc06
    assert physics.feed_a_valve_pct == 85

    # HTTP SVG HMI & /api/status on loopback ephemeral port
    srv, _ = sim.create_grfics_http_server(host="127.0.0.1", port=0, physics=physics)
    port = int(srv.server_address[1])
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    try:
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        with opener.open(f"http://127.0.0.1:{port}/ui", timeout=2) as html_resp:
            html = html_resp.read().decode("utf-8")
            assert "GRFICSv3 Chemical Reactor" in html
        with opener.open(f"http://127.0.0.1:{port}/api/status", timeout=2) as st_resp:
            assert st_resp.status == 200
            assert "85" in st_resp.read().decode("utf-8")
    finally:
        srv.shutdown()
        srv.server_close()
