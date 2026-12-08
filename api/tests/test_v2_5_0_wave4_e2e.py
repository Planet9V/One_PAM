"""Wave 4 (v2.5.0) E2E tests: Layer-7 OT proxy, KMS auto-unseal, FIPS Docker, lead CRM & demo."""

from __future__ import annotations

import asyncio
import base64
import importlib.util
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock, patch

from fastapi.testclient import TestClient

from onepam.auth.tokens import issue_token
from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.factory import create_app
from onepam.core.kms import KMSAutoUnsealManager
from onepam.gateways.ot_l7_proxy import (
    PRESET_OT_FRAMES,
    OTProtocolProxyManager,
    OTProxySessionCreateIn,
    inspect_ot_frame,
)

REPO_ROOT = Path(__file__).resolve().parents[2]


def _make_settings(*, seed_demo: bool = False, lead_webhook: str = "") -> AirlockSettings:
    return AirlockSettings(
        allowed_hosts=["testserver", "localhost", "127.0.0.1"],
        master_key=generate_master_key(),
        auth_enforced=True,
        seed_demo_users=seed_demo,
        production_mode=False,
        embed_base_url="",
        openbao_url="",
        lead_webhook_url=lead_webhook,
    )


def _auth_header(cfg: AirlockSettings, *, role: str = "SystemAdmin") -> dict[str, str]:
    tok = issue_token(
        subject="admin" if role == "SystemAdmin" else "ot-lead",
        role=role,
        master_key_b64=cfg.master_key,
        ttl_seconds=3600,
    )
    return {"Authorization": f"Bearer {tok}"}


def test_ot_l7_binary_frame_inspection_all_protocols() -> None:
    """Modbus, DNP3, OPC-UA & IEC 61850 allow reads and block writes in read-only mode."""
    for preset_name, expected_allowed in [
        ("modbus_read_coils", True),
        ("modbus_write_coil", False),
        ("modbus_write_registers", False),
        ("dnp3_read", True),
        ("dnp3_breaker_operate", False),
        ("dnp3_cold_restart", False),
        ("opcua_read", True),
        ("opcua_write", False),
        ("iec61850_read", True),
        ("iec61850_operate", False),
    ]:
        proto, raw = PRESET_OT_FRAMES[preset_name]
        verdict = inspect_ot_frame(proto, raw, read_only=True)
        assert verdict.allowed is expected_allowed, preset_name
        if preset_name == "modbus_write_coil":
            exc_bytes = bytes.fromhex(verdict.response_frame_hex)
            assert len(exc_bytes) == 9
            assert exc_bytes[7] == (0x05 | 0x80)
            assert exc_bytes[8] == 0x01

    # Write permitted only when JIT write session sets read_only=False
    proto, write_raw = PRESET_OT_FRAMES["modbus_write_coil"]
    assert inspect_ot_frame(proto, write_raw, read_only=False).allowed is True


async def test_ot_l7_live_loopback_proxy_allows_read_and_blocks_coil_write() -> None:
    """Live TCP proxy forwards Modbus read to PLC and blocks coil write with exception."""
    plc_received: list[bytes] = []

    async def _mock_plc(r: asyncio.StreamReader, w: asyncio.StreamWriter) -> None:
        try:
            while True:
                data = await r.read(4096)
                if not data:
                    break
                plc_received.append(data)
                w.write(b"\x00\x01\x00\x00\x00\x04\x01\x01\x01\xff")
                await w.drain()
        finally:
            w.close()

    plc_server = await asyncio.start_server(_mock_plc, host="127.0.0.1", port=0)
    plc_port = int(plc_server.sockets[0].getsockname()[1])

    mgr = OTProtocolProxyManager()
    session = await mgr.start_session(
        OTProxySessionCreateIn(
            protocol="modbus_tcp",
            target_host="127.0.0.1",
            target_port=plc_port,
            read_only=True,
            actor="ot-lead",
        )
    )
    try:
        reader, writer = await asyncio.open_connection("127.0.0.1", session.listen_port)
        # 1) Send Modbus Read Coils -> forwarded to mock PLC
        _, read_frame = PRESET_OT_FRAMES["modbus_read_coils"]
        writer.write(read_frame)
        await writer.drain()
        read_reply = await asyncio.wait_for(reader.read(64), timeout=2.0)
        assert read_reply.endswith(b"\xff")
        assert len(plc_received) == 1

        # 2) Send Modbus Write Single Coil -> blocked at proxy with 0x85 0x01 exception
        _, write_frame = PRESET_OT_FRAMES["modbus_write_coil"]
        writer.write(write_frame)
        await writer.drain()
        exc_reply = await asyncio.wait_for(reader.read(64), timeout=2.0)
        assert len(exc_reply) == 9
        assert exc_reply[7] == 0x85 and exc_reply[8] == 0x01
        assert len(plc_received) == 1, "Write coil frame must NEVER reach the PLC target"

        sessions = mgr.list_sessions()
        assert sessions[0].frames_inspected == 2
        assert sessions[0].frames_blocked == 1
        writer.close()
    finally:
        await mgr.stop_all()
        plc_server.close()
        await plc_server.wait_closed()


