"""Tests for the Optional Virtual Electric Co-op SCADA Lab, L7 Proxy integration & CLI."""

from __future__ import annotations

import asyncio
import importlib.util
import json
import os
import py_compile
import struct
import subprocess
import sys
import threading
import urllib.request
from pathlib import Path
from unittest.mock import patch

import pytest

from onepam.gateways.ot_l7_proxy import OTProtocolProxyManager, OTProxySessionCreateIn

REPO_ROOT = Path(__file__).resolve().parents[2]
LAB_SIM_DIR = REPO_ROOT / "docker" / "lab-simulators"


def _load_lab_module(name: str, path: Path):
    spec = importlib.util.spec_from_file_location(name, path)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


async def test_coop_grid_plc_sim_protocols_hmi_and_l7_proxy_guard() -> None:
    """Verify real Modbus TCP, DNP3, SVG HMI, and Airlock OT L7 proxy blocking coil trips."""
    sim = _load_lab_module("lab_coop_grid_plc_sim", LAB_SIM_DIR / "coop_grid_plc_sim.py")
    physics = sim.CoopSubstationPhysics()

    # Start HTTP/SVG HMI + Modbus TCP + DNP3 on ephemeral loopback ports
    http_srv, _ = sim.create_coop_http_server(host="127.0.0.1", port=0, physics=physics)
    http_port = int(http_srv.server_address[1])
    threading.Thread(target=http_srv.serve_forever, daemon=True).start()

    mb_srv = await sim._start_tcp_server("127.0.0.1", 0, sim.handle_modbus_frame, physics)
    mb_port = int(mb_srv.sockets[0].getsockname()[1])

    dnp_srv = await sim._start_tcp_server("127.0.0.1", 0, sim.handle_dnp3_frame, physics)
    dnp_port = int(dnp_srv.sockets[0].getsockname()[1])

    proxy_mgr = OTProtocolProxyManager()
    proxy_sess = await proxy_mgr.start_session(
        OTProxySessionCreateIn(
            protocol="modbus_tcp",
            target_host="127.0.0.1",
            target_port=mb_port,
            read_only=True,
            actor="elena",
        )
    )

    try:
        # 1) HTML /ui returns live SVG SCADA diagram; /api/status returns JSON telemetry
        with urllib.request.urlopen(f"http://127.0.0.1:{http_port}/ui", timeout=2) as r_html:
            html = r_html.read().decode("utf-8")
        assert "Valley Electric Co-op" in html and "<svg" in html.lower()

        with urllib.request.urlopen(f"http://127.0.0.1:{http_port}/api/status", timeout=2) as r_st:
            status_json = json.loads(r_st.read().decode("utf-8"))
        assert status_json["breaker_52a"] == "CLOSED"

        # 2) Airlock read-only L7 proxy forwards Modbus FC 03 Read Registers to real physics PLC
        rd, wr = await asyncio.open_connection("127.0.0.1", proxy_sess.listen_port)
        fc03_read = struct.pack("!HHHBBHH", 1, 0, 6, 1, 0x03, 0, 3)
        wr.write(fc03_read)
        await wr.drain()
        mb_read_reply = await asyncio.wait_for(rd.read(64), timeout=2.0)
        assert mb_read_reply[7] == 0x03 and mb_read_reply[8] == 6
        bus_kv_scaled = struct.unpack("!H", mb_read_reply[9:11])[0]
        assert 1300 <= bus_kv_scaled <= 1450

        # 3) Airlock read-only L7 proxy BLOCKS Modbus FC 05 Open Breaker 52A with 0x85 0x01
        fc05_open_52a = struct.pack("!HHHBBHH", 2, 0, 6, 1, 0x05, 0, 0x0000)
        wr.write(fc05_open_52a)
        await wr.drain()
        exc_reply = await asyncio.wait_for(rd.read(64), timeout=2.0)
        assert exc_reply[7] == 0x85 and exc_reply[8] == 0x01
        assert physics.breaker_52a == "CLOSED"
        wr.close()

        # 4) Direct DNP3 READ returns live bus telemetry; DNP3 OPERATE toggles breaker & diesel gen
        d_rd, d_wr = await asyncio.open_connection("127.0.0.1", dnp_port)
        dnp_read_req = struct.pack("<BBBBHHBB", 0x05, 0x64, 8, 0xC4, 1, 2, 0xC0, 0x01)
        d_wr.write(dnp_read_req)
        await d_wr.drain()
        d_resp1 = await asyncio.wait_for(d_rd.read(64), timeout=2.0)
        assert d_resp1[:2] == b"\x05\x64"

        dnp_op_req = struct.pack("<BBBBHHBB", 0x05, 0x64, 8, 0xC4, 1, 2, 0xC0, 0x04)
        d_wr.write(dnp_op_req)
        await d_wr.drain()
        _ = await asyncio.wait_for(d_rd.read(64), timeout=2.0)
        physics.step()
        assert physics.breaker_52a == "OPEN"
        assert physics.diesel_gen_running is True
        d_wr.close()
    finally:
        await proxy_mgr.stop_all()
        mb_srv.close()
        dnp_srv.close()
        await asyncio.gather(mb_srv.wait_closed(), dnp_srv.wait_closed())
        await asyncio.to_thread(http_srv.shutdown)
        http_srv.server_close()


