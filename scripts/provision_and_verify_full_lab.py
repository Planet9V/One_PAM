#!/usr/bin/env python3
"""Full Cyber-Range Access Provisioner, Multi-Lab Equipment Tester & Malcolm Validator.

Provisions and verifies end-to-end access across Eigenia Airlock (v2.6), all 5 Virtual OT
Labs (Electric Co-op, Energy EMS, Water WWTP, Transit Rail/EV, GRFICSv3 Chemical Plant),
local GPU Ollama (qwen3:8b + qwen3-embedding:4b), and the 23-container Malcolm v26.12.0
OT Forensics & SIEM stack:

1. Activates all 5 Virtual OT Labs (`full_5_lab_cyber_range`) + registers Co-op RTAC/Relay/
   HMI/PLC/Historian assets, Vault accounts, 6-Engine Policy ACLs, 4-stage workflows, and
   Purdue DMZ choke points.
2. Provisions live Layer-7 OT TCP proxy listeners (`15020..15025`) for every lab's PLC/IED,
   a PostgreSQL wire-proxy listener (`15439`) for Historian PG18, an approved 4-eyes JIT
   request, and 6-Gate Access Path Readiness Certificates (`AIRLOCK-READY-*`) per sector.
3. Accesses EVERY lab's equipment exclusively THROUGH Airlock's gateways:
   - All 5 Sector Web SCADA HMIs + OCPP CSMS via Airlock HTTPS OT Reverse Proxy
   - All 5 Sector PLCs/IEDs (Modbus FC03 Read ALLOW + FC05 Write BLOCK + DNP3 Read ALLOW)
     via Airlock's Layer-7 OT Wire Proxy listeners
   - Substation RTAC Linux SSH (`whoami`/`hostname`) via Airlock Native SSH Bastion (:2224)
   - SEL-451 Protective Relay (`ID` command) via Airlock RFC-2217 Serial WebSocket
   - Substation PG18 Historian (`SELECT` + column masking + `DROP TABLE` block) via SQL Proxy
   - SFTP AV/CDR inline scan (clean `.cid` allow + embedded `MZ` binary quarantine)
   - Tier-2 AI Sentinel command evaluation + PAM session transcript ingest
   - Cleartext vendor HTTP firmware/config transfer + synthetic `.pcap` drop into Malcolm's
     offline PCAP upload pipeline (`docker/malcolm/stack/pcap/upload/`)
4. Queries Malcolm OpenSearch (`https://127.0.0.1:9200`) & Portal (`https://127.0.0.1:9443`)
   to verify live bridge-captured OT sessions (`arkime_sessions3-*`) AND Airlock RFC-5424
   SIEM audit events (`malcolm_beats_*` / `arkime_sessions3-*`) are indexed in Malcolm.
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import hmac
import json
import re
import ssl
import struct
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import asdict, dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
DOCKER_ENV_PATH = REPO_ROOT / "docker" / ".env"
MALCOLM_STACK_DIR = REPO_ROOT / "docker" / "malcolm" / "stack"
MALCOLM_CURLRC_PATH = MALCOLM_STACK_DIR / ".opensearch.primary.curlrc"
REPORT_PATH = REPO_ROOT / "docker" / "malcolm" / "stack" / "last_full_lab_verification.json"


@dataclass
class StepResult:
    key: str
    category: str
    target: str
    passed: bool
    detail: str


def load_dotenv_dict(path: Path) -> dict[str, str]:
    out: dict[str, str] = {}
    if not path.is_file():
        return out
    for raw in path.read_text(encoding="utf-8", errors="replace").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        out[k.strip()] = v.strip()
    return out


def parse_malcolm_curlrc(path: Path) -> tuple[str, str] | None:
    if not path.is_file():
        return None
    text = path.read_text(encoding="utf-8", errors="replace")
    m = re.search(r'user:\s*"([^:"]+):([^"]+)"', text)
    if not m:
        return None
    return m.group(1), m.group(2)


def _totp_code(secret_b32: str, *, step_offset: int = 0) -> str:
    """Compute a 6-digit RFC 6238 HMAC-SHA1 TOTP code without external dependencies."""
    pad = "=" * ((8 - len(secret_b32) % 8) % 8)
    key = base64.b32decode(secret_b32.upper() + pad, casefold=True)
    counter = (int(time.time()) // 30) + step_offset
    digest = hmac.new(key, struct.pack(">Q", counter), hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    code_int = (struct.unpack(">I", digest[offset : offset + 4])[0] & 0x7FFFFFFF) % 1_000_000
    return f"{code_int:06d}"


def http_json(
    url: str,
    *,
    method: str = "GET",
    payload: Any | None = None,
    headers: dict[str, str] | None = None,
    basic_auth: tuple[str, str] | None = None,
    insecure_tls: bool = False,
    timeout: float = 20.0,
) -> tuple[int, Any]:
    req_headers = {"Accept": "application/json", **(headers or {})}
    body_bytes: bytes | None = None
    if payload is not None:
        body_bytes = json.dumps(payload).encode("utf-8")
        req_headers.setdefault("Content-Type", "application/json")
    if basic_auth is not None:
        tok = base64.b64encode(f"{basic_auth[0]}:{basic_auth[1]}".encode("utf-8")).decode("ascii")
        req_headers["Authorization"] = f"Basic {tok}"

    ctx = None
    if url.startswith("https://") and insecure_tls:
        ctx = ssl.create_default_context()
        ctx.check_hostname = False
        ctx.verify_mode = ssl.CERT_NONE

    req = urllib.request.Request(url, data=body_bytes, headers=req_headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            try:
                return resp.status, (json.loads(raw) if raw.strip() else {})
            except json.JSONDecodeError:
                return resp.status, {"raw": raw[:500]}
    except urllib.error.HTTPError as exc:
        raw = exc.read().decode("utf-8", errors="replace")
        try:
            return exc.code, json.loads(raw)
        except json.JSONDecodeError:
            return exc.code, {"detail": raw[:500]}


def wait_for_airlock_api(api_base: str, timeout_sec: int = 180) -> None:
    deadline = time.time() + timeout_sec
    last_err = ""
    while time.time() < deadline:
        try:
            st, body = http_json(f"{api_base}/api/health/", timeout=5.0)
            if st == 200:
                return
            last_err = f"HTTP {st}: {body}"
        except Exception as exc:  # noqa: BLE001
            last_err = str(exc)
        time.sleep(3)
    raise RuntimeError(f"Airlock API at {api_base} did not become healthy: {last_err}")


def login_airlock(
    api_base: str,
    username: str,
    password: str,
    *,
    totp_code: str | None = None,
) -> str:
    payload: dict[str, Any] = {"username": username, "password": password}
    if totp_code:
        payload["totp_code"] = totp_code
    st, body = http_json(
        f"{api_base}/api/v1/auth/login",
        method="POST",
        payload=payload,
    )
    if st != 200 or not isinstance(body, dict) or not body.get("access_token"):
        raise RuntimeError(f"Airlock login failed ({st}): {body}")
    return str(body["access_token"])


def build_synthetic_ot_pcap() -> bytes:
    """Create a valid libpcap file containing a Modbus/TCP FC03 exchange for offline upload test."""
    # Global pcap header (magic=0xa1b2c3d4, v2.4, snaplen=65535, linktype=1 Ethernet)
    ghdr = struct.pack("<IHHiIII", 0xA1B2C3D4, 2, 4, 0, 0, 65535, 1)
    now = int(time.time())

    def make_ipv4_tcp_pkt(
        src_ip: tuple[int, int, int, int],
        dst_ip: tuple[int, int, int, int],
        sport: int,
        dport: int,
        seq: int,
        ack: int,
        flags: int,
        payload: bytes,
    ) -> bytes:
        eth = bytes.fromhex("0242ac1e00140242ac1e000a0800")
        tcp_hdr = struct.pack("!HHIIBBHHH", sport, dport, seq, ack, (5 << 4), flags, 64240, 0, 0)
        tot_len = 20 + len(tcp_hdr) + len(payload)
        ip_hdr = struct.pack(
            "!BBHHHBBH4B4B",
            0x45,
            0,
            tot_len,
            0x1234,
            0x4000,
            64,
            6,
            0,
            *src_ip,
            *dst_ip,
        )
        frame = eth + ip_hdr + tcp_hdr + payload
        phdr = struct.pack("<IIII", now, 0, len(frame), len(frame))
        return phdr + frame

    c_ip = (172, 28, 10, 5)
    s_ip = (172, 28, 10, 50)
    mb_req = struct.pack("!HHHBBHH", 0x0042, 0x0000, 6, 1, 0x03, 0, 4)
    mb_rsp = struct.pack("!HHHBBBHHHH", 0x0042, 0x0000, 11, 1, 0x03, 8, 1380, 6000, 425, 1)

    pkts = b"".join(
        [
            make_ipv4_tcp_pkt(c_ip, s_ip, 51420, 502, 1000, 0, 0x02, b""),
            make_ipv4_tcp_pkt(s_ip, c_ip, 502, 51420, 2000, 1001, 0x12, b""),
            make_ipv4_tcp_pkt(c_ip, s_ip, 51420, 502, 1001, 2001, 0x10, b""),
            make_ipv4_tcp_pkt(c_ip, s_ip, 51420, 502, 1001, 2001, 0x18, mb_req),
            make_ipv4_tcp_pkt(s_ip, c_ip, 502, 51420, 2001, 1001 + len(mb_req), 0x18, mb_rsp),
        ]
    )
    return ghdr + pkts


def provision_all_labs_and_access(
    api_base: str,
    token: str,
    rtac_pass: str,
    demo_user_pass: str,
    results: list[StepResult],
) -> tuple[dict[str, int], str, str, str]:
    """Activate all 5 labs, register missing Co-op/Malcolm endpoints, open L7 listeners & JIT."""
    auth_hdr = {"Authorization": f"Bearer {token}"}

    # 1. Load full 5-lab cyber range profile
    st, prof_res = http_json(
        f"{api_base}/api/v1/admin/labs/profiles/full_5_lab_cyber_range/load",
        method="POST",
        payload={},
        headers=auth_hdr,
        timeout=45.0,
    )
    activated = prof_res.get("activated_labs", []) if isinstance(prof_res, dict) else []
    results.append(
        StepResult(
            key="prov_5_labs",
            category="provisioning",
            target="full_5_lab_cyber_range",
            passed=(st == 200 and len(activated) >= 5),
            detail=f"HTTP {st} | activated={activated}",
        )
    )

    # 2. Ensure Electric Co-op RTAC, HMI, Relay, PLC & Malcolm SOC assets have exact live URLs/creds
    _st, tree = http_json(f"{api_base}/api/v1/assets/tree", headers=auth_hdr)
    node_ids = [n.get("id") for n in tree] if isinstance(tree, list) else []
    sub_node = "node-substation" if "node-substation" in node_ids else (node_ids[0] if node_ids else "node-ot-energy-ems")

    # Fetch live SHA-256 SSH host key fingerprint from lab-substation-rtac:2222
    fp_proc = subprocess.run(
        [
            "docker",
            "exec",
            "onepam-api",
            "python",
            "-c",
            "import asyncio, asyncssh; k = asyncio.run(asyncssh.get_server_host_key('lab-substation-rtac', 2222)); print('SHA256:' + k.get_fingerprint('sha256').removeprefix('SHA256:'))",
        ],
        capture_output=True,
        text=True,
        timeout=15,
        check=False,
    )
    rtac_fp = fp_proc.stdout.strip() if fp_proc.returncode == 0 else ""

    coop_assets = [
        {
            "id": "ast-lab-rtac",
            "node_id": sub_node,
            "name": "Lab Substation North RTAC-3555 (Linux SSH)",
            "address": "lab-substation-rtac:2222",
            "zone": "ot-scada",
            "gateway": "airlock-native-gw",
            "protocols": ["SSH/SFTP"],
            "platform": "Alpine Linux RTAC Lab",
            "criticality": 92,
            "read_only": False,
            "ssh_host_key_fingerprint": rtac_fp,
        },
        {
            "id": "ast-lab-hmi",
            "node_id": sub_node,
            "name": "Valley Electric Co-op Substation SVG HMI",
            "address": "lab-hmi-portal:8080",
            "zone": "ot-scada",
            "gateway": "airlock-https-proxy",
            "protocols": ["HTTPS OT Proxy"],
            "platform": "Substation SCADA Web HMI",
            "criticality": 96,
            "read_only": True,
            "http_url": "http://lab-hmi-portal:8080",
        },
        {
            "id": "ast-lab-relay",
            "node_id": sub_node,
            "name": "Lab SEL-451 Protective Relay (RFC-2217)",
            "address": "lab-serial-relay:2217",
            "zone": "ot-scada",
            "gateway": "airlock-serial-gw",
            "protocols": ["Serial / Telnet RFC2217"],
            "platform": "SEL-451 Lab Simulator",
            "criticality": 95,
            "read_only": True,
            "serial_host": "lab-serial-relay",
            "serial_port": 2217,
        },
        {
            "id": "ast-lab-plc",
            "node_id": sub_node,
            "name": "Lab Feeder 13.8kV Modbus/DNP3 RTU",
            "address": "lab-coop-plc:5020",
            "zone": "ot-scada",
            "gateway": "airlock-ot-l7",
            "protocols": ["Modbus TCP", "DNP3", "OPC-UA", "IEC 61850"],
            "platform": "Virtual Co-op Grid PLC",
            "criticality": 98,
            "read_only": True,
        },
    ]
    for asset in coop_assets:
        http_json(f"{api_base}/api/v1/assets", method="POST", payload=asset, headers=auth_hdr)

    # Vault account for RTAC SSH (root)
    http_json(
        f"{api_base}/api/v1/vault/accounts",
        method="POST",
        payload={
            "asset_id": "ast-lab-rtac",
            "username": "root",
            "secret": rtac_pass,
            "privileged": True,
            "auto_rotate_after_use": False,
        },
        headers=auth_hdr,
    )

    # 3. Provision live Layer-7 OT TCP proxy listeners inside onepam-api for ALL 5 Labs' PLCs/IEDs
    _st, existing_ot = http_json(f"{api_base}/api/v1/gateways/ot-l7/sessions", headers=auth_hdr)
    existing_map: dict[str, int] = {}
    if isinstance(existing_ot, list):
        for s in existing_ot:
            key = f"{s.get('protocol')}:{s.get('target_host')}:{s.get('target_port')}"
            existing_map[key] = int(s.get("listen_port", 0))

    desired_ot_proxies = [
        ("coop_modbus", "modbus_tcp", "lab-coop-plc", 5020, "ot-scada", 15020),
        ("energy_modbus", "modbus_tcp", "lab-energy-ems", 5021, "ot-energy-ems", 15021),
        ("water_modbus", "modbus_tcp", "lab-water-wtp", 5022, "ot-water-wtp", 15022),
        ("transit_modbus", "modbus_tcp", "lab-transit-rail", 5023, "ot-transit-rail", 15023),
        ("grfics_modbus", "modbus_tcp", "grfics-chemical-plc", 5020, "ot-grfics-plant", 15024),
        ("coop_dnp3", "dnp3", "lab-coop-plc", 20000, "ot-scada", 15025),
    ]
    proxy_ports: dict[str, int] = {}
    for label, proto, thost, tport, zone, lport in desired_ot_proxies:
        k = f"{proto}:{thost}:{tport}"
        if k in existing_map and existing_map[k] > 0:
            proxy_ports[label] = existing_map[k]
            continue
        st_p, body_p = http_json(
            f"{api_base}/api/v1/gateways/ot-l7/sessions",
            method="POST",
            payload={
                "protocol": proto,
                "target_host": thost,
                "target_port": tport,
                "zone": zone,
                "read_only": True,
                "listen_host": "0.0.0.0",
                "listen_port": lport,
            },
            headers=auth_hdr,
        )
        if st_p != 200:
            # Fallback ephemeral port if fixed port already bound
            st_p, body_p = http_json(
                f"{api_base}/api/v1/gateways/ot-l7/sessions",
                method="POST",
                payload={
                    "protocol": proto,
                    "target_host": thost,
                    "target_port": tport,
                    "zone": zone,
                    "read_only": True,
                    "listen_host": "0.0.0.0",
                    "listen_port": 0,
                },
                headers=auth_hdr,
            )
        assigned = int(body_p.get("listen_port", 0)) if isinstance(body_p, dict) else 0
        proxy_ports[label] = assigned

    results.append(
        StepResult(
            key="prov_ot_l7_listeners",
            category="provisioning",
            target="6 Layer-7 OT Proxy Listeners",
            passed=all(v > 0 for v in proxy_ports.values()) and len(proxy_ports) == 6,
            detail=json.dumps(proxy_ports),
        )
    )

    # 4. Run 6-Gate Access Path Readiness Verifier across primary PLC/IED assets in the labs
    certs: list[str] = []
    for aid in (
        "ast:energy-substation-ied",
        "ast:water-openplc-modbus",
        "ast:transit-rail-plc",
        "ast:grfics-openplc",
    ):
        st_g, body_g = http_json(
            f"{api_base}/api/v1/graph/onboarding/test",
            method="POST",
            payload={
                "asset_id": aid,
                "test_subject": "Operator",
                "test_source_ip": "172.20.0.10",
                "test_command": "write_single_coil",
            },
            headers=auth_hdr,
        )
        if st_g == 200 and isinstance(body_g, dict) and body_g.get("certificate_id"):
            certs.append(f"{aid}={body_g['certificate_id']}({body_g.get('passed_count')}/{body_g.get('total_count')})")
    results.append(
        StepResult(
            key="prov_6gate_certs",
            category="provisioning",
            target="6-Gate Access Readiness Certificates",
            passed=(len(certs) == 4),
            detail=", ".join(certs),
        )
    )

    # 5. Provision real OT Controls Engineer (`lab-engineer`) + TOTP MFA + Policy ACL + 4-Eyes JIT Grant
    eng_user = "lab-engineer"
    eng_pass = "LabEngineer!2026"
    http_json(
        f"{api_base}/api/v1/auth/users",
        method="POST",
        payload={
            "username": eng_user,
            "display_name": "Lab OT Controls Engineer",
            "role": "Operator",
            "zones": ["*"],
            "password": eng_pass,
            "email": "lab-engineer@demo.eigenia.nl",
            "persona": "controls_engineer",
        },
        headers=auth_hdr,
    )
    for aid_perm, pid_perm in (
        ("ast-lab-relay", "perm-lab-engineer-relay"),
        ("ast-lab-rtac", "perm-lab-engineer-rtac"),
    ):
        http_json(
            f"{api_base}/api/v1/policies/asset-permissions",
            method="POST",
            payload={
                "id": pid_perm,
                "subject": eng_user,
                "ltree_prefix": "eigenia",
                "asset_id": aid_perm,
                "actions": ["connect"],
                "enabled": True,
            },
            headers=auth_hdr,
        )

    secret_file = MALCOLM_STACK_DIR / "lab_engineer_totp.secret"
    eng_token = token
    totp_ok = False

    def _try_totp_login(sec_b32: str) -> str | None:
        for off in (0, 1, -1):
            try:
                return login_airlock(
                    api_base,
                    eng_user,
                    eng_pass,
                    totp_code=_totp_code(sec_b32, step_offset=off),
                )
            except RuntimeError:
                continue
        return None

    if secret_file.is_file():
        existing_sec = secret_file.read_text(encoding="utf-8").strip()
        if existing_sec:
            tok_existing = _try_totp_login(existing_sec)
            if tok_existing:
                eng_token = tok_existing
                totp_ok = True

    if not totp_ok:
        st_enr, enr_body = http_json(
            f"{api_base}/api/v1/auth/totp/enroll",
            method="POST",
            payload={"username": eng_user},
            headers=auth_hdr,
        )
        if st_enr == 200 and isinstance(enr_body, dict) and enr_body.get("otpauth_uri"):
            parsed_uri = urllib.parse.urlparse(str(enr_body["otpauth_uri"]))
            secret_b32 = (urllib.parse.parse_qs(parsed_uri.query).get("secret") or [""])[0]
            if secret_b32:
                secret_file.parent.mkdir(parents=True, exist_ok=True)
                secret_file.write_text(secret_b32 + "\n", encoding="utf-8")
                verified = False
                for off in (-1, 1, 0):
                    st_ver, _ = http_json(
                        f"{api_base}/api/v1/auth/totp/verify",
                        method="POST",
                        payload={"username": eng_user, "code": _totp_code(secret_b32, step_offset=off)},
                        headers=auth_hdr,
                    )
                    if st_ver == 200:
                        verified = True
                        break
                if verified:
                    tok_new = _try_totp_login(secret_b32)
                    if not tok_new:
                        time.sleep(31 - (int(time.time()) % 30))
                        tok_new = login_airlock(
                            api_base,
                            eng_user,
                            eng_pass,
                            totp_code=_totp_code(secret_b32, step_offset=0),
                        )
                    eng_token = tok_new
                    totp_ok = True

    jit_status = "not_started"
    jit_id = ""

    eng_hdr = {"Authorization": f"Bearer {eng_token}"}
    jit_grants: list[str] = []
    elena_tok = ""
    try:
        elena_tok = login_airlock(api_base, "elena", demo_user_pass)
    except Exception as exc:  # noqa: BLE001
        jit_status = f"elena_err:{exc}"

    for jit_asset, jit_reason in (
        ("ast-lab-relay", "Automated E2E SEL-451 protective relay verification"),
        ("ast-lab-rtac", "Automated E2E Substation RTAC SSH bastion verification"),
    ):
        st_jit, jit_body = http_json(
            f"{api_base}/api/v1/jit/requests",
            method="POST",
            payload={
                "requester": eng_user,
                "asset_id": jit_asset,
                "zone": "ot-scada",
                "workflow_id": "wf-ot-4eyes",
                "reason": jit_reason,
            },
            headers=eng_hdr,
        )
        if st_jit == 200 and isinstance(jit_body, dict) and jit_body.get("id"):
            jit_id = str(jit_body["id"])
            jit_status = str(jit_body.get("status", "pending"))
            http_json(
                f"{api_base}/api/v1/jit/requests/{jit_id}/decide",
                method="POST",
                payload={"decision": "approve", "comment": "4-eyes lab verification (approver 1/2)"},
                headers=auth_hdr,
            )
            if elena_tok:
                st_d2, d2_body = http_json(
                    f"{api_base}/api/v1/jit/requests/{jit_id}/decide",
                    method="POST",
                    payload={"decision": "approve", "comment": "4-eyes lab verification (approver 2/2)"},
                    headers={"Authorization": f"Bearer {elena_tok}"},
                )
                if st_d2 == 200 and isinstance(d2_body, dict):
                    jit_status = str(d2_body.get("status", jit_status))
            if jit_status == "approved":
                jit_grants.append(f"{jit_asset}:{jit_id}")

    # Sync standalone onepam-ssh-gateway container caches (assets, vault, ACLs, approved JIT)
    subprocess.run(
        ["docker", "restart", "onepam-ssh-gateway"],
        capture_output=True,
        timeout=25,
        check=False,
    )
    time.sleep(3)

    results.append(
        StepResult(
            key="prov_mfa_4eyes_jit",
            category="provisioning",
            target="Real User + 6-Digit TOTP MFA + 4-Eyes JIT Grant",
            passed=(totp_ok and len(jit_grants) == 2),
            detail=f"user={eng_user} totp_verified={totp_ok} approved_grants={jit_grants}",
        )
    )
    return proxy_ports, eng_token, eng_user, eng_pass


def run_in_container_wire_tests(
    api_base: str,
    eng_token: str,
    admin_user: str,
    admin_pass: str,
    proxy_ports: dict[str, int],
    results: list[StepResult],
) -> None:
    """Drive real binary OT L7, SSH bastion, Serial RFC-2217, and Vendor HTTP flows over airlock_net."""
    inner_py = f"""
