"""Unit tests for P5 Live Verification Matrix script and L1 Turnkey Lab Evaluation Infra."""

from __future__ import annotations

import asyncio
import importlib.util
import json
import os
import py_compile
import subprocess
import sys
import threading
import urllib.request
from pathlib import Path
from typing import Any

import pytest

from onepam.assets.store import AssetOut, AssetStore
from onepam.gateways.https_ot_proxy import HTTPSOTPortalProxy
from onepam.gateways.serial_bridge import (
    COM_PORT_OPTION,
    IAC,
    SB,
    SE,
    WILL,
    SerialConsoleBridge,
)

REPO_ROOT = Path(__file__).resolve().parents[2]
LAB_SIM_DIR = REPO_ROOT / "docker" / "lab-simulators"
LAB_COMPOSE = REPO_ROOT / "docker" / "docker-compose.lab.yml"
P5_SCRIPT = REPO_ROOT / "scripts" / "verify_p5_live_matrix.py"
HA_DRILL_SCRIPT = REPO_ROOT / "scripts" / "verify_ha_failover_drill.sh"
RESET_SCRIPT = REPO_ROOT / "scripts" / "reset_demo_scenario.sh"

FORBIDDEN_IMAGE_REFS: tuple[str, ...] = (
    "jumpserver/koko",
    "minio/minio",
    "linuxserver/openssh-server",
    "image: redis:",
)


def _load_module(name: str, path: Path) -> Any:
    spec = importlib.util.spec_from_file_location(name, path)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


def test_lab_compose_and_dockerfile_zero_forbidden_images() -> None:
    """Verify docker-compose.lab.yml and lab-sim.Dockerfile define all 4 services cleanly."""
    compose_text = LAB_COMPOSE.read_text(encoding="utf-8")
    non_comment = "\n".join(
        line for line in compose_text.splitlines() if not line.lstrip().startswith("#")
    ).lower()
    for bad in FORBIDDEN_IMAGE_REFS:
        assert bad not in non_comment, f"Forbidden reference '{bad}' in docker-compose.lab.yml"

    for svc in (
        "lab-substation-rtac:",
        "lab-serial-relay:",
        "lab-historian-pg:",
        "lab-hmi-portal:",
    ):
        assert svc in compose_text
    for mapping in ("2225}:2222", "2217}:2217", "5439}:5432", "8088}:8080"):
        assert mapping in compose_text
    assert "pgvector/pgvector:pg18" in compose_text
    assert "historian_seed.sql:/docker-entrypoint-initdb.d/" in compose_text

    dockerfile_text = (LAB_SIM_DIR / "lab-sim.Dockerfile").read_text(encoding="utf-8")
    assert "FROM python:3.14-alpine" in dockerfile_text
    for bad in FORBIDDEN_IMAGE_REFS:
        assert bad not in dockerfile_text.lower()


def test_historian_seed_sql_schema_and_synthetic_rows() -> None:
    """Verify historian_seed.sql creates 10,000 SCADA rows and masking columns."""
    sql = (LAB_SIM_DIR / "historian_seed.sql").read_text(encoding="utf-8")
    assert "CREATE TABLE IF NOT EXISTS substation_tags" in sql
    assert "generate_series(1, 10000)" in sql or "generate_series(1,10000)" in sql
    assert "CREATE TABLE IF NOT EXISTS operator_sessions" in sql
    assert "operator_token" in sql
    assert "api_key" in sql