def test_traffic_generator_registration_and_cycle_with_mocked_api() -> None:
    """Verify lab auto-registration and telemetry cycle call the right Airlock endpoints."""
    tg = _load_lab_module("lab_traffic_generator", LAB_SIM_DIR / "traffic_generator.py")
    calls: list[tuple[str, str]] = []

    def _fake_api(
        _base: str,
        path: str,
        *,
        method: str = "GET",
        payload: dict | None = None,
        token: str = "",
        timeout: float = 8.0,
    ) -> tuple[int, object]:
        _ = payload, token, timeout
        calls.append((method, path))
        if path == "/api/v1/auth/login":
            return 200, {"access_token": "tok-lab-1"}
        if path == "/api/v1/assets/tree":
            return 200, [{"id": "node-substation"}, {"id": "node-ems"}]
        if path in {"/api/v1/vault/accounts", "/api/v1/gateways/ot-l7/sessions"}:
            return 200, []
        if path == "/api/v1/gateways/ot-l7/inspect":
            return 200, {"action": "BLOCK"}
        if path == "/api/v1/sentinel/evaluate":
            return 200, {"recommended_action": "STEP_UP"}
        return 200, {}

    with (
        patch.object(tg, "_api_request", side_effect=_fake_api),
        patch.object(tg, "send_tcp_frame", return_value=b"\x00\x01\x00\x00\x00\x05"),
    ):
        reg = tg.register_coop_lab_in_airlock(
            api_url="http://127.0.0.1:8600",
            username="admin",
            password="pw",
            rtac_host="lab-rtac",
            rtac_port=2222,
            plc_host="lab-plc",
            modbus_port=5020,
            hmi_url="http://lab-hmi:8080",
            serial_host="lab-serial",
            serial_port=2217,
        )
        assert reg["registered_assets"] == [
            "ast-lab-rtac",
            "ast-lab-hmi",
            "ast-lab-relay",
            "ast-lab-plc",
        ]
        summary = tg.run_traffic_cycle(
            api_url="http://127.0.0.1:8600",
            username="admin",
            password="pw",
            plc_host="lab-plc",
            modbus_port=5020,
            dnp3_port=20000,
            cycle_index=0,
        )
        assert summary["ot_action"] == "BLOCK"
        assert summary["sentinel_action"] == "STEP_UP"
        assert ("POST", "/api/v1/sessions/ingest") in calls
        assert ("POST", "/api/v1/gateways/sftp/scan") in calls


def test_optional_lab_installer_dockerfiles_and_helm_overlay() -> None:
    """Verify airlock-lab.sh, Railway lab Dockerfiles, and Helm lab overlay syntax/presence."""
    lab_sh = REPO_ROOT / "scripts" / "airlock-lab.sh"
    assert lab_sh.is_file() and os.access(lab_sh, os.X_OK)
    res = subprocess.run(["bash", "-n", str(lab_sh)], capture_output=True, text=True, check=False)
    assert res.returncode == 0, res.stderr

    for name in ("coop_grid_plc_sim.py", "traffic_generator.py"):
        py_compile.compile(str(LAB_SIM_DIR / name), doraise=True)

    assert (REPO_ROOT / "docker" / "lab-coop-substation.Dockerfile").is_file()
    assert (REPO_ROOT / "docker" / "lab-traffic-gen.Dockerfile").is_file()
    helm_lab = (REPO_ROOT / "deploy" / "helm" / "airlock" / "values-lab.yaml").read_text(
        encoding="utf-8"
    )
    assert "sectorPack: electric_coop" in helm_lab
    _ = pytest
