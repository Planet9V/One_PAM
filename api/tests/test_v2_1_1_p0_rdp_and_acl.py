"""TDD tests for v2.1.1 P0-2 (Guacamole RDP handshake) and P0-4 (Policy/JIT/MFA & Reaper)."""

from __future__ import annotations

import asyncio
import socket
import time
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from onepam.assets.store import AssetOut, AssetStore
from onepam.auth.rbac import Principal
from onepam.auth.tokens import issue_token
from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.factory import create_app
from onepam.gateways.historian_sql_proxy import (
    HistorianQueryProxy,
    HistorianSQLBlockedError,
    HistorianSQLGuard,
)
from onepam.gateways.https_ot_proxy import HTTPSProxyBlockedError, validate_ot_proxy_url
from onepam.policies.enforcer import (
    SessionAuthorizationError,
    authorize_session_access,
    check_file_transfer_allowed,
)
from onepam.policies.models import AssetAccessACL, AssetPermissionRule
from onepam.routes.rdp_ws import encode_guac_instruction, perform_guacd_handshake
from onepam.sentinel.session_guard import SessionGuardStateMachine
from onepam.workflows.models import JITDecisionIn, JITRequestIn
from onepam.workflows.store import WorkflowStore


def _make_enforced_app(*, production_mode: bool = False):
    admin_pw = "SuperStrongAdmin!2026" if production_mode else "AirlockAdmin!2026"
    boot_tok = (
        "prod-bootstrap-token-9999" if production_mode else "airlock-bootstrap-token-dev"
    )
    settings = AirlockSettings(
        allowed_hosts=["testserver", "localhost", "127.0.0.1"],
        master_key=generate_master_key(),
        auth_enforced=True,
        production_mode=production_mode,
        sandbox_fallback_enabled=False if production_mode else True,
        bootstrap_admin_password=admin_pw,
        bootstrap_token=boot_tok,
    )
    mock_store = AsyncMock()
    mock_store.list_sessions.return_value = []
    return create_app(settings=settings, search_store=mock_store), settings


def _approve_jit(
    store: WorkflowStore,
    *,
    requester: str,
    asset_id: str,
    zone: str,
    workflow_id: str = "wf-ot-4eyes",
    now_ts: int | None = None,
) -> str:
    ts = now_ts if now_ts is not None else int(time.time())
    req = store.submit_request(
        JITRequestIn(
            requester=requester,
            asset_id=asset_id,
            zone=zone,
            workflow_id=workflow_id,
            ticket_ref="CHG-211",
            reason="Authorized maintenance",
        )
    )
    store.decide_request(req.id, JITDecisionIn(approver="lead-1", decision="approve"), now_ts=ts)
    if req.approvals_required >= 2:
        store.decide_request(
            req.id, JITDecisionIn(approver="lead-2", decision="approve"), now_ts=ts
        )
    return req.id


def test_check_file_transfer_allowed_respects_zone_acls() -> None:
    """File transfer helper enforces FileTransferACL direction rules by zone and role."""
    app, _ = _make_enforced_app()
    ps = app.state.airlock.policy_store
    assert (
        check_file_transfer_allowed(ps, zone="ot-scada", role="Operator", direction="upload")
        is False
    )
    assert (
        check_file_transfer_allowed(ps, zone="ot-scada", role="Operator", direction="download")
        is True
    )
    assert (
        check_file_transfer_allowed(ps, zone="eu-prod", role="Operator", direction="upload")
        is True
    )
    assert (
        check_file_transfer_allowed(ps, zone="eu-prod", role="Operator", direction="download")
        is True
    )


