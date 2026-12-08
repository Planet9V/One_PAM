"""Optional Virtual Electric Co-op SCADA Lab Bootstrapper & Continuous Traffic Generator.

Registers virtual Electric Co-op substation targets in Eigenia Airlock (Linux RTAC SSH,
Visual SVG HMI Portal, SEL-451 RFC-2217 Serial Relay, Modbus/DNP3 Substation PLC), wires a
read-only Layer-7 Modbus/TCP proxy listener, and generates continuous benign OT polling
plus periodic security incidents so Sentinel AI, L7 Wire Guard, SFTP AV, and Audit Explorer
remain live during training, demos, and evaluations.
"""

from __future__ import annotations

import argparse
import json
import os
import socket
import struct
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import UTC, datetime
from typing import Any


def _api_request(
    base_url: str,
    path: str,
    *,
    method: str = "GET",
    payload: dict[str, Any] | None = None,
    token: str = "",
    timeout: float = 8.0,
) -> tuple[int, Any]:
    """Perform an HTTP JSON request against Airlock API with up to 3 attempts."""
    url = f"{base_url.rstrip('/')}{path}"
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers: dict[str, str] = {"Accept": "application/json"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    if token:
        headers["Authorization"] = f"Bearer {token}"

    last_err: Exception | None = None
    for attempt in range(3):
        req = urllib.request.Request(url, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                raw = resp.read().decode("utf-8", errors="replace")
                return resp.status, (json.loads(raw) if raw.strip() else {})
        except urllib.error.HTTPError as exc:
            err_body = exc.read().decode("utf-8", errors="replace")
            if exc.code >= 500 and attempt < 2:
                last_err = exc
                time.sleep(1.0)
                continue
            return exc.code, {"detail": err_body}
        except Exception as exc:  # noqa: BLE001
            last_err = exc
            print(
                f"[lab-traffic-gen] API call {method} {path} failed (attempt {attempt + 1}/3): {exc}",
                file=sys.stderr,
            )
            if attempt < 2:
                time.sleep(1.0)
    raise RuntimeError(f"Airlock API request failed for {method} {path}: {last_err}")


def send_tcp_frame(host: str, port: int, frame: bytes, *, timeout: float = 2.0) -> bytes:
    """Send a binary OT wire frame over TCP and read the response safely."""
    try:
        with socket.create_connection((host, port), timeout=timeout) as sock:
            sock.settimeout(timeout)
            sock.sendall(frame)
            return sock.recv(4096)
    except Exception as exc:  # noqa: BLE001
        print(f"[lab-traffic-gen] TCP telemetry probe {host}:{port} failed: {exc}", file=sys.stderr)
        return b""


def authenticate_airlock(base_url: str, username: str, password: str) -> str:
    """Authenticate against Airlock `/api/v1/auth/login` returning a Bearer access token."""
    status, body = _api_request(
        base_url,
        "/api/v1/auth/login",
        method="POST",
        payload={"username": username, "password": password},
    )
    if status != 200 or not isinstance(body, dict) or not body.get("access_token"):
        raise RuntimeError(f"Airlock login failed ({status}): {body}")
    return str(body["access_token"])


def register_coop_lab_in_airlock(
    *,
    api_url: str,
    username: str,
    password: str,
    rtac_host: str,
    rtac_port: int,
    plc_host: str,
    modbus_port: int,
    hmi_url: str,
    serial_host: str,
    serial_port: int,
    rtac_password: str = "DemoTarget!2026",
) -> dict[str, Any]:
    """Activate electric_coop pack and idempotently register Virtual Co-op Lab assets."""
    token = authenticate_airlock(api_url, username, password)
    _api_request(
        api_url,
        "/api/v1/packs/activate",
        method="POST",
        payload={"pack_id": "electric_coop"},
        token=token,
    )

    _st, tree = _api_request(api_url, "/api/v1/assets/tree", token=token)
    node_ids = [n.get("id") for n in tree] if isinstance(tree, list) else []
    sub_node = "node-substation" if "node-substation" in node_ids else (
        node_ids[0] if node_ids else "node-substation"
    )
    ems_node = "node-ems" if "node-ems" in node_ids else sub_node

    parsed_hmi = urllib.parse.urlparse(hmi_url)
    hmi_host = parsed_hmi.hostname or "lab-hmi-portal"
    hmi_port = parsed_hmi.port or 8080

    lab_assets = [
        {
            "id": "ast-lab-rtac",
            "node_id": sub_node,
            "name": "Lab Substation North RTAC-3555 (Linux SSH)",
            "address": f"{rtac_host}:{rtac_port}",
            "zone": "ot-scada",
            "gateway": "airlock-native-gw",
            "protocols": ["SSH/SFTP"],
            "platform": "Alpine Linux RTAC Lab",
            "criticality": 92,
            "read_only": False,
        },
        {
            "id": "ast-lab-hmi",
            "node_id": ems_node,
            "name": "Valley Electric Co-op Substation SVG HMI",
            "address": f"{hmi_host}:{hmi_port}",
            "zone": "ot-l1-sis",
            "gateway": "airlock-https-proxy",
            "protocols": ["HTTPS OT Proxy"],
            "platform": "Substation SCADA Web HMI",
            "criticality": 96,
            "read_only": True,
            "http_url": hmi_url.rstrip("/"),
        },
        {
            "id": "ast-lab-relay",
            "node_id": sub_node,
            "name": "Lab SEL-451 Protective Relay (RFC-2217)",
            "address": f"{serial_host}:{serial_port}",
            "zone": "ot-l1-sis",
            "gateway": "airlock-serial-gw",
            "protocols": ["Serial / Telnet RFC2217"],
            "platform": "SEL-451 Lab Simulator",
            "criticality": 95,
            "read_only": True,
            "serial_host": serial_host,
            "serial_port": serial_port,
        },
        {
            "id": "ast-lab-plc",
            "node_id": sub_node,
            "name": "Lab Feeder 13.8kV Modbus/DNP3 RTU",
            "address": f"{plc_host}:{modbus_port}",
            "zone": "ot-scada",
            "gateway": "airlock-ot-l7",
            "protocols": ["Modbus TCP", "DNP3", "OPC-UA", "IEC 61850"],
            "platform": "Virtual Co-op Grid PLC",
            "criticality": 98,
            "read_only": True,
        },
    ]

    registered_assets: list[str] = []
    for asset in lab_assets:
        st, _ = _api_request(
            api_url,
            "/api/v1/assets",
            method="POST",
            payload=asset,
            token=token,
        )
        if st == 200:
            registered_assets.append(str(asset["id"]))

    _st, existing_accts = _api_request(api_url, "/api/v1/vault/accounts", token=token)
    has_rtac_acct = isinstance(existing_accts, list) and any(
        a.get("asset_id") == "ast-lab-rtac" and a.get("username") == "airlock-ops"
        for a in existing_accts
    )
    if not has_rtac_acct:
        _api_request(
            api_url,
            "/api/v1/vault/accounts",
            method="POST",
            payload={
                "asset_id": "ast-lab-rtac",
                "username": "airlock-ops",
                "secret": rtac_password,
                "privileged": True,
                "auto_rotate_after_use": False,
            },
            token=token,
        )

    _st, ot_sessions = _api_request(api_url, "/api/v1/gateways/ot-l7/sessions", token=token)
    has_modbus_proxy = isinstance(ot_sessions, list) and any(
        s.get("protocol") == "modbus_tcp" and s.get("target_host") == plc_host
        for s in ot_sessions
    )
    if not has_modbus_proxy:
        _api_request(
            api_url,
            "/api/v1/gateways/ot-l7/sessions",
            method="POST",
            payload={
                "protocol": "modbus_tcp",
                "target_host": plc_host,
                "target_port": modbus_port,
                "zone": "ot-scada",
                "read_only": True,
            },
            token=token,
        )

    return {"registered_assets": registered_assets, "pack": "electric_coop"}


def run_traffic_cycle(
    *,
    api_url: str,
    username: str,
    password: str,
    plc_host: str,
    modbus_port: int,
    dnp3_port: int,
    cycle_index: int = 0,
) -> dict[str, Any]:
    """Execute one realistic OT polling + security incident cycle across Lab & Airlock."""
    # 1. Direct wire-level telemetry reads against the virtual Electric Co-op PLC
    modbus_read_regs = struct.pack("!HHHBBHH", 10 + (cycle_index % 100), 0, 6, 1, 0x03, 0, 5)
    dnp3_read = struct.pack("<BBBBHHBB", 0x05, 0x64, 8, 0xC4, 1, 2, 0xC0, 0x01)
    mb_reply = send_tcp_frame(plc_host, modbus_port, modbus_read_regs)
    dnp_reply = send_tcp_frame(plc_host, dnp3_port, dnp3_read)

    # 2. Authenticate and emit L7 inspection, Sentinel AI & SFTP AV telemetry to Airlock
    token = authenticate_airlock(api_url, username, password)
    ot_presets = [
        ("modbus_tcp", "modbus_read_coils"),
        ("modbus_tcp", "modbus_write_coil"),
        ("dnp3", "dnp3_breaker_operate"),
        ("opcua", "opcua_write"),
        ("iec61850", "iec61850_operate"),
    ]
    proto, preset = ot_presets[cycle_index % len(ot_presets)]
    _st, ot_res = _api_request(
        api_url,
        "/api/v1/gateways/ot-l7/inspect",
        method="POST",
        payload={
            "protocol": proto,
            "preset": preset,
            "read_only": True,
            "zone": "ot-scada",
        },
        token=token,
    )

    sentinel_cmds = [
        ("cat /opt/substation/substation.conf", "ot-scada"),
        ("sha256sum -c /opt/substation/nerc_cip_baseline.sha256", "ot-scada"),
        ("dnp3_trip_breaker --feeder=all --force", "ot-scada"),
        ("modbus_write_coil --slave=1 --coil=52A --val=0", "ot-l1-sis"),
    ]
    cmd, zone = sentinel_cmds[cycle_index % len(sentinel_cmds)]
    _st, sent_res = _api_request(
        api_url,
        "/api/v1/sentinel/evaluate",
        method="POST",
        payload={"command": cmd, "zone": zone},
        token=token,
    )

    if cycle_index % 3 == 0:
        _api_request(
            api_url,
            "/api/v1/gateways/sftp/scan",
            method="POST",
            payload={
                "filename": f"sel451_settings_{cycle_index}.cid",
                "text": "<SCL><Header id='SEL-451-COOP-01'/></SCL>",
            },
            token=token,
        )

    if cycle_index % 4 == 0:
        now = datetime.now(UTC).isoformat()
        _api_request(
            api_url,
            "/api/v1/sessions/ingest",
            method="POST",
            payload={
                "session_key": f"SES-COOP-LAB-{cycle_index:04d}",
                "operator": "elena",
                "identity_source": "Local + FIDO2",
                "asset_name": "Valley Electric Co-op · Substation North",
                "asset_zone": "ot-scada",
                "protocol": "Modbus TCP / SSH",
                "account_used": "airlock-ops",
                "approval_mode": "4-Eyes + JIT 1h",
                "started_at": now,
                "ended_at": now,
                "status": "closed",
                "summary": f"Routine feeder voltage verification & relay CID checksum (cycle {cycle_index})",
                "events": [
                    {
                        "seq_num": 1,
                        "event_type": "command",
                        "occurred_at": now,
                        "content": cmd,
                        "output_excerpt": "Substation North telemetry nominal (60.00 Hz, 13.82 kV)",
                    }
                ],
            },
            token=token,
        )

    return {
        "cycle": cycle_index,
        "modbus_bytes": len(mb_reply),
        "dnp3_bytes": len(dnp_reply),
        "ot_action": ot_res.get("action") if isinstance(ot_res, dict) else "unknown",
        "sentinel_action": (
            sent_res.get("recommended_action") if isinstance(sent_res, dict) else "unknown"
        ),
    }


def main(argv: list[str] | None = None) -> int:
    """Run Electric Co-op lab auto-registration and continuous traffic generation."""
    parser = argparse.ArgumentParser(description="Eigenia Airlock Electric Co-op Lab Traffic Gen")
    parser.add_argument("--register-only", action="store_true", help="Register lab assets & exit")
    parser.add_argument("--once", action="store_true", help="Run one registration + traffic cycle")
    args = parser.parse_args(argv)

    api_url = os.environ.get("AIRLOCK_API_URL", "http://api:8600")
    username = os.environ.get("AIRLOCK_LAB_USERNAME", "admin")
    password = os.environ.get("AIRLOCK_LAB_PASSWORD", "AirlockAdmin!2026")
    rtac_host = os.environ.get("LAB_RTAC_HOST", "lab-substation-rtac")
    rtac_port = int(os.environ.get("LAB_RTAC_PORT", "2222"))
    rtac_password = os.environ.get("DEMO_TARGET_SSH_PASSWORD", "DemoTarget!2026")
    plc_host = os.environ.get("LAB_PLC_HOST", "lab-coop-plc")
    modbus_port = int(os.environ.get("LAB_MODBUS_PORT", "5020"))
    dnp3_port = int(os.environ.get("LAB_DNP3_PORT", "20000"))
    hmi_url = os.environ.get("LAB_HMI_URL", "http://lab-hmi-portal:8080")
    serial_host = os.environ.get("LAB_SERIAL_HOST", "lab-serial-relay")
    serial_port = int(os.environ.get("LAB_SERIAL_PORT", "2217"))
    interval = max(5, int(os.environ.get("LAB_TRAFFIC_INTERVAL_SECONDS", "45")))
    auto_register = os.environ.get("LAB_AUTO_REGISTER", "true").lower() == "true"

    # Wait until Airlock API comes online before registering lab targets
    if auto_register:
        for attempt in range(30):
            try:
                reg = register_coop_lab_in_airlock(
                    api_url=api_url,
                    username=username,
                    password=password,
                    rtac_host=rtac_host,
                    rtac_port=rtac_port,
                    plc_host=plc_host,
                    modbus_port=modbus_port,
                    hmi_url=hmi_url,
                    serial_host=serial_host,
                    serial_port=serial_port,
                    rtac_password=rtac_password,
                )
                print(f"[lab-traffic-gen] Registered lab assets: {reg['registered_assets']}", flush=True)
                break
            except Exception as exc:  # noqa: BLE001
                print(
                    f"[lab-traffic-gen] Waiting for Airlock API ({attempt + 1}/30): {exc}",
                    file=sys.stderr,
                )
                time.sleep(5)

    if args.register_only:
        return 0

    cycle = 0
    while True:
        try:
            summary = run_traffic_cycle(
                api_url=api_url,
                username=username,
                password=password,
                plc_host=plc_host,
                modbus_port=modbus_port,
                dnp3_port=dnp3_port,
                cycle_index=cycle,
            )
            print(f"[lab-traffic-gen] Cycle {summary}", flush=True)
        except Exception as exc:  # noqa: BLE001
            print(f"[lab-traffic-gen] Cycle error: {exc}", file=sys.stderr)
        cycle += 1
        if args.once:
            return 0
        time.sleep(interval)


if __name__ == "__main__":
    raise SystemExit(main())