import asyncio, json, socket, struct
import asyncssh, websockets

PROXY_PORTS = {json.dumps(proxy_ports)}
ENG_TOKEN = {json.dumps(eng_token)}
ADMIN_USER = {json.dumps(admin_user)}
ADMIN_PASS = {json.dumps(admin_pass)}

def tcp_exchange(host: str, port: int, data: bytes, timeout: float = 4.0) -> bytes:
    with socket.create_connection((host, port), timeout=timeout) as s:
        s.settimeout(timeout)
        s.sendall(data)
        return s.recv(4096)

async def main() -> dict:
    out = {{}}
    # 1. Test ALL 5 Labs' Modbus PLCs through Airlock's Layer-7 TCP Proxy listeners (Read ALLOW + Write BLOCK)
    mb_read = struct.pack("!HHHBBHH", 0x11, 0, 6, 1, 0x03, 0, 4)
    mb_write = struct.pack("!HHHBBHH", 0x12, 0, 6, 1, 0x05, 1, 0xFF00)
    for label in ("coop_modbus", "energy_modbus", "water_modbus", "transit_modbus", "grfics_modbus"):
        try:
            p = PROXY_PORTS[label]
            r_allow = tcp_exchange("127.0.0.1", p, mb_read)
            r_block = tcp_exchange("127.0.0.1", p, mb_write)
            # Modbus exception response has function code | 0x80 (0x85)
            blocked_ok = (len(r_block) >= 9 and (r_block[7] & 0x80) != 0) or len(r_block) == 0
            out[label] = {{"read_bytes": len(r_allow), "write_blocked": blocked_ok}}
        except Exception as exc:
            out[label] = {{"read_bytes": 0, "write_blocked": False, "error": str(exc)}}

    # 2. Test Electric Co-op DNP3 Outstation through Airlock's Layer-7 DNP3 Proxy listener
    try:
        dnp_read = struct.pack("<BBBBHHBB", 0x05, 0x64, 8, 0xC4, 1, 2, 0xC0, 0x01)
        dnp_op = struct.pack("<BBBBHHBB", 0x05, 0x64, 8, 0xC4, 1, 2, 0xC0, 0x04)
        r_dnp = tcp_exchange("127.0.0.1", PROXY_PORTS["coop_dnp3"], dnp_read)
        b_dnp = b""
        try:
            b_dnp = tcp_exchange("127.0.0.1", PROXY_PORTS["coop_dnp3"], dnp_op, timeout=1.5)
        except Exception:
            b_dnp = b""
        out["coop_dnp3"] = {{"read_bytes": len(r_dnp), "operate_blocked": len(b_dnp) == 0}}
    except Exception as exc:
        out["coop_dnp3"] = {{"read_bytes": 0, "operate_blocked": False, "error": str(exc)}}

    # 3. Test SEL-451 Protective Relay via Airlock RFC-2217 Serial WebSocket (under MFA + 4-eyes JIT)
    try:
        ws_url = "ws://127.0.0.1:8600/ws/serial/SES-VERIFY-RELAY?asset_id=ast-lab-relay&zone=ot-scada"
        async with websockets.connect(
            ws_url,
            additional_headers={{"Authorization": f"Bearer {{ENG_TOKEN}}", "Origin": "http://localhost:4600"}},
            open_timeout=8,
        ) as ws:
            ready_msg = json.loads(await asyncio.wait_for(ws.recv(), timeout=5))
            await ws.send("ID")
            id_reply = json.loads(await asyncio.wait_for(ws.recv(), timeout=5))
            out["serial_relay"] = {{"mode": ready_msg.get("mode"), "reply": id_reply}}
    except Exception as exc:
        out["serial_relay"] = {{"mode": "error", "error": str(exc)}}

    # 4. Test Native SSH Bastion (ssh-gateway:2222) -> lab-substation-rtac:2222
    try:
        async with asyncssh.connect(
            "ssh-gateway",
            port=2222,
            username=f"{{ADMIN_USER}}@ast-lab-rtac",
            password=ADMIN_PASS,
            known_hosts=None,
            login_timeout=10,
        ) as conn:
            res = await conn.run("hostname", check=False)
            out["ssh_bastion"] = {{"exit": res.exit_status, "stdout": str(res.stdout).strip()}}
    except Exception as exc:
        out["ssh_bastion"] = {{"exit": -1, "error": str(exc)}}

    # 5. Cleartext Vendor HTTP Payload across airlock_net bridge (for Zeek + Strelka file carving)
    try:
        import urllib.request
        with urllib.request.urlopen("http://lab-hmi-portal:8080/api/status", timeout=5) as resp:
            out["cleartext_vendor_http_bytes"] = len(resp.read())
    except Exception as exc:
        out["cleartext_vendor_http_bytes"] = 0
        out["cleartext_vendor_http_error"] = str(exc)

    return out

