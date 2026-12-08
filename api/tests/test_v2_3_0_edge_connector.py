"""TDD tests for Airlock v2.3.0 outbound-only airlock-edge reverse-tunnel connector."""

from __future__ import annotations

import asyncio
import contextlib
import json

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from onepam.auth.tokens import issue_token
from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.factory import create_app
from onepam.edge.agent import AirlockEdgeAgent
from onepam.edge.broker import EdgeTunnelBroker
from onepam.edge.protocol import EdgeFrame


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


def test_edge_node_enrollment_rotate_revoke_and_ws_registration() -> None:
    """Test REST lifecycle, WS token authentication, and token rotation/revocation."""
    settings = _make_settings()
    app = create_app(settings=settings)
    headers = _admin_headers(settings)

    with TestClient(app) as client:
        resp = client.post(
            "/api/v1/edge/nodes",
            headers=headers,
            json={
                "name": "Substation Alpha Edge",
                "zone": "ot-substation",
                "ltree_prefix": "eigenia.ot.substation_a",
                "allowed_cidrs": ["10.20.0.0/16"],
            },
        )
        assert resp.status_code == 200
        enrolled = resp.json()
        node_id = enrolled["node"]["id"]
        token1 = enrolled["enrollment_token"]
        assert token1.startswith("airlock_edge_")
        assert enrolled["ws_path"] == f"/ws/edge/{node_id}"
        assert "python -m onepam.edge.agent" in enrolled["docker_command"]

        # Reject bad token on /ws/edge/{node_id}
        with pytest.raises(WebSocketDisconnect) as exc_info:
            with client.websocket_connect(
                f"/ws/edge/{node_id}",
                headers={"Authorization": "Bearer wrong-token"},
            ):
                pass
        assert exc_info.value.code == 4401

        # Connect with valid token, send hello + heartbeat, verify online status
        with client.websocket_connect(
            f"/ws/edge/{node_id}",
            headers={"Authorization": f"Bearer {token1}"},
        ) as ws:
            ws.send_text(
                json.dumps(
                    {
                        "type": "hello",
                        "agent_version": "2.3.0",
                        "capabilities": ["tcp-tunnel", "ssh"],
                    }
                )
            )
            ws.send_text(json.dumps({"type": "heartbeat", "agent_version": "2.3.0"}))
            nodes_resp = client.get("/api/v1/edge/nodes", headers=headers)
            assert nodes_resp.status_code == 200
            matched = [n for n in nodes_resp.json() if n["id"] == node_id][0]
            assert matched["status"] == "online"
            assert matched["agent_version"] == "2.3.0"
            assert matched["capabilities"] == ["tcp-tunnel", "ssh"]

        # Rotate token invalidates token1 and issues token2
        rot_resp = client.post(f"/api/v1/edge/nodes/{node_id}/rotate-token", headers=headers)
        assert rot_resp.status_code == 200
        token2 = rot_resp.json()["enrollment_token"]
        assert token2 != token1

        with pytest.raises(WebSocketDisconnect) as exc_old:
            with client.websocket_connect(
                f"/ws/edge/{node_id}",
                headers={"Authorization": f"Bearer {token1}"},
            ):
                pass
        assert exc_old.value.code == 4401

        with client.websocket_connect(
            f"/ws/edge/{node_id}",
            headers={"Authorization": f"Bearer {token2}"},
        ) as ws2:
            ws2.send_text(json.dumps({"type": "hello", "agent_version": "2.3.0"}))

        # Revoke node permanently blocks reconnects until deleted
        rev_resp = client.post(f"/api/v1/edge/nodes/{node_id}/revoke", headers=headers)
        assert rev_resp.status_code == 200
        assert rev_resp.json()["status"] == "revoked"

        with pytest.raises(WebSocketDisconnect) as exc_rev:
            with client.websocket_connect(
                f"/ws/edge/{node_id}",
                headers={"Authorization": f"Bearer {token2}"},
            ):
                pass
        assert exc_rev.value.code == 4401

        del_resp = client.delete(f"/api/v1/edge/nodes/{node_id}", headers=headers)
        assert del_resp.status_code == 200
        assert del_resp.json()["deleted"] is True


