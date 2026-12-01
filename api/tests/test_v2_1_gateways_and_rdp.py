"""TDD tests for Milestone P4: gateway audit attribution, Guacamole ACL/recording & prod overlay."""

from __future__ import annotations

import asyncio
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock, patch

from fastapi.testclient import TestClient

from onepam.assets.store import AssetOut
from onepam.auth.tokens import issue_token
from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.factory import create_app
from onepam.gateways.guac_inspector import GuacInstructionParser, GuacPolicyEnforcer
from onepam.policies.store import ClipboardACL, FileTransferACL
from onepam.workflows.models import JITDecisionIn, JITRequestIn


def test_gateway_routes_record_authenticated_actor_username() -> None:
    """Verify HTTPS OT & Historian proxies audit the authenticated principal username."""
    master_key = generate_master_key()
    settings = AirlockSettings(
        allowed_hosts=["testserver", "localhost"],
        master_key=master_key,
        auth_enforced=True,
        sandbox_fallback_enabled=True,
        database_url="",
        redis_url="",
    )
    app = create_app(settings=settings)
    elena_jwt = issue_token(
        subject="elena",
        role="Operator",
        master_key_b64=master_key,
    )
    auditor_jwt = issue_token(
        subject="sec-auditor",
        role="SecurityAuditor",
        master_key_b64=master_key,
    )
    headers = {"Authorization": f"Bearer {elena_jwt}"}
    audit_headers = {"Authorization": f"Bearer {auditor_jwt}"}

    with TestClient(app) as client:
        store = client.app.state.airlock.asset_store
        store._assets["ast:sub-hmi"] = AssetOut(
            id="ast:sub-hmi",
            node_id="node-ot-scada",
            name="Substation HMI",
            address="172.30.14.30:443",
            zone="ot-scada",
            gateway="airlock-https-proxy",
            protocols=["HTTPS OT Proxy"],
            platform="Linux/HMI",
            criticality=95,
            http_url="https://172.30.14.30:8443",
        )

        hist_resp = client.post(
            "/api/v1/proxy/historian/ast:pg-core/query",
            headers=headers,
            json={"sql": "SELECT tag_name, value FROM tags"},
        )
        assert hist_resp.status_code == 200

        # Seed approved 4-eyes JIT grant for elena in ot-scada (P0-4 AssetAccessACL)
        wf_store = client.app.state.airlock.workflow_store
        jit_req = wf_store.submit_request(
            JITRequestIn(
                requester="elena",
                asset_id="ast:sub-hmi",
                zone="ot-scada",
                workflow_id="wf-ot-4eyes",
                ticket_ref="CHG-OT-99",
                reason="Authorized setpoint verification",
            )
        )
        wf_store.decide_request(
            jit_req.id, JITDecisionIn(approver="sec-lead", decision="approve")
        )
        wf_store.decide_request(
            jit_req.id, JITDecisionIn(approver="ot-lead", decision="approve")
        )

        upstream_resp = MagicMock()
        upstream_resp.status_code = 200
        upstream_resp.content = b'{"ok":true}'
        upstream_resp.headers = {"content-type": "application/json"}
        fake_http = AsyncMock()
        fake_http.__aenter__ = AsyncMock(return_value=fake_http)
        fake_http.__aexit__ = AsyncMock(return_value=False)
        fake_http.request = AsyncMock(return_value=upstream_resp)

        with patch("onepam.gateways.https_ot_proxy.httpx.AsyncClient", return_value=fake_http):
            ot_resp = client.post(
                "/api/v1/proxy/ot/ast:sub-hmi/api/setpoint",
                headers=headers,
                json={"kv": 13.8},
            )
        assert ot_resp.status_code == 200

        events_resp = client.get("/api/v1/audits/events", headers=audit_headers)
        assert events_resp.status_code == 200
        events = events_resp.json()
        hist_events = [e for e in events if e["action"] == "HISTORIAN_READONLY_QUERY"]
        https_events = [e for e in events if e["action"] == "HTTPS_OT_PROXY_MUTATION"]
        assert hist_events and hist_events[0]["actor"] == "elena"
        assert https_events and https_events[0]["actor"] == "elena"


def test_guac_parser_handles_split_frames_and_policy_enforcer() -> None:
    """Verify GuacInstructionParser handles split TCP chunks and GuacPolicyEnforcer blocks ACLs."""
    parser = GuacInstructionParser()
    part1 = parser.feed("6.select,3.rd")
    assert part1 == []
    part2 = parser.feed("p;9.clip")
    assert len(part2) == 1
    assert part2[0].opcode == "select"
    part3 = parser.feed("board,2.10,10.text/plain;")
    assert len(part3) == 1
    assert part3[0].opcode == "clipboard"

    enforcer = GuacPolicyEnforcer(
        allow_copy=False,
        allow_paste=False,
        allow_upload=False,
        allow_download=False,
    )
    filtered_cli, blocked_cli = enforcer.filter_client_chunk(
        "6.select,3.rdp;9.clipboard,2.10,10.text/plain;4.file,1.1,8.drop.exe;"
    )
    assert filtered_cli == "6.select,3.rdp;"
    assert blocked_cli == ["clipboard_paste", "file_upload"]

    filtered_srv, blocked_srv = enforcer.filter_server_chunk(
        "5.ready,10.client-123;9.clipboard,2.11,10.text/plain;"
    )
    assert filtered_srv == "5.ready,10.client-123;"
    assert blocked_srv == ["clipboard_copy"]