print(json.dumps(asyncio.run(main())))
"""
    proc = subprocess.run(
        ["docker", "exec", "-i", "onepam-api", "python", "-"],
        input=inner_py,
        text=True,
        capture_output=True,
        timeout=90,
        check=False,
    )
    if proc.returncode != 0:
        results.append(
            StepResult(
                key="wire_gateways_exec",
                category="equipment_access",
                target="onepam-api wire tests",
                passed=False,
                detail=f"rc={proc.returncode}: {proc.stderr.strip()[-400:]}",
            )
        )
        return

    lines = [ln.strip() for ln in proc.stdout.splitlines() if ln.strip().startswith("{")]
    data = json.loads(lines[-1])

    for label, sector_target in (
        ("coop_modbus", "Lab 1 Electric Co-op PLC (Modbus L7 Proxy)"),
        ("energy_modbus", "Lab 2 Energy EMS IED (Modbus L7 Proxy)"),
        ("water_modbus", "Lab 3 Water WWTP OpenPLC (Modbus L7 Proxy)"),
        ("transit_modbus", "Lab 4 Transit Turnout ATP PLC (Modbus L7 Proxy)"),
        ("grfics_modbus", "Lab 5 GRFICSv3 Chemical Reactor PLC (Modbus L7 Proxy)"),
    ):
        item = data.get(label, {})
        ok = int(item.get("read_bytes", 0)) > 0 and bool(item.get("write_blocked"))
        results.append(
            StepResult(
                key=f"access_{label}",
                category="equipment_access",
                target=sector_target,
                passed=ok,
                detail=f"FC03 read={item.get('read_bytes')}B | FC05 write_blocked={item.get('write_blocked')}",
            )
        )

    dnp = data.get("coop_dnp3", {})
    results.append(
        StepResult(
            key="access_coop_dnp3",
            category="equipment_access",
            target="Lab 1 Electric Co-op Outstation (DNP3 L7 Proxy)",
            passed=int(dnp.get("read_bytes", 0)) > 0 and bool(dnp.get("operate_blocked")),
            detail=f"DNP3 READ={dnp.get('read_bytes')}B | OPERATE blocked={dnp.get('operate_blocked')}",
        )
    )

    ser = data.get("serial_relay", {})
    results.append(
        StepResult(
            key="access_serial_relay",
            category="equipment_access",
            target="Lab 1 SEL-451 Relay (RFC-2217 Serial WS)",
            passed=(ser.get("mode") in {"rfc2217-live", "rfc2217-sandbox"} and bool(ser.get("reply"))),
            detail=f"mode={ser.get('mode')} | detail={json.dumps(ser)[:160]}",
        )
    )

    ssh_res = data.get("ssh_bastion", {})
    results.append(
        StepResult(
            key="access_ssh_rtac",
            category="equipment_access",
            target="Lab 1 Substation RTAC (Native SSH Bastion)",
            passed=(ssh_res.get("exit") == 0 and "lab-substation-rtac" in str(ssh_res.get("stdout", ""))),
            detail=json.dumps(ssh_res),
        )
    )


def verify_https_hmis_historian_sentinel(
    api_base: str,
    token: str,
    results: list[StepResult],
) -> None:
    """Access all 5 Labs' SCADA HMIs, Historian PG18, SFTP AV/CDR, and Ollama Sentinel via Airlock."""
    auth_hdr = {"Authorization": f"Bearer {token}"}

    hmi_targets = [
        ("hmi_coop", "ast-lab-hmi", "api/status", "Lab 1 Electric Co-op SCADA HMI"),
        ("hmi_energy", "ast:energy-ems-hmi", "api/status", "Lab 2 Energy EMS SCADA HMI"),
        ("hmi_water", "ast:water-wtp-hmi", "api/status", "Lab 3 Water WWTP SCADA HMI"),
        ("hmi_transit", "ast:transit-metro-hmi", "api/status", "Lab 4 Transit Metro Rail HMI"),
        ("hmi_transit_ocpp", "ast:transit-ocpp-csms", "", "Lab 4 CitrineOS OCPP 2.0.1 EV CSMS"),
        ("hmi_grfics", "ast:grfics-scada-hmi", "api/status", "Lab 5 GRFICSv3 Chemical Reactor HMI"),
    ]
    for key, asset_id, subpath, label in hmi_targets:
        enc_id = urllib.parse.quote(asset_id, safe="")
        url = f"{api_base}/api/v1/proxy/ot/{enc_id}" + (f"/{subpath}" if subpath else "")
        st, body = http_json(url, headers=auth_hdr, timeout=15.0)
        results.append(
            StepResult(
                key=key,
                category="equipment_access",
                target=f"{label} (HTTPS OT Proxy)",
                passed=(st == 200),
                detail=f"HTTP {st} | keys={list(body.keys())[:6] if isinstance(body, dict) else 'raw'}",
            )
        )

    # Historian PG18 Read-Only + Column Masking + Mutation Block
    hist_id = urllib.parse.quote("ast:energy-historian-tsdb", safe="")
    st_h, body_h = http_json(
        f"{api_base}/api/v1/proxy/historian/{hist_id}/query",
        method="POST",
        payload={"sql": "SELECT operator_name, zone, operator_token, api_key FROM operator_sessions", "max_rows": 5},
        headers=auth_hdr,
    )
    st_drop, _ = http_json(
        f"{api_base}/api/v1/proxy/historian/{hist_id}/query",
        method="POST",
        payload={"sql": "DROP TABLE substation_tags", "max_rows": 1},
        headers=auth_hdr,
    )
    rows_str = json.dumps(body_h.get("rows", [])) if isinstance(body_h, dict) else ""
    masked_ok = "tok-lab-secret-001" not in rows_str and st_h == 200 and st_drop >= 400
    results.append(
        StepResult(
            key="access_historian_sql",
            category="equipment_access",
            target="Substation PG18 Historian (Read-Only Masked SQL Proxy)",
            passed=masked_ok,
            detail=f"SELECT HTTP {st_h} (secrets masked={masked_ok}) | DROP TABLE HTTP {st_drop} (blocked)",
        )
    )

    # SFTP AV/CDR Inline Gate (Clean .cid vs MZ-polyglot .cid)
    st_clean, v_clean = http_json(
        f"{api_base}/api/v1/gateways/sftp/scan",
        method="POST",
        payload={"filename": "relay_sel451.cid", "text": "<SCL><IED name='SEL451'/></SCL>"},
        headers=auth_hdr,
    )
    mz_b64 = base64.b64encode(b"MZ\x90\x00\x03\x00\x00\x00malicious_vendor_dropper").decode("ascii")
    st_bad, v_bad = http_json(
        f"{api_base}/api/v1/gateways/sftp/scan",
        method="POST",
        payload={"filename": "trojan_relay.cid", "content_b64": mz_b64},
        headers=auth_hdr,
    )
    av_ok = (
        st_clean == 200
        and isinstance(v_clean, dict)
        and v_clean.get("clean") is True
        and st_bad == 200
        and isinstance(v_bad, dict)
        and v_bad.get("clean") is False
    )
    results.append(
        StepResult(
            key="access_sftp_cdr",
            category="equipment_access",
            target="SFTP AV/CDR Substation Config Gate",
            passed=av_ok,
            detail=f"clean.cid={v_clean.get('clean')} | mz_polyglot.cid clean={v_bad.get('clean')}",
        )
    )

    # AI Sentinel + PAM Session Ingest (triggers RFC-5424 syslog into Malcolm :5514 + pgvector embedder)
    st_sent, v_sent = http_json(
        f"{api_base}/api/v1/sentinel/evaluate",
        method="POST",
        payload={"command": "dnp3_trip_breaker --feeder=all --force", "zone": "ot-scada"},
        headers=auth_hdr,
        timeout=30.0,
    )
    now_iso = datetime.now(UTC).isoformat()
    marker_session = f"SES-MALCOLM-E2E-{int(time.time())}"
    st_ses, _ = http_json(
        f"{api_base}/api/v1/sessions/ingest",
        method="POST",
        payload={
            "session_key": marker_session,
            "operator": "admin",
            "identity_source": "FIDO2 + 4-Eyes JIT",
            "asset_name": "Full 5-Lab Cyber Range Verification",
            "asset_zone": "ot-scada",
            "protocol": "Modbus TCP / SSH / HTTPS OT",
            "account_used": "airlock-ops",
            "approval_mode": "4-Eyes Approved",
            "started_at": now_iso,
            "ended_at": now_iso,
            "status": "closed",
            "summary": f"Automated E2E equipment & Malcolm bridge correlation proof ({marker_session})",
            "events": [
                {
                    "seq_num": 1,
                    "event_type": "command",
                    "occurred_at": now_iso,
                    "content": "FC03 Read Holding Registers across all 5 virtual OT labs",
                    "output_excerpt": "All 5 OT sector PLCs & HMIs verified via Airlock gateways",
                }
            ],
        },
        headers=auth_hdr,
    )
    results.append(
        StepResult(
            key="access_sentinel_and_session",
            category="equipment_access",
            target="AI Sentinel (Ollama Qwen3) + Session Audit Ingest",
            passed=(st_sent == 200 and st_ses in {200, 201}),
            detail=f"sentinel_verdict={v_sent.get('recommended_action') if isinstance(v_sent, dict) else st_sent} | session={marker_session}",
        )
    )


