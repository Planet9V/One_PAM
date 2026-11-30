"""Tests for Native Apache-2.0 asyncssh Gateway, Serial RFC 2217 Bridge, and HTTPS OT Proxy."""

from __future__ import annotations

from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi.testclient import TestClient

from onepam.assets.store import AssetOut, AssetStore
from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.factory import create_app
from onepam.gateways.https_ot_proxy import (
    HTTPSOTPortalProxy,
    HTTPSProxyBlockedError,
    validate_ot_proxy_url,
)
from onepam.gateways.serial_bridge import (
    COM_PORT_OPTION,
    IAC,
    SB,
    SE,
    WILL,
    RFC2217Codec,
    SerialConsoleBridge,
)
from onepam.gateways.ssh_server import NativeSSHGateway
from onepam.packs.loader import load_sector_pack
from onepam.sentinel.session_guard import SessionGuardStateMachine


async def test_native_ssh_gateway_lifecycle_soft_exit_and_sftp_quarantine() -> None:
    """Verify ephemeral asyncssh listener start/stop, OT Soft-Exit, and SFTP SHA-256 hashing."""
    audit_events: list[tuple[str, str, str]] = []

    async def _on_audit(actor: str, zone: str, action: str, payload: dict[str, object]) -> None:
        _ = payload
        audit_events.append((actor, zone, action))

    gw = NativeSSHGateway(
        host="127.0.0.1",
        port=0,
        default_zone="ot-substation",
        audit_callback=_on_audit,
    )
    bound_port = await gw.start()
    try:
        assert gw.running is True
        assert bound_port > 0

        guard = SessionGuardStateMachine(
            session_id="ssh-1",
            zone="ot-substation",
            operator="elena",
        )
        safe = await gw.evaluate_session_command(
            command="ls -la",
            operator="elena",
            zone="ot-substation",
            guard=guard,
        )
        assert safe["allowed"] is True

        blocked = await gw.evaluate_session_command(
            command="rm -rf /",
            operator="elena",
            zone="ot-substation",
            guard=guard,
        )
        assert blocked["allowed"] is False
        assert blocked["terminate"] is False  # OT Soft-Exit holds connection instead of hard kill
        assert blocked["guard_state"] == "DUAL_WARNING"

        await gw.record_sftp_transfer("sel451.cid", "deadbeef" * 8, 4096)
        assert len(gw.quarantined_transfers) == 1
        assert any(ev[2] == "SFTP_FILE_QUARANTINED" for ev in audit_events)
    finally:
        await gw.stop()
        assert gw.running is False


async def test_rfc2217_codec_and_serial_console_bridge() -> None:
    """Verify RFC 2217 framing, Telnet stripping, and Sentinel-gated serial relay commands."""
    do_cmd = RFC2217Codec.build_do_com_port()
    assert do_cmd == bytes([IAC, WILL, COM_PORT_OPTION])
    baud_cmd = RFC2217Codec.build_baud_rate_command(9600)
    assert baud_cmd[:4] == bytes([IAC, SB, COM_PORT_OPTION, 1])
    assert baud_cmd[-2:] == bytes([IAC, SE])

    raw_stream = do_cmd + baud_cmd + b"SEL-451> STATUS OK\r\n"
    clean_text, negs = RFC2217Codec.strip_telnet_control(raw_stream)
    assert clean_text == "SEL-451> STATUS OK\r\n"
    assert len(negs) == 2

    coop = load_sector_pack("electric_coop")
    bridge = SerialConsoleBridge(
        zone="ot-substation",
        extra_rules=tuple(coop.extra_rules),
        extra_high_criticality_zones=tuple(coop.high_risk_zones),
        extra_ot_zones=tuple(coop.safe_mode_zones),
    )
    ok = await bridge.send_command("STA")
    assert ok["allowed"] is True
    assert "SEL-451 RELAY" in ok["response"]

    held = await bridge.send_command("erase_relay confirm=yes")
    assert held["allowed"] is False
    assert held["guard_state"] == "DUAL_WARNING"


async def test_https_ot_proxy_ssrf_readonly_sis_and_forwarding() -> None:
    """Verify SSRF metadata blocks, read-only SIS enforcement, and mocked upstream proxy."""
    with pytest.raises(HTTPSProxyBlockedError) as exc_meta:
        validate_ot_proxy_url("http://169.254.169.254/latest/meta-data/")
    assert exc_meta.value.status_code == 403

    with pytest.raises(HTTPSProxyBlockedError):
        validate_ot_proxy_url("http://user:pass@172.30.1.5/admin")

    with pytest.raises(HTTPSProxyBlockedError):
        validate_ot_proxy_url("https://127.0.0.1:8443")

    store = AssetStore()
    mfg = load_sector_pack("critical_manufacturing")
    store.apply_sector_pack(mfg)
    proxy = HTTPSOTPortalProxy(asset_store=store)

    # Read-only SIS asset must reject POST/PUT/DELETE with 403
    with pytest.raises(HTTPSProxyBlockedError) as exc_ro:
        await proxy.forward(
            asset_id="ast:sis-guardlogix",
            method="POST",
            subpath="api/setpoint",
            body=b'{"trip":true}',
        )
    assert exc_ro.value.status_code == 403

    # Registered Ignition HMI allows GET cleanly with Set-Cookie stripped
    store._assets["ast:test-derms"] = AssetOut(
        id="ast:test-derms",
        node_id="node-l3",
        name="DERMS UI",
        address="172.30.14.30:443",
        zone="ot-derms",
        gateway="airlock-https-proxy",
        protocols=["HTTPS OT Proxy"],
        platform="Linux/DERMS",
        criticality=95,
        http_url="https://172.30.14.30:8443",
    )
    upstream_resp = MagicMock()
    upstream_resp.status_code = 200
    upstream_resp.content = b'{"inverter":"online"}'
    upstream_resp.headers = {"content-type": "application/json", "set-cookie": "SESSION=secret"}
    fake_http = AsyncMock()
    fake_http.__aenter__ = AsyncMock(return_value=fake_http)
    fake_http.__aexit__ = AsyncMock(return_value=False)
    fake_http.request = AsyncMock(return_value=upstream_resp)

    with patch("onepam.gateways.https_ot_proxy.httpx.AsyncClient", return_value=fake_http):
        res = await proxy.forward(asset_id="ast:test-derms", method="GET", subpath="api/health")
    assert res.status_code == 200
    assert "set-cookie" not in res.headers
    assert b"online" in res.body


def test_gateways_status_and_serial_ws_routes() -> None:
    """Verify /api/v1/gateways/status (koko_retired=True) and /ws/serial/{id} flow."""
    settings = AirlockSettings(
        allowed_hosts=["testserver", "localhost"],
        master_key=generate_master_key(),
        sector_pack="electric_coop",
    )
    with TestClient(create_app(settings=settings)) as client:
        st = client.get("/api/v1/gateways/status")
        assert st.status_code == 200
        body = st.json()
        assert body["koko_retired"] is True
        assert body["license_posture"] == "Apache-2.0"
        assert body["active_sector_pack"] == "electric_coop"

        with client.websocket_connect("/ws/serial/ser-1?zone=ot-substation") as ws:
            ready = ws.receive_json()
            assert ready["type"] == "ready"
            ws.send_text("STA")
            out = ws.receive_json()
            assert out["allowed"] is True
            assert "SEL-451 RELAY" in out["response"]