@pytest.mark.asyncio
async def test_authorize_session_access_enforces_mfa_jit_and_asset_permissions() -> None:
    """authorize_session_access enforces step-up MFA, active JIT grant, and AssetPermission."""
    app, _ = _make_enforced_app()
    state = app.state.airlock

    no_mfa = Principal(
        username="elena",
        role="Operator",
        zones=["*"],
        mfa_verified=False,
        authenticated=True,
    )
    with pytest.raises(SessionAuthorizationError) as exc_mfa:
        await authorize_session_access(
            state,
            no_mfa,
            zone="ot-scada",
            asset_id="ast:scada-hmi",
            action="connect",
            protocol="rdp",
        )
    assert exc_mfa.value.status_code == 403
    assert exc_mfa.value.ws_code == 4403
    assert "MFA" in exc_mfa.value.reason

    mfa_no_jit = Principal(
        username="elena",
        role="Operator",
        zones=["*"],
        mfa_verified=True,
        authenticated=True,
    )
    with pytest.raises(SessionAuthorizationError) as exc_jit:
        await authorize_session_access(
            state,
            mfa_no_jit,
            zone="ot-scada",
            asset_id="ast:scada-hmi",
            action="connect",
            protocol="rdp",
        )
    assert exc_jit.value.status_code == 403
    assert exc_jit.value.ws_code == 4403

    # Standing AssetPermissionRule denial when no rule matches custom zone/ltree and no JIT grant
    await state.policy_store.upsert_access_acl(
        AssetAccessACL(
            id="access-dmz-open",
            name="DMZ MFA Only",
            zone="dmz",
            require_ticket=False,
            require_step_up_mfa=True,
            require_dual_approval=False,
        )
    )
    with pytest.raises(SessionAuthorizationError) as exc_perm:
        await authorize_session_access(
            state,
            mfa_no_jit,
            zone="dmz",
            asset_id="ast:dmz-jump",
            action="connect",
            protocol="ssh",
        )
    assert exc_perm.value.status_code == 403

    # Approve JIT grant -> ot-scada access succeeds
    _approve_jit(
        state.workflow_store,
        requester="elena",
        asset_id="ast:scada-hmi",
        zone="ot-scada",
    )
    verdict = await authorize_session_access(
        state,
        mfa_no_jit,
        zone="ot-scada",
        asset_id="ast:scada-hmi",
        action="connect",
        protocol="rdp",
    )
    assert verdict["allowed"] is True
    assert verdict["jit_approved"] is True

    # Standing AssetPermissionRule allows DMZ once granted
    await state.policy_store.upsert_asset_permission(
        AssetPermissionRule(
            id="perm-ops-dmz",
            subject="Operator",
            ltree_prefix="eigenia.dmz",
            asset_id="*",
            actions=["connect"],
        )
    )
    dmz_ok = await authorize_session_access(
        state,
        mfa_no_jit,
        zone="dmz",
        asset_id="ast:dmz-jump",
        action="connect",
        protocol="ssh",
    )
    assert dmz_ok["allowed"] is True


@pytest.mark.asyncio
async def test_workflow_store_has_active_approved_grant_and_live_reaper_closers() -> None:
    """WorkflowStore checks active non-expired grants and reaps guards + closers."""
    store = WorkflowStore()
    now = int(time.time())
    assert (
        store.has_active_approved_grant(
            requester="marco", zone="eu-prod", asset_id="ast:pg-core", now_ts=now
        )
        is False
    )

    req = store.submit_request(
        JITRequestIn(
            requester="marco",
            asset_id="ast:pg-core",
            zone="eu-prod",
            workflow_id="wf-prod-jit-2h",
            ticket_ref="INC-211",
            reason="DB index fix",
        )
    )
    assert (
        store.has_active_approved_grant(
            requester="marco", zone="eu-prod", asset_id="ast:pg-core", now_ts=now
        )
        is False
    )
    approved = store.decide_request(
        req.id, JITDecisionIn(approver="lead", decision="approve"), now_ts=now
    )
    assert approved.expires_at is not None
    assert (
        store.has_active_approved_grant(
            requester="marco", zone="eu-prod", asset_id="ast:pg-core", now_ts=now
        )
        is True
    )
    assert (
        await store.has_active_approved_grant_async(
            requester="marco", zone="eu-prod", asset_id="ast:pg-core", now_ts=now
        )
        is True
    )

    guard_it = SessionGuardStateMachine(session_id="ws-it-1", zone="eu-prod", operator="marco")
    guards = {"ws-it-1": guard_it}
    closer_mock = AsyncMock()
    closers = {"ws-it-1": closer_mock}

    result = await store.reap_expired_grants(
        active_session_guards=guards,
        active_session_closers=closers,
        now_ts=approved.expires_at + 5,
    )
    assert req.id in result["expired_request_ids"]
    assert guard_it.phase == "EMERGENCY_STOP"
    closer_mock.assert_awaited_once()
    assert "ws-it-1" in result["killed_session_ids"]


