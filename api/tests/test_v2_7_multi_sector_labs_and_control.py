"""Tests for Energy, Water, & Transit OT simulators, seed packs, and `/api/v1/admin/labs`."""

from __future__ import annotations

import importlib.util
import json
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
SIM_DIR = REPO_ROOT / "docker" / "lab-simulators"


def _load_module(name: str, filename: str):
    path = SIM_DIR / filename
    spec = importlib.util.spec_from_file_location(name, path)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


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


def test_energy_water_and_transit_simulators_modbus_and_http() -> None:
    """Verify Modbus/TCP frames, physics injection, scenarios, and SVG HMIs for all 3 twins."""
    energy_mod = _load_module("lab_energy_ems_sim", "energy_ems_sim.py")
    water_mod = _load_module("lab_water_wtp_sim", "water_wtp_sim.py")
    transit_mod = _load_module("lab_transit_rail_sim", "transit_rail_sim.py")

    # 1. Energy Substation EMS
    e_phys = energy_mod.EnergySubstationPhysics()
    req_fc06 = struct.pack(">HHHBBHH", 1, 0, 6, 1, 0x06, 3, 920)  # 92.0 MW overload
    resp_fc06 = energy_mod.handle_modbus_frame(req_fc06, e_phys)
    assert resp_fc06 == req_fc06
    assert e_phys.tripped is True
    assert e_phys.breaker_52a_closed is False

    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    e_srv, _ = energy_mod.create_energy_http_server(host="127.0.0.1", port=0, physics=e_phys)
    e_port = int(e_srv.server_address[1])
    threading.Thread(target=e_srv.serve_forever, daemon=True).start()
    try:
        with opener.open(f"http://127.0.0.1:{e_port}/ui", timeout=2) as r:
            assert "Energy Substation EMS HMI" in r.read().decode("utf-8")
        sc_req = urllib.request.Request(
            f"http://127.0.0.1:{e_port}/api/scenario",
            data=json.dumps({"scenario": "peak_summer_load"}).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with opener.open(sc_req, timeout=2) as r:
            snap = json.loads(r.read().decode("utf-8"))
            assert snap["active_scenario"] == "peak_summer_load"
            assert snap["feeder_load_mw"] == 79.0
    finally:
        e_srv.shutdown()
        e_srv.server_close()

    # 2. Municipal Water Treatment Plant
    w_phys = water_mod.WaterTreatmentPhysics()
    w_req = struct.pack(">HHHBBHH", 2, 0, 6, 1, 0x06, 1, 88)  # intake valve 88%
    assert water_mod.handle_modbus_frame(w_req, w_phys) == w_req
    assert w_phys.intake_valve_pct == 88

    w_srv, _ = water_mod.create_water_http_server(host="127.0.0.1", port=0, physics=w_phys)
    w_port = int(w_srv.server_address[1])
    threading.Thread(target=w_srv.serve_forever, daemon=True).start()
    try:
        cfg_req = urllib.request.Request(
            f"http://127.0.0.1:{w_port}/api/config",
            data=json.dumps({"chlorine_dose_mg_l": 4.7, "dosing_interlock_enabled": False}).encode(
                "utf-8"
            ),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with opener.open(cfg_req, timeout=2) as r:
            snap = json.loads(r.read().decode("utf-8"))
            assert snap["chlorine_dose_mg_l"] == 4.7
            assert snap["alarm_state"] == "DOSING_ALARM"
    finally:
        w_srv.shutdown()
        w_srv.server_close()

    # 3. Metro Rail & OCPP EV Depot
    t_phys = transit_mod.TransitRailDepotPhysics()
    t_req = struct.pack(">HHHBBHH", 3, 0, 6, 1, 0x05, 0, 0xFF00)  # reverse switch SW-101
    assert transit_mod.handle_modbus_frame(t_req, t_phys) == t_req
    assert t_phys.switch_101_reversed is True
    assert t_phys.signal_b == "RED"

    t_srv, _ = transit_mod.create_transit_http_server(host="127.0.0.1", port=0, physics=t_phys)
    t_port = int(t_srv.server_address[1])
    threading.Thread(target=t_srv.serve_forever, daemon=True).start()
    try:
        with opener.open(f"http://127.0.0.1:{t_port}/api/ocpp/status", timeout=2) as r:
            ocpp = json.loads(r.read().decode("utf-8"))
            assert ocpp["active_chargers"] == 4
            assert len(ocpp["evses"]) == 6
    finally:
        t_srv.shutdown()
        t_srv.server_close()


def test_admin_labs_control_center_lifecycle_validation_and_profiles() -> None:
    """Verify RBAC, multi-sector activation/deactivation, live tuning, 6-gate test, and profiles."""
    settings = _make_settings()
    app = create_app(settings=settings)
    admin_hdrs = _headers(settings, role="SystemAdmin", subject="admin")
    approver_hdrs = _headers(settings, role="Approver", subject="elena")
    operator_hdrs = _headers(settings, role="Operator", subject="op1")
    readonly_hdrs = _headers(settings, role="ReadOnly", subject="viewer")

    with TestClient(app) as client:
        # 1. Initial catalog lists all 5 virtual labs and 5 built-in profiles
        cat_resp = client.get("/api/v1/admin/labs", headers=admin_hdrs)
        assert cat_resp.status_code == 200
        catalog = cat_resp.json()
        lab_ids = {lab["id"] for lab in catalog["labs"]}
        assert lab_ids == {
            "energy_substation_ems",
            "water_treatment_wtp",
            "transit_rail_depot",
            "grfics_chemical_plant",
            "electric_coop_scada",
        }
        assert len(catalog["profiles"]) == 5

        # 2. Fail-closed RBAC: Operator/ReadOnly cannot activate or mutate lab config
        for hdrs in (operator_hdrs, readonly_hdrs):
            assert (
                client.post(
                    "/api/v1/admin/labs/energy_substation_ems/activate", headers=hdrs
                ).status_code
                == 403
            )
            assert (
                client.patch(
                    "/api/v1/admin/labs/water_treatment_wtp/config",
                    headers=hdrs,
                    json={"parameters": {"intake_valve_pct": 70}},
                ).status_code
                == 403
            )

        # 3. Approver can activate Energy & Water labs cleanly
        act_e = client.post(
            "/api/v1/admin/labs/energy_substation_ems/activate",
            headers=approver_hdrs,
            json={"preset_id": "peak_summer_load"},
        )
        assert act_e.status_code == 200
        assert act_e.json()["active"] is True
        assert act_e.json()["active_preset_id"] == "peak_summer_load"
        assert act_e.json()["lab"]["installed_assets_count"] == 4

        act_w = client.post(
            "/api/v1/admin/labs/water_treatment_wtp/activate",
            headers=approver_hdrs,
        )
        assert act_w.status_code == 200
        assert act_w.json()["active"] is True

        # 4. Run 6-Gate PAM Readiness Test against Energy IED and Water PLC
        for asset_id, zone in (
            ("ast:energy-substation-ied", "ot-energy-ems"),
            ("ast:water-openplc-modbus", "ot-water-wtp"),
        ):
            t_resp = client.post(
                "/api/v1/graph/onboarding/test",
                headers=admin_hdrs,
                json={
                    "asset_id": asset_id,
                    "zone": zone,
                    "test_subject": "Operator",
                    "test_source_ip": "10.10.2.25",
                    "test_command": "write_single_coil",
                },
            )
            assert t_resp.status_code == 200
            assert t_resp.json()["overall_ready"] is True

        # 5. Live tuning + validation + SSRF rejection + PAM propagation
        bad_range = client.patch(
            "/api/v1/admin/labs/water_treatment_wtp/config",
            headers=admin_hdrs,
            json={"parameters": {"chlorine_dose_mg_l": 99.0}},
        )
        assert bad_range.status_code == 422

        bad_ssrf = client.patch(
            "/api/v1/admin/labs/water_treatment_wtp/config",
            headers=admin_hdrs,
            json={"endpoint_url": "http://169.254.169.254/latest/meta-data"},
        )
        assert bad_ssrf.status_code == 422

        upd_w = client.patch(
            "/api/v1/admin/labs/water_treatment_wtp/config",
            headers=admin_hdrs,
            json={
                "parameters": {"intake_valve_pct": 82, "chlorine_dose_mg_l": 2.4},
                "pam_overrides": {"read_only_sis": True, "ttl_minutes": 20},
            },
        )
        assert upd_w.status_code == 200
        assert upd_w.json()["lab"]["parameters"]["intake_valve_pct"] == 82
        assert upd_w.json()["lab"]["pam_overrides"]["read_only_sis"] is True

        # Asset in AssetStore reflects read_only_sis=True immediately
        asset_w = client.get("/api/v1/assets", headers=admin_hdrs).json()
        wtp_hmi = next(a for a in asset_w if a["id"] == "ast:water-wtp-hmi")
        assert wtp_hmi["read_only"] is True

        # 6. Probe offline container cleanly falls back to deterministic virtual preview telemetry
        probe = client.get("/api/v1/admin/labs/water_treatment_wtp/status", headers=admin_hdrs)
        assert probe.status_code == 200
        assert probe.json()["mode"] == "sandbox_virtual"
        assert probe.json()["telemetry"]["intake_valve_pct"] == 82

        # 7. Deactivating Water preserves Energy in `/graph` topology
        deact_w = client.post(
            "/api/v1/admin/labs/water_treatment_wtp/deactivate", headers=admin_hdrs
        )
        assert deact_w.status_code == 200
        assert deact_w.json()["active"] is False
        assert deact_w.json()["lab"]["installed_assets_count"] == 0

        topo_nodes = {
            n["id"]
            for n in client.get("/api/v1/graph/topology", headers=admin_hdrs).json()["nodes"]
        }
        assert "ast:energy-substation-ied" in topo_nodes
        assert "gw:energy-airlock-dmz" in topo_nodes
        assert "ast:water-openplc-modbus" not in topo_nodes

        # 8. Multi-lab profile load ('golden_3_sector') + custom save/delete
        load_prof = client.post(
            "/api/v1/admin/labs/profiles/golden_3_sector/load",
            headers=admin_hdrs,
        )
        assert load_prof.status_code == 200
        loaded_data = load_prof.json()
        assert set(loaded_data["activated_labs"]) == {
            "energy_substation_ems",
            "water_treatment_wtp",
            "transit_rail_depot",
        }
        assert set(loaded_data["deactivated_labs"]) == {
            "grfics_chemical_plant",
            "electric_coop_scada",
        }

        save_prof = client.post(
            "/api/v1/admin/labs/profiles",
            headers=admin_hdrs,
            json={"name": "Exec Demo Mix", "description": "Saved Golden 3-Sector"},
        )
        assert save_prof.status_code == 200
        custom_id = save_prof.json()["id"]

        assert (
            client.delete(
                "/api/v1/admin/labs/profiles/golden_3_sector", headers=admin_hdrs
            ).status_code
            == 400
        )
        assert (
            client.delete(
                f"/api/v1/admin/labs/profiles/{custom_id}", headers=admin_hdrs
            ).status_code
            == 200
        )

        # 9. End-to-end live-sync verification against an ephemeral simulator HTTP server
        energy_mod = _load_module("lab_energy_ems_live", "energy_ems_sim.py")
        live_srv, _ = energy_mod.create_energy_http_server(host="127.0.0.1", port=0)
        live_port = int(live_srv.server_address[1])
        threading.Thread(target=live_srv.serve_forever, daemon=True).start()
        try:
            sync_resp = client.patch(
                "/api/v1/admin/labs/energy_substation_ems/config",
                headers=admin_hdrs,
                json={
                    "endpoint_url": f"http://127.0.0.1:{live_port}",
                    "parameters": {"feeder_load_mw": 66.0},
                },
            )
            assert sync_resp.status_code == 200
            assert sync_resp.json()["sync_status"] == "live_synced"
            live_probe = client.get(
                "/api/v1/admin/labs/energy_substation_ems/status", headers=admin_hdrs
            )
            assert live_probe.status_code == 200
            assert live_probe.json()["reachable"] is True
            assert live_probe.json()["mode"] == "live_container"
            assert live_probe.json()["telemetry"]["feeder_load_mw"] == 66.0
        finally:
            live_srv.shutdown()
            live_srv.server_close()