async def test_serial_relay_simulator_rfc2217_and_commands() -> None:
    """Verify serial_relay_sim handles RFC-2217 IAC options and SEL-451 console commands."""
    mod = _load_module("lab_serial_relay_sim", LAB_SIM_DIR / "serial_relay_sim.py")

    # Unit check on Telnet/RFC-2217 IAC stripping + negotiation response
    iac_frame = bytes(
        [IAC, WILL, COM_PORT_OPTION, IAC, SB, COM_PORT_OPTION, 1, 0, 0, 37, 128, IAC, SE]
    )
    payload, replies = mod.parse_telnet_stream(iac_frame + b"STA\r\n")
    assert payload == b"STA\r\n"
    assert len(replies) == 2

    state = mod.RelaySimulatorState()
    srv = await mod.start_relay_server(host="127.0.0.1", port=0, state=state)
    port = int(srv.sockets[0].getsockname()[1])
    try:
        bridge = SerialConsoleBridge(
            host="127.0.0.1",
            port=port,
            baud_rate=9600,
            zone="ot-substation",
        )
        assert await bridge.connect() is True
        try:
            for cmd, expected in (
                ("STA", "52A=CLOSED"),
                ("STATUS", "FREQ=60.00HZ"),
                ("ID", "FID=SEL-451"),
                ("SETTINGS", "CTR=1200/5"),
                ("TRIP", "52A=OPEN"),
            ):
                res = await bridge.send_command(cmd)
                assert res["allowed"] is True
                assert expected in res["response"], f"{cmd} -> {res}"
        finally:
            await bridge.close()
    finally:
        srv.close()
        await srv.wait_closed()


async def test_hmi_portal_simulator_get_and_post() -> None:
    """Verify hmi_portal_sim serves GET /api/status and handles POST /api/setpoint."""
    mod = _load_module("lab_hmi_portal_sim", LAB_SIM_DIR / "hmi_portal_sim.py")
    server = mod.create_hmi_server(host="127.0.0.1", port=0)
    port = int(server.server_address[1])
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        assets = AssetStore()
        await assets.create_asset(
            AssetOut(
                id="ast:sim-hmi",
                node_id="node-ot-scada",
                name="Sim HMI",
                address=f"127.0.0.1:{port}",
                zone="ot-scada",
                gateway="airlock-https-proxy",
                protocols=["HTTPS OT Proxy"],
                platform="Linux/HMI",
                criticality=90,
                http_url=f"http://127.0.0.1:{port}",
            )
        )
        proxy = HTTPSOTPortalProxy(
            asset_store=assets,
            allowed_hosts=("127.0.0.1",),
            verify_ssl=False,
        )
        get_res = await proxy.forward(asset_id="ast:sim-hmi", method="GET", subpath="/api/status")
        assert get_res.status_code == 200
        assert json.loads(get_res.body.decode("utf-8"))["station"] == "Substation-North-RTAC"

        post_res = await proxy.forward(
            asset_id="ast:sim-hmi",
            method="POST",
            subpath="/api/setpoint",
            headers={"Content-Type": "application/json"},
            body=b'{"kv": 13.95}',
        )
        assert post_res.status_code == 200
        assert json.loads(post_res.body.decode("utf-8"))["setpoint_kv"] == pytest.approx(13.95)

        with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/status", timeout=2) as resp:
            updated = json.loads(resp.read().decode("utf-8"))
        assert updated["setpoint_kv"] == pytest.approx(13.95)
    finally:
        await asyncio.to_thread(server.shutdown)
        server.server_close()


def test_scripts_syntax_compile_and_executable() -> None:
    """Verify bash -n passes on shell scripts and Python verification script compiles."""
    py_compile.compile(str(P5_SCRIPT), doraise=True)
    py_compile.compile(str(LAB_SIM_DIR / "serial_relay_sim.py"), doraise=True)
    py_compile.compile(str(LAB_SIM_DIR / "hmi_portal_sim.py"), doraise=True)

    for script in (HA_DRILL_SCRIPT, RESET_SCRIPT):
        assert script.is_file()
        assert os.access(script, os.X_OK), f"{script.name} must be executable"
        res = subprocess.run(
            ["bash", "-n", str(script)],
            capture_output=True,
            text=True,
            check=False,
        )
        assert res.returncode == 0, f"bash -n failed for {script.name}: {res.stderr}"