async def test_rdp_websocket_enforces_clipboard_and_persists_guac_recording() -> None:
    """Verify /ws/rdp drops disallowed clipboard/file frames, audits blocks, and saves .guac."""

    class _FakeReader:
        def __init__(self) -> None:
            self._chunks = [b"5.ready,10.client-123;4.sync,4.1000;", b""]

        async def read(self, _n: int) -> bytes:
            if self._chunks:
                val = self._chunks.pop(0)
                if not val:
                    await asyncio.sleep(0.03)
                return val
            await asyncio.sleep(0.03)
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

    settings = AirlockSettings(
        allowed_hosts=["testserver", "localhost"],
        master_key=generate_master_key(),
    )
    app = create_app(settings=settings)
    await app.state.airlock.policy_store.upsert_clipboard_acl(
        ClipboardACL(
            id="clip-ot-deny",
            name="Deny OT Clipboard",
            zone="ot-scada",
            allow_copy=False,
            allow_paste=False,
        )
    )
    await app.state.airlock.policy_store.upsert_file_acl(
        FileTransferACL(
            id="ft-ot-deny",
            name="Deny OT File Transfer",
            zone="ot-scada",
            allow_upload=False,
            allow_download=False,
        )
    )

    fake_writer = _FakeWriter()
    with patch(
        "onepam.routes.rdp_ws._connect_guacd",
        AsyncMock(return_value=(_FakeReader(), fake_writer)),
    ):
        with TestClient(app) as client:
            with client.websocket_connect("/ws/rdp/rdp-rec-1?zone=ot-scada") as ws:
                status_frame = ws.receive_json()
                assert status_frame["clipboard_acl"]["allow_paste"] is False
                # Send allowed select + blocked clipboard + blocked file
                ws.send_text(
                    "6.select,3.rdp;9.clipboard,2.10,10.text/plain;4.file,1.1,8.evil.exe;"
                )
                relayed = ws.receive_text()
                assert "5.ready,10.client-123;" in relayed

            # Disallowed clipboard & file instructions NEVER reach guacd
            wire_sent = b"".join(fake_writer.written)
            assert b"6.select,3.rdp;" in wire_sent
            assert b"clipboard" not in wire_sent
            assert b"evil.exe" not in wire_sent

            # .guac recording persisted with SHA-256 hash & audit events recorded
            files = client.get("/api/v1/storage/files").json()
            assert any(f["object_key"] == "recordings/rdp-rec-1.guac" for f in files)
            events = client.get("/api/v1/audits/events").json()
            assert any(e["action"] == "RDP_POLICY_BLOCKED" for e in events)
            assert any(e["action"] == "rdp_session_closed" for e in events)


def test_production_compose_overlay_enforces_fail_closed_defaults() -> None:
    """Verify docker-compose.prod.yml enforces production_mode, auth, HSTS & port 2222."""
    prod_path = Path(__file__).resolve().parents[2] / "docker" / "docker-compose.prod.yml"
    assert prod_path.is_file()
    txt = prod_path.read_text(encoding="utf-8")
    for required in (
        'AIRLOCK_PRODUCTION_MODE: "true"',
        'AIRLOCK_AUTH_ENFORCED: "true"',
        'AIRLOCK_HSTS_ENABLED: "true"',
        'AIRLOCK_SANDBOX_FALLBACK_ENABLED: "false"',
        'AIRLOCK_NATIVE_SSH_GATEWAY_ENABLED: "true"',
        ":2222",
    ):
        assert required in txt


def test_compose_pins_image_tags_and_hardens_prod_containers() -> None:
    """Verify Compose pins non-latest storage/vault tags and applies prod cap_drop/no-new-privs."""
    docker_dir = Path(__file__).resolve().parents[2] / "docker"
    base_txt = (docker_dir / "docker-compose.yml").read_text(encoding="utf-8")
    prod_txt = (docker_dir / "docker-compose.prod.yml").read_text(encoding="utf-8")

    assert ":latest" not in base_txt
    assert "chrislusf/seaweedfs:4.56" in base_txt
    assert "openbao/openbao:2.7.3" in base_txt

    assert prod_txt.count("no-new-privileges:true") >= 10
    assert prod_txt.count("- ALL") >= 8
    for service in (
        "db:",
        "redis:",
        "api:",
        "web:",
        "ssh-gateway:",
        "rotator:",
        "embedder:",
        "guacd:",
        "storage:",
        "vault:",
        "caddy:",
    ):
        assert service in prod_txt