@pytest.mark.asyncio
async def test_perform_guacd_handshake_select_args_connect_ready() -> None:
    """perform_guacd_handshake executes select -> args -> size/media/connect -> ready."""

    class _FakeGuacdReader:
        def __init__(self) -> None:
            self._replies = [
                encode_guac_instruction(
                    "args",
                    "VERSION_1_5_0",
                    "hostname",
                    "port",
                    "username",
                    "password",
                    "security",
                    "ignore-cert",
                ).encode("utf-8"),
                (
                    encode_guac_instruction("ready", "$guac-conn-42")
                    + encode_guac_instruction("size", "0", "1280", "720")
                ).encode("utf-8"),
            ]

        async def read(self, _n: int) -> bytes:
            if self._replies:
                return self._replies.pop(0)
            return b""

    class _FakeGuacdWriter:
        def __init__(self) -> None:
            self.written: list[bytes] = []

        def write(self, data: bytes) -> None:
            self.written.append(data)

        async def drain(self) -> None:
            return None

    reader = _FakeGuacdReader()
    writer = _FakeGuacdWriter()
    leftover: list[str] = []

    conn_id = await perform_guacd_handshake(
        reader,
        writer,
        protocol="rdp",
        hostname="172.30.2.50",
        port=3389,
        username="scada-breakglass",
        password="OT!Secret#2026",
        width=1280,
        height=720,
        dpi=96,
        leftover_chunks=leftover,
    )
    assert conn_id == "$guac-conn-42"
    wire = b"".join(writer.written).decode("utf-8")
    assert "6.select,3.rdp;" in wire
    assert "4.size,4.1280,3.720,2.96;" in wire
    expected_connect = (
        "7.connect,13.VERSION_1_5_0,11.172.30.2.50,4.3389,"
        "16.scada-breakglass,14.OT!Secret#2026,3.any,4.true;"
    )
    assert expected_connect in wire
    assert any("4.size,1.0,4.1280,3.720;" in item for item in leftover)


def test_rdp_websocket_guac_mode_auth_gate_handshake_and_ping_echo() -> None:
    """/ws/rdp?mode=guac enforces JIT/MFA, runs guacd handshake, and relays pure Guac frames."""

    class _FakeGuacdReader:
        def __init__(self) -> None:
            self._chunks = [
                encode_guac_instruction(
                    "args", "VERSION_1_5_0", "hostname", "port", "username", "password"
                ).encode("utf-8"),
                encode_guac_instruction("ready", "$guac-99").encode("utf-8"),
                encode_guac_instruction("sync", "1000").encode("utf-8"),
            ]

        async def read(self, _n: int) -> bytes:
            if self._chunks:
                return self._chunks.pop(0)
            await asyncio.sleep(0.02)
            return b""

    class _FakeGuacdWriter:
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

    app, settings = _make_enforced_app()
    elena_tok = issue_token(
        subject="elena",
        role="Operator",
        master_key_b64=settings.master_key,
        mfa_verified=True,
    )

    with TestClient(app) as client:
        # Unapproved operator in ot-scada must be rejected before accept
        with pytest.raises(WebSocketDisconnect):
            with client.websocket_connect(
                "/ws/rdp/rdp-denied?mode=guac&zone=ot-scada&asset_id=ast:scada-hmi"
                f"&access_token={elena_tok}"
            ):
                pass

        # Approve JIT grant for elena
        _approve_jit(
            app.state.airlock.workflow_store,
            requester="elena",
            asset_id="ast:scada-hmi",
            zone="ot-scada",
        )

        fake_writer = _FakeGuacdWriter()
        with patch(
            "onepam.routes.rdp_ws._connect_guacd",
            AsyncMock(return_value=(_FakeGuacdReader(), fake_writer)),
        ):
            with client.websocket_connect(
                "/ws/rdp/rdp-live-1?mode=guac&zone=ot-scada&asset_id=ast:scada-hmi"
                f"&protocol=rdp&access_token={elena_tok}",
                subprotocols=["guacamole"],
            ) as ws:
                # First frame in mode=guac is pure Guacamole internal UUID instruction (no JSON!)
                first_msg = ws.receive_text()
                assert first_msg == "0.,8.$guac-99;"
                second_msg = ws.receive_text()
                assert "4.sync,4.1000;" in second_msg

                # Browser ping internal opcode is echoed back without hitting guacd
                ws.send_text("0.,4.ping,4.9999;")
                pong = ws.receive_text()
                assert pong == "0.,4.ping,4.9999;"

                # Browser mouse instruction goes to guacd; disallowed clipboard paste is blocked
                ws.send_text("5.mouse,2.10,2.20,1.1;9.clipboard,2.10,10.text/plain;")

        wire_sent = b"".join(fake_writer.written).decode("utf-8")
        assert "172.30.2.50" in wire_sent
        assert "scada-breakglass" in wire_sent
        assert "OT!BreakGlass#991" in wire_sent
        assert "5.mouse,2.10,2.20,1.1;" in wire_sent
        assert "4.ping" not in wire_sent
        assert "clipboard" not in wire_sent