async def test_kms_auto_unseal_local_and_openbao_transit() -> None:
    """Verify KMS wrap/unwrap roundtrip locally and via mocked OpenBao Transit HTTP."""
    mk = generate_master_key()
    local_kms = KMSAutoUnsealManager(provider="local", master_key_b64=mk, fips_mode=True)
    status = local_kms.get_status()
    assert status.auto_unseal_ready is True and status.fips_aligned is True
    rt = await local_kms.test_roundtrip()
    assert rt.passed is True and rt.ciphertext_prefix.startswith("v1:kms:local:")

    captured_pt: dict[str, str] = {}

    def _mock_post(url: str, *, headers: dict[str, str], json: dict[str, str]) -> MagicMock:
        assert headers["X-Vault-Token"] == "bao-tok"
        resp = MagicMock()
        resp.raise_for_status = MagicMock()
        if url.endswith("/encrypt/airlock-kek"):
            captured_pt["val"] = json["plaintext"]
            resp.json.return_value = {"data": {"ciphertext": "vault:v1:cipherdemo"}}
        else:
            resp.json.return_value = {"data": {"plaintext": captured_pt["val"]}}
        return resp

    bao_kms = KMSAutoUnsealManager(
        provider="openbao_transit",
        key_id="airlock-kek",
        endpoint="http://127.0.0.1:8200",
        token="bao-tok",
        master_key_b64=mk,
    )
    with patch("onepam.core.kms.httpx.Client") as mock_client_cls:
        client_inst = MagicMock()
        client_inst.post.side_effect = _mock_post
        mock_client_cls.return_value.__enter__.return_value = client_inst
        bao_rt = await bao_kms.test_roundtrip()
        assert bao_rt.passed is True
        assert bao_rt.ciphertext_prefix.startswith("vault:v1:")
        raw_b64 = base64.b64encode(b"0" * 32).decode("ascii")
        assert bao_kms.unwrap_kek(bao_kms.wrap_kek(raw_b64)) == raw_b64


def test_wave4_api_endpoints_leads_crm_webhook_meta_and_fips_dockerfile() -> None:
    """Verify OT-L7 API, KMS API, Lead status PATCH, webhook fire, meta demo_sandbox, FIPS img."""
    cfg = _make_settings(seed_demo=True, lead_webhook="https://hooks.eigenia.test/leads")
    hdr = _auth_header(cfg)
    app = create_app(settings=cfg)

    with TestClient(app) as client:
        # 1) meta exposes demo_sandbox=True
        meta = client.get("/api/v1/meta")
        assert meta.status_code == 200
        assert meta.json()["demo_sandbox"] is True
        assert meta.json()["version"] == "2.5.0"

        # 2) OT L7 inspect & session start/stop API
        v_resp = client.post(
            "/api/v1/gateways/ot-l7/inspect",
            json={"protocol": "modbus_tcp", "preset": "modbus_write_coil", "read_only": True},
            headers=hdr,
        )
        assert v_resp.status_code == 200
        assert v_resp.json()["action"] == "BLOCK"

        s_resp = client.post(
            "/api/v1/gateways/ot-l7/sessions",
            json={"protocol": "dnp3", "target_host": "127.0.0.1", "target_port": 20000},
            headers=hdr,
        )
        assert s_resp.status_code == 200
        sid = s_resp.json()["id"]
        del_resp = client.delete(f"/api/v1/gateways/ot-l7/sessions/{sid}", headers=hdr)
        assert del_resp.status_code == 200

        # 3) KMS status + roundtrip test endpoints
        kms_st = client.get("/api/v1/admin/kms/status", headers=hdr)
        assert kms_st.status_code == 200 and kms_st.json()["auto_unseal_ready"] is True
        kms_rt = client.post("/api/v1/admin/kms/test-roundtrip", headers=hdr)
        assert kms_rt.status_code == 200 and kms_rt.json()["passed"] is True

        # 4) Lead webhook trigger + admin status update
        mock_post = AsyncMock()
        mock_post.return_value = MagicMock(raise_for_status=MagicMock())
        with patch("onepam.routes.solutions.httpx.AsyncClient") as mock_async_cls:
            mock_async = AsyncMock()
            mock_async.post = mock_post
            mock_async_cls.return_value.__aenter__.return_value = mock_async
            created = client.post(
                "/api/v1/solutions/electric-coop/leads",
                json={
                    "organization": "Dakota Co-op",
                    "contact_name": "J. Doe",
                    "email": "j.doe@dakota.coop",
                    "site_count": 14,
                },
            )
            assert created.status_code == 201
            assert mock_post.await_count == 1
            lead_id = created.json()["id"]
            assert created.json()["status"] == "new"

        patched = client.patch(
            f"/api/v1/solutions/leads/{lead_id}",
            json={"status": "pilot_scheduled"},
            headers=hdr,
        )
        assert patched.status_code == 200
        assert patched.json()["status"] == "pilot_scheduled"

    # 5) Verify Alembic 0015 & docker/api.fips.Dockerfile
    mig_path = REPO_ROOT / "api" / "alembic" / "versions" / "0015_v2_5_0_lead_status.py"
    spec = importlib.util.spec_from_file_location("mig_0015", mig_path)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    assert mod.revision == "0015_v2_5_0_lead_status"
    assert mod.down_revision == "0014_v2_4_0_solution_leads"

    fips_df = (REPO_ROOT / "docker" / "api.fips.Dockerfile").read_text(encoding="utf-8")
    assert "AIRLOCK_FIPS_MODE=true" in fips_df
    assert "run_fips_kat_self_test" in fips_df
