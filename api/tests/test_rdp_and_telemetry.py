"""Tests for HTML5 RDP guacd WS proxy, OpenTelemetry, SIEM forwarding, and Kanban sync."""

from __future__ import annotations

import asyncio
from unittest.mock import AsyncMock, MagicMock, patch

from fastapi.testclient import TestClient

from onepam.board.store import BoardStore
from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.factory import create_app
from onepam.core.telemetry import SIEMForwarder, configure_opentelemetry
from onepam.routes.board import spawn_sentinel_incident_card


def _make_client(**extra_settings) -> TestClient:
    settings = AirlockSettings(
        allowed_hosts=["testserver", "localhost", "127.0.0.1"],
        master_key=generate_master_key(),
        **extra_settings,
    )
    return TestClient(create_app(settings=settings))


def test_rdp_websocket_graceful_offline_status_and_acl_gate() -> None:
    """Verify WS /ws/rdp/{session_id} emits ACL status and clean guacd_offline frame."""
    with _make_client(guacd_host="127.0.0.1", guacd_port=64999) as client:
        with client.websocket_connect(
            "/ws/rdp/rdp-ses-1?zone=ot-scada&asset_id=ast:scada-hmi"
        ) as ws:
            status_frame = ws.receive_json()
            assert status_frame["type"] == "status"
            assert status_frame["session_id"] == "rdp-ses-1"
            assert status_frame["guacd_target"] == "127.0.0.1:64999"
            assert "clipboard_acl" in status_frame

            offline_frame = ws.receive_json()
            assert offline_frame["type"] == "guacd_offline"
            assert "--profile rdp" in offline_frame["detail"]


def test_rdp_websocket_relays_frames_when_guacd_connected() -> None:
    """Verify binary/text Guacamole instructions relay cleanly between WS and TCP guacd."""

    class _FakeReader:
        def __init__(self) -> None:
            self._sent = False

        async def read(self, _n: int) -> bytes:
            if not self._sent:
                self._sent = True
                return b"5.ready,10.client-123;"
            await asyncio.sleep(0.02)
            return b""

    class _FakeWriter:
        def __init__(self) -> None:
            self.written: list[bytes] = []

        def write(self, data: bytes) -> None:
            self.written.append(data)

        async def drain(self) -> None:
            return None

        def close(self) -> None:
            return None

        async def wait_closed(self) -> None:
            return None

    fake_writer = _FakeWriter()
    with (
        patch(
            "onepam.routes.rdp_ws._connect_guacd",
            AsyncMock(return_value=(_FakeReader(), fake_writer)),
        ),
        _make_client() as client,
    ):
        with client.websocket_connect("/ws/rdp/rdp-live?zone=eu-prod") as ws:
            status_frame = ws.receive_json()
            assert status_frame["type"] == "status"
            ws.send_text("6.select,3.rdp;")
            relayed = ws.receive_text()
            assert "5.ready,10.client-123;" in relayed
        assert any(b"6.select,3.rdp;" in chunk for chunk in fake_writer.written)


async def test_siem_forwarder_and_opentelemetry_setup(capsys) -> None:
    """Verify OTel instrumentation toggles cleanly and SIEMForwarder signs + retries."""
    siem = SIEMForwarder(
        webhook_url="https://siem.example.eu/events",
        signing_secret=generate_master_key(),
    )
    ok_resp = MagicMock()
    ok_resp.raise_for_status = MagicMock()
    fake_http = AsyncMock()
    fake_http.__aenter__ = AsyncMock(return_value=fake_http)
    fake_http.__aexit__ = AsyncMock(return_value=False)
    fake_http.post = AsyncMock(return_value=ok_resp)

    with patch("onepam.core.telemetry.httpx.AsyncClient", return_value=fake_http):
        sent = await siem.forward_event({"action": "AUTO_KILL", "actor": "marco"})
    assert sent is True
    call_headers = fake_http.post.call_args.kwargs["headers"]
    assert call_headers["X-Airlock-SIEM-Signature"].startswith("sha256=")

    settings_on = AirlockSettings(
        allowed_hosts=["testserver"],
        master_key=generate_master_key(),
        otel_endpoint="http://127.0.0.1:4318/v1/traces",
    )
    with patch("onepam.core.telemetry.OTLPSpanExporter", return_value=MagicMock()):
        app_on = create_app(settings=settings_on)
        assert configure_opentelemetry(app_on, settings_on) is True

    fake_http.post = AsyncMock(side_effect=ConnectionError("siem down"))
    with patch("onepam.core.telemetry.httpx.AsyncClient", return_value=fake_http):
        failed = await siem.forward_event({"action": "login"})
    assert failed is False
    assert "SIEM forwarding error" in capsys.readouterr().err


async def test_kanban_bidirectional_asset_and_sentinel_incident_sync() -> None:
    """Verify active assets card syncs into AssetStore+Graph and AUTO_KILL spawns incident card."""
    with _make_client() as client:
        resp = client.post(
            "/api/v1/board/cards",
            json={
                "id": "turbine-hmi-2",
                "column": "assets",
                "title": "Rhine Turbine PLC",
                "subtitle": "Modbus gateway",
                "zone": "ot-scada",
                "protocol": "RDP (guacd)",
                "auth_mode": "4-Eyes JIT",
                "sentinel_policy": "STEP_UP",
                "status": "active",
                "graph_node_id": "ast:rhine-turbine",
            },
        )
        assert resp.status_code == 200
        assets = client.get("/api/v1/assets").json()
        assert any(a["id"] == "ast:rhine-turbine" for a in assets)
        topo = client.get("/api/v1/graph/topology").json()
        assert any(n["id"] == "ast:rhine-turbine" for n in topo["nodes"])

        store: BoardStore = client.app.state.airlock.board_store
        inc = await spawn_sentinel_incident_card(
            store,
            session_id="ses-incident-9",
            command="rm -rf /",
            zone="eu-prod",
            risk_score=100,
        )
        assert inc.column == "sentinel"
        assert "incident" in inc.tags