class _QueuePairWs:
    """In-memory bidirectional WebSocket adapter connecting EdgeTunnelBroker & AirlockEdgeAgent."""

    def __init__(self) -> None:
        self.broker_to_agent: asyncio.Queue[str | None] = asyncio.Queue()
        self.agent_to_broker: asyncio.Queue[str | None] = asyncio.Queue()

    async def send_text(self, text: str) -> None:
        await self.broker_to_agent.put(text)

    async def agent_recv(self) -> str | None:
        return await self.broker_to_agent.get()

    async def agent_send(self, text: str) -> None:
        await self.agent_to_broker.put(text)


@pytest.mark.asyncio
async def test_edge_broker_and_agent_multiplexed_tcp_forwarding_and_cidr_block() -> None:
    """Verify full multiplexed TCP echo relay through EdgeTunnelBroker + AirlockEdgeAgent."""

    async def _echo_handler(
        reader: asyncio.StreamReader,
        writer: asyncio.StreamWriter,
    ) -> None:
        try:
            while True:
                data = await reader.read(4096)
                if not data:
                    break
                writer.write(b"ECHO:" + data)
                await writer.drain()
        finally:
            writer.close()
            with contextlib.suppress(Exception):
                await writer.wait_closed()

    echo_server = await asyncio.start_server(_echo_handler, host="127.0.0.1", port=0)
    echo_port = int(echo_server.sockets[0].getsockname()[1])

    broker = EdgeTunnelBroker()
    ws_pair = _QueuePairWs()
    broker.register_connection("edge-1", ws_pair)  # type: ignore[arg-type]

    agent = AirlockEdgeAgent(
        node_id="edge-1",
        token="edge_tok",
        control_plane_url="https://airlock.example.local",
        allowed_cidrs=["127.0.0.1/32"],
        heartbeat_interval=30.0,
    )

    async def _pump_to_broker() -> None:
        while True:
            raw = await ws_pair.agent_to_broker.get()
            if raw is None:
                break
            broker.handle_incoming_frame("edge-1", raw)

    agent_task = asyncio.create_task(
        agent.handle_transport(ws_pair.agent_recv, ws_pair.agent_send)
    )
    pump_task = asyncio.create_task(_pump_to_broker())

    try:
        # 1. Relay via transient local TCP forwarder to loopback echo target
        async with broker.open_local_tcp_forwarder(
            "edge-1",
            "127.0.0.1",
            echo_port,
        ) as (fwd_host, fwd_port):
            reader, writer = await asyncio.open_connection(fwd_host, fwd_port)
            writer.write(b"modbus-read-coils")
            await writer.drain()
            reply = await asyncio.wait_for(reader.read(1024), timeout=3.0)
            assert reply == b"ECHO:modbus-read-coils"
            writer.close()
            with contextlib.suppress(Exception):
                await writer.wait_closed()

        # 2. Enforce CIDR policy block against disallowed host
        with pytest.raises(RuntimeError, match="allowed_cidrs"):
            await broker.open_tcp_tunnel("edge-1", "10.99.99.99", 502, timeout=3.0)

        # 3. Verify revoke frame stops agent loop
        await ws_pair.send_text(
            EdgeFrame(type="revoke", reason="admin_revoked").model_dump_json()
        )
        await asyncio.wait_for(agent_task, timeout=2.0)
        assert agent.revoked is True
    finally:
        await ws_pair.broker_to_agent.put(None)
        await ws_pair.agent_to_broker.put(None)
        agent_task.cancel()
        pump_task.cancel()
        with contextlib.suppress(asyncio.CancelledError, Exception):
            await agent_task
        with contextlib.suppress(asyncio.CancelledError, Exception):
            await pump_task
        echo_server.close()
        await echo_server.wait_closed()