def test_terminal_ws_and_gateway_routes_enforce_jit_mfa_and_rbac() -> None:
    """/ws/terminal, /ws/serial, /proxy/historian, and mutating /proxy/ot enforce P0-4 ACLs."""
    app, settings = _make_enforced_app()
    ro_tok = issue_token(subject="viewer", role="ReadOnly", master_key_b64=settings.master_key)
    elena_no_mfa = issue_token(
        subject="elena",
        role="Operator",
        master_key_b64=settings.master_key,
        mfa_verified=False,
    )
    elena_tok = issue_token(
        subject="elena",
        role="Operator",
        master_key_b64=settings.master_key,
        mfa_verified=True,
    )

    with TestClient(app) as client:
        app.state.airlock.asset_store._assets["ast:sub-hmi"] = AssetOut(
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

        # ReadOnly cannot query historian, mutate OT web proxy, or open serial WS
        assert (
            client.post(
                "/api/v1/proxy/historian/ast:pg-core/query",
                headers={"Authorization": f"Bearer {ro_tok}"},
                json={"sql": "SELECT tag_name FROM tags"},
            ).status_code
            == 403
        )
        assert (
            client.post(
                "/api/v1/proxy/ot/ast:sub-hmi/api/setpoint",
                headers={"Authorization": f"Bearer {ro_tok}"},
                json={"kv": 13.8},
            ).status_code
            == 403
        )
        with pytest.raises(WebSocketDisconnect):
            with client.websocket_connect(
                f"/ws/serial/ser-ro?zone=ot-substation&access_token={ro_tok}"
            ):
                pass

        # Operator without MFA or without JIT grant rejected on ot-scada WS & mutating OT proxy
        with pytest.raises(WebSocketDisconnect):
            with client.websocket_connect(
                "/ws/terminal/term-no-mfa?zone=ot-scada&asset_id=ast:scada-hmi"
                f"&access_token={elena_no_mfa}"
            ):
                pass
        with pytest.raises(WebSocketDisconnect):
            with client.websocket_connect(
                "/ws/terminal/term-no-jit?zone=ot-scada&asset_id=ast:scada-hmi"
                f"&access_token={elena_tok}"
            ):
                pass
        assert (
            client.post(
                "/api/v1/proxy/ot/ast:sub-hmi/api/setpoint",
                headers={"Authorization": f"Bearer {elena_tok}"},
                json={"kv": 13.8},
            ).status_code
            == 403
        )

        # Approve JIT grant for elena -> terminal WS opens and registers active_session_closers
        _approve_jit(
            app.state.airlock.workflow_store,
            requester="elena",
            asset_id="ast:scada-hmi",
            zone="ot-scada",
        )
        with client.websocket_connect(
            "/ws/terminal/term-jit-ok?zone=ot-scada&asset_id=ast:scada-hmi"
            f"&access_token={elena_tok}"
        ) as ws:
            banner = ws.receive_json()
            assert banner["type"] == "output"
            closers = getattr(app.state.airlock, "active_session_closers", {})
            assert "term-jit-ok" in closers
            ws.send_json({"type": "safe_exit", "command": "safe_exit"})
            closed = ws.receive_json()
            assert closed["guard_phase"] == "CLEAN_DISCONNECT"
        assert "term-jit-ok" not in getattr(app.state.airlock, "active_session_closers", {})


def test_security_regressions_vuln06_vuln07_vuln08_vuln13_vuln14() -> None:
    """Verify VULN-06, VULN-07, VULN-08, VULN-13, and VULN-14 non-breaking security fixes."""
    # VULN-08: Self-approval of JIT request is rejected
    wf = WorkflowStore()
    req = wf.submit_request(
        JITRequestIn(
            requester="alice",
            asset_id="ast:pg-core",
            zone="eu-prod",
            workflow_id="wf-prod-jit-2h",
            reason="Self approval check",
        )
    )
    with pytest.raises(ValueError, match="Requester cannot approve"):
        wf.decide_request(req.id, JITDecisionIn(approver="alice", decision="approve"))

    # VULN-13: IPv4-mapped IPv6 SSRF & DNS resolution to loopback
    with pytest.raises(HTTPSProxyBlockedError):
        validate_ot_proxy_url("http://[::ffff:127.0.0.1]:8080")
    with pytest.raises(HTTPSProxyBlockedError):
        validate_ot_proxy_url("http://[::ffff:169.254.169.254]/latest/meta-data/")
    with patch(
        "onepam.gateways.https_ot_proxy.socket.getaddrinfo",
        return_value=[(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("127.0.0.1", 0))],
    ):
        with pytest.raises(HTTPSProxyBlockedError):
            validate_ot_proxy_url("http://127.0.0.1.nip.io/admin")

    # VULN-14: Dollar-quoted SQL injection & dangerous functions blocked
    for bad_sql in (
        "SELECT $$x'$$; DELETE FROM tags -- '",
        "SELECT $tag$abc$tag$; DROP TABLE tags",
        "SELECT pg_sleep(10)",
        "SELECT dblink('host=evil', 'SELECT 1')",
        "SELECT 'unterminated",
    ):
        with pytest.raises(HistorianSQLBlockedError):
            HistorianSQLGuard.validate_readonly(bad_sql)

    app, settings = _make_enforced_app()
    elena_tok = issue_token(
        subject="elena",
        role="Operator",
        master_key_b64=settings.master_key,
        mfa_verified=True,
    )

    with TestClient(app) as client:
        # VULN-06: Arbitrary serial TCP SSRF (169.254.169.254) rejected
        with pytest.raises(WebSocketDisconnect):
            with client.websocket_connect(
                "/ws/serial/ser-ssrf?zone=eu-prod&host=169.254.169.254&port=80"
                f"&access_token={elena_tok}"
            ):
                pass

        # VULN-07: Untrusted CSWSH Origin rejected on WS endpoints; allowed origin passes
        with pytest.raises(WebSocketDisconnect):
            with client.websocket_connect(
                f"/ws/terminal/term-cswsh?zone=eu-prod&access_token={elena_tok}",
                headers={"Origin": "https://evil.attacker.tld"},
            ):
                pass
        with client.websocket_connect(
            f"/ws/terminal/term-origin-ok?zone=eu-prod&access_token={elena_tok}",
            headers={"Origin": "http://localhost:4600"},
        ) as ws:
            banner = ws.receive_json()
            assert banner["type"] == "output"

        # VULN-13b & VULN-13a: OT proxy strips caller Authorization header & sandboxes HTML
        app.state.airlock.asset_store._assets["ast:hmi-html"] = AssetOut(
            id="ast:hmi-html",
            node_id="node-ot-scada",
            name="HMI HTML Console",
            address="172.30.14.40:443",
            zone="ot-scada",
            gateway="airlock-https-proxy",
            protocols=["HTTPS OT Proxy"],
            platform="Linux/HMI",
            criticality=90,
            http_url="https://172.30.14.40:8443",
        )
        upstream_resp = MagicMock()
        upstream_resp.status_code = 200
        upstream_resp.content = b"<html><body><script>alert(1)</script></body></html>"
        upstream_resp.headers = {"content-type": "text/html; charset=utf-8"}
        fake_http = AsyncMock()
        fake_http.__aenter__ = AsyncMock(return_value=fake_http)
        fake_http.__aexit__ = AsyncMock(return_value=False)
        fake_http.request = AsyncMock(return_value=upstream_resp)

        with patch("onepam.gateways.https_ot_proxy.httpx.AsyncClient", return_value=fake_http):
            res = client.get(
                "/api/v1/proxy/ot/ast:hmi-html/index.html",
                headers={"Authorization": f"Bearer {elena_tok}"},
            )
            assert res.status_code == 200
            csp = res.headers.get("content-security-policy", "")
            assert "sandbox" in csp
            assert "allow-same-origin" not in csp
            sent_headers = fake_http.request.call_args.kwargs["headers"]
            assert not any(k.lower() == "authorization" for k in sent_headers)

            # Encoded traversal blocked
            trav = client.get(
                "/api/v1/proxy/ot/ast:hmi-html/%2e%2e/secret",
                headers={"Authorization": f"Bearer {elena_tok}"},
            )
            assert trav.status_code == 400

    # VULN-14b: PI Web API SSRF check
    assets = AssetStore()
    assets._assets["ast:pi-ssrf"] = AssetOut(
        id="ast:pi-ssrf",
        node_id="node-ot-scada",
        name="Evil PI",
        address="169.254.169.254:80",
        zone="ot-scada",
        gateway="airlock-historian-proxy",
        protocols=["HTTPS"],
        platform="AVEVA PI",
        criticality=80,
        http_url="http://169.254.169.254/latest/meta-data/",
        historian_engine="pi_web_api",
    )
    hist_proxy = HistorianQueryProxy(asset_store=assets, sandbox_fallback_enabled=False)
    with pytest.raises(HistorianSQLBlockedError) as exc_pi:
        asyncio.run(hist_proxy.execute(asset_id="ast:pi-ssrf", sql="SELECT 1"))
    assert exc_pi.value.status_code == 403