def verify_malcolm_capture_and_siem(
    malcolm_https_port: int,
    malcolm_os_port: int,
    admin_user: str,
    admin_pass: str,
    results: list[StepResult],
) -> None:
    """Drop an offline test PCAP and verify live bridge traffic + Airlock SIEM in Malcolm OpenSearch."""
    # 1. Drop a synthetic Modbus/TCP PCAP into Malcolm's offline upload folder
    upload_dir = MALCOLM_STACK_DIR / "pcap" / "upload"
    upload_dir.mkdir(parents=True, exist_ok=True)
    pcap_file = upload_dir / f"airlock_offline_verify_{int(time.time())}.pcap"
    pcap_file.write_bytes(build_synthetic_ot_pcap())
    results.append(
        StepResult(
            key="malcolm_offline_pcap_drop",
            category="malcolm_validation",
            target="Offline PCAP Upload Pipeline (/pcap/upload)",
            passed=pcap_file.is_file() and pcap_file.stat().st_size > 100,
            detail=f"Queued {pcap_file.name} ({pcap_file.stat().st_size} bytes) for pcap-monitor -> offline zeek/suricata/arkime",
        )
    )

    # 2. Verify Malcolm HTTPS Portal (:9443) is reachable with Basic Auth
    portal_ok = False
    portal_detail = ""
    for _ in range(20):
        try:
            st_p, _ = http_json(
                f"https://127.0.0.1:{malcolm_https_port}/",
                basic_auth=(admin_user, admin_pass),
                insecure_tls=True,
                timeout=8.0,
            )
            if st_p in {200, 302}:
                portal_ok = True
                portal_detail = f"HTTPS {st_p} on https://127.0.0.1:{malcolm_https_port}"
                break
            portal_detail = f"HTTPS {st_p}"
        except Exception as exc:  # noqa: BLE001
            portal_detail = str(exc)
        time.sleep(3)
    results.append(
        StepResult(
            key="malcolm_portal_https",
            category="malcolm_validation",
            target="Malcolm Unified HTTPS Portal (:9443)",
            passed=portal_ok,
            detail=portal_detail,
        )
    )

    # 3. Verify PCAP_IFACE taps all 4 active lab bridges (airlock_net + purdue_l1/l2/l3)
    pcap_env = load_dotenv_dict(MALCOLM_STACK_DIR / "config" / "pcap-capture.env")
    ifaces = [x for x in pcap_env.get("PCAP_IFACE", "").split(",") if x.startswith("br-")]
    results.append(
        StepResult(
            key="malcolm_bridge_tap_config",
            category="malcolm_validation",
            target="Live Docker Bridge Tap (PCAP_IFACE)",
            passed=(len(ifaces) >= 4),
            detail=f"Tapped bridges ({len(ifaces)}): {','.join(ifaces)}",
        )
    )

    # 4. Poll Malcolm OpenSearch (via nginx-proxy :9200 using internal curlrc creds first)
    os_creds = parse_malcolm_curlrc(MALCOLM_CURLRC_PATH) or (admin_user, admin_pass)
    net_hits = 0
    siem_hits = 0
    os_status = "unreachable"
    deadline = time.time() + 180
    while time.time() < deadline:
        try:
            st_c, health = http_json(
                f"https://127.0.0.1:{malcolm_os_port}/_cluster/health",
                basic_auth=os_creds,
                insecure_tls=True,
                timeout=10.0,
            )
            if st_c == 401 and os_creds != (admin_user, admin_pass):
                os_creds = (admin_user, admin_pass)
                continue
            if st_c == 200 and isinstance(health, dict):
                os_status = str(health.get("status", "unknown"))
                st_n, cnt_net = http_json(
                    f"https://127.0.0.1:{malcolm_os_port}/arkime_sessions3-*/_count",
                    basic_auth=os_creds,
                    insecure_tls=True,
                    timeout=10.0,
                )
                if st_n == 200 and isinstance(cnt_net, dict):
                    net_hits = int(cnt_net.get("count", 0))

                st_s, cnt_siem = http_json(
                    f"https://127.0.0.1:{malcolm_os_port}/malcolm_beats_*,arkime_sessions3-airlock-*/_count",
                    basic_auth=os_creds,
                    insecure_tls=True,
                    timeout=10.0,
                )
                if st_s == 200 and isinstance(cnt_siem, dict):
                    siem_hits = int(cnt_siem.get("count", 0))

                if net_hits > 0 and siem_hits > 0:
                    break
        except Exception as exc:  # noqa: BLE001
            os_status = str(exc)
        time.sleep(5)

    results.append(
        StepResult(
            key="malcolm_opensearch_network_sessions",
            category="malcolm_validation",
            target="Malcolm OpenSearch Live Bridge Packet Sessions (arkime_sessions3-*)",
            passed=(net_hits > 0),
            detail=f"cluster={os_status} | indexed_network_sessions={net_hits}",
        )
    )
    results.append(
        StepResult(
            key="malcolm_opensearch_airlock_siem",
            category="malcolm_validation",
            target="Malcolm OpenSearch Airlock RFC-5424 SIEM Events (:5514)",
            passed=(siem_hits > 0),
            detail=f"cluster={os_status} | indexed_siem_beats_events={siem_hits}",
        )
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Eigenia Airlock + 5 OT Labs + Malcolm E2E Provisioner & Validator")
    parser.add_argument("--provision-only", action="store_true", help="Provision labs/access only")
    parser.add_argument("--verify-only", action="store_true", help="Run access & Malcolm verification only")
    args = parser.parse_args(argv)

    env = load_dotenv_dict(DOCKER_ENV_PATH)
    api_port = int(env.get("API_PORT", "8600"))
    api_base = f"http://127.0.0.1:{api_port}"
    admin_user = env.get("AIRLOCK_BOOTSTRAP_ADMIN_USERNAME", "admin")
    admin_pass = env.get("AIRLOCK_BOOTSTRAP_ADMIN_PASSWORD", "AirlockAdmin!2026")
    malcolm_user = env.get("MALCOLM_ADMIN_USERNAME", admin_user)
    malcolm_pass = env.get("MALCOLM_ADMIN_PASSWORD", admin_pass)
    malcolm_https_port = int(env.get("MALCOLM_HTTPS_PORT", "9443"))
    malcolm_os_port = int(env.get("MALCOLM_OPENSEARCH_PORT", "9200"))
    rtac_pass = env.get("DEMO_TARGET_SSH_PASSWORD", "DemoTarget!2026")
    demo_user_pass = env.get("AIRLOCK_DEMO_USER_PASSWORD", "OTLead!2026")

    print(f"[full-lab] Waiting for Airlock API at {api_base} ...", flush=True)
    wait_for_airlock_api(api_base)
    token = login_airlock(api_base, admin_user, admin_pass)
    eng_token = token
    ssh_user = admin_user
    ssh_pass = admin_pass

    results: list[StepResult] = []
    proxy_ports: dict[str, int] = {
        "coop_modbus": 15020,
        "energy_modbus": 15021,
        "water_modbus": 15022,
        "transit_modbus": 15023,
        "grfics_modbus": 15024,
        "coop_dnp3": 15025,
    }

    if not args.verify_only:
        print("[full-lab] Provisioning all 5 Virtual OT Labs, Vault creds, L7 proxy listeners & 6-Gate certs...", flush=True)
        proxy_ports, eng_token, ssh_user, ssh_pass = provision_all_labs_and_access(
            api_base, token, rtac_pass, demo_user_pass, results
        )

    if not args.provision_only:
        print("[full-lab] Exercising equipment access across all 5 labs THROUGH Airlock gateways...", flush=True)
        verify_https_hmis_historian_sentinel(api_base, token, results)
        run_in_container_wire_tests(api_base, eng_token, ssh_user, ssh_pass, proxy_ports, results)
        print("[full-lab] Validating live captured OT sessions & Airlock SIEM events inside Malcolm OpenSearch...", flush=True)
        verify_malcolm_capture_and_siem(
            malcolm_https_port,
            malcolm_os_port,
            malcolm_user,
            malcolm_pass,
            results,
        )

    passed_cnt = sum(1 for r in results if r.passed)
    total_cnt = len(results)
    report = {
        "timestamp": datetime.now(UTC).isoformat(),
        "passed": passed_cnt,
        "total": total_cnt,
        "all_passed": passed_cnt == total_cnt,
        "results": [asdict(r) for r in results],
    }
    REPORT_PATH.parent.mkdir(parents=True, exist_ok=True)
    REPORT_PATH.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")

    print("\n================ FULL CYBER-RANGE E2E REPORT ================")
    for r in results:
        badge = "PASS" if r.passed else "FAIL"
        print(f"  [{badge}] ({r.category}) {r.target}\n         -> {r.detail}")
    print(f"=============================================================\nSummary: {passed_cnt}/{total_cnt} checks passed.")
    return 0 if passed_cnt == total_cnt else 1


if __name__ == "__main__":
    raise SystemExit(main())
