"""RBAC enforcement tests across all HTTP control-plane routes and Terminal WebSockets."""

from __future__ import annotations

from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from onepam.auth.rbac import WebSocketAuthError, authenticate_websocket
from onepam.auth.tokens import issue_token
from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.factory import create_app


def _make_enforced_app():
    settings = AirlockSettings(
        master_key=generate_master_key(),
        allowed_hosts=["testserver", "localhost", "127.0.0.1"],
        auth_enforced=True,
    )
    mock_store = AsyncMock()
    mock_store.list_sessions.return_value = []
    mock_store.status.return_value = {
        "model": "qwen3-embedding:0.6b",
        "dimensions": 1024,
        "base_url": "http://localhost:11434/v1",
        "sessions_indexed": 0,
        "events_indexed": 0,
        "catalog_docs_indexed": 0,
        "qwen3_vectors": 0,
        "fallback_vectors": 0,
    }
    return create_app(settings=settings, search_store=mock_store), settings


def _token(
    settings: AirlockSettings,
    *,
    sub: str,
    role: str,
    zones: list[str] | None = None,
) -> str:
    return issue_token(
        subject=sub,
        role=role,
        zones=zones or ["*"],
        master_key_b64=settings.master_key,
    )


def test_public_endpoints_remain_accessible_under_auth_enforced() -> None:
    """Health, meta, OAuth discovery, and SAML metadata remain public when auth is enforced."""
    app, _ = _make_enforced_app()
    with TestClient(app) as client:
        assert client.get("/api/v1/meta").status_code == 200
        assert client.get("/.well-known/oauth-authorization-server").status_code == 200
        assert client.get("/api/v1/auth/saml/metadata").status_code == 200
        assert client.get("/metrics").status_code == 200


def test_anonymous_requests_rejected_401_across_protected_routes() -> None:
    """Anonymous callers receive 401 on control-plane routes when AIRLOCK_AUTH_ENFORCED=true."""
    app, _ = _make_enforced_app()
    with TestClient(app) as client:
        protected_gets = [
            "/api/v1/vault/accounts",
            "/api/v1/audits/events",
            "/api/v1/audits/export",
            "/api/v1/board/blueprint",
            "/api/v1/blueprint/export",
            "/api/v1/assets",
            "/api/v1/workflows",
            "/api/v1/jit/requests",
            "/api/v1/graph/topology",
            "/api/v1/sentinel/status",
            "/api/v1/sessions",
            "/api/v1/mcp/clients",
            "/api/v1/auth/providers",
        ]
        for path in protected_gets:
            resp = client.get(path)
            assert resp.status_code == 401, f"Expected 401 on GET {path}, got {resp.status_code}"

        protected_posts = [
            ("/api/v1/vault/rotations/drain", {}),
            ("/api/v1/board/reset", {}),
            ("/api/v1/search/query", {"query": "sudo"}),
            ("/api/v1/sentinel/evaluate", {"command": "ls", "zone": "eu-prod"}),
        ]
        for path, body in protected_posts:
            resp = client.post(path, json=body)
            assert resp.status_code == 401, f"Expected 401 on POST {path}, got {resp.status_code}"


def test_role_permission_matrix_least_privilege() -> None:
    """ReadOnly, SecurityAuditor, Approver, and SystemAdmin obey least-privilege RBAC."""
    app, settings = _make_enforced_app()
    with TestClient(app) as client:
        ro_headers = {"Authorization": f"Bearer {_token(settings, sub='viewer', role='ReadOnly')}"}
        assert client.get("/api/v1/board/blueprint", headers=ro_headers).status_code == 200
        assert client.get("/api/v1/assets", headers=ro_headers).status_code == 200
        assert client.get("/api/v1/audits/export", headers=ro_headers).status_code == 403
        assert client.post("/api/v1/board/reset", headers=ro_headers).status_code == 403
        assert (
            client.post(
                "/api/v1/vault/accounts",
                headers=ro_headers,
                json={"asset_id": "ast:pg-core", "username": "root", "secret": "S3cret!"},
            ).status_code
            == 403
        )

        auditor_headers = {
            "Authorization": f"Bearer {_token(settings, sub='auditor', role='SecurityAuditor')}"
        }
        assert client.get("/api/v1/audits/export", headers=auditor_headers).status_code == 200
        assert client.get("/api/v1/blueprint/export", headers=auditor_headers).status_code == 200
        assert (
            client.post("/api/v1/vault/rotations/drain", headers=auditor_headers).status_code
            == 403
        )

        op_headers = {"Authorization": f"Bearer {_token(settings, sub='marco', role='Operator')}"}
        workflows = client.get("/api/v1/workflows", headers=op_headers).json()
        wf_id = next((w["id"] for w in workflows if w.get("zone") == "eu-prod"), workflows[0]["id"])
        jit_resp = client.post(
            "/api/v1/jit/requests",
            headers=op_headers,
            json={
                "workflow_id": wf_id,
                "requester": "marco",
                "asset_id": "ast:pg-core",
                "zone": "eu-prod",
                "reason": "Inspect query plans",
            },
        )
        assert jit_resp.status_code == 200
        req_id = jit_resp.json()["id"]
        assert (
            client.post(
                f"/api/v1/jit/requests/{req_id}/decide",
                headers=op_headers,
                json={"approver": "marco", "decision": "approve"},
            ).status_code
            == 403
        )

        approver_headers = {
            "Authorization": f"Bearer {_token(settings, sub='lead', role='Approver')}"
        }
        assert (
            client.post(
                f"/api/v1/jit/requests/{req_id}/decide",
                headers=approver_headers,
                json={"approver": "lead", "decision": "approve"},
            ).status_code
            == 200
        )
        assert client.get("/api/v1/auth/providers", headers=approver_headers).status_code == 403

        admin_headers = {
            "Authorization": f"Bearer {_token(settings, sub='admin', role='SystemAdmin')}"
        }
        assert client.get("/api/v1/auth/providers", headers=admin_headers).status_code == 200
        assert (
            client.post("/api/v1/vault/rotations/drain", headers=admin_headers).status_code
            == 200
        )


def test_websocket_terminal_enforces_auth_zone_and_identity_binding() -> None:
    """Terminal WebSocket rejects unauthorized users/zones and binds operator identity."""
    app, settings = _make_enforced_app()
    with TestClient(app) as client:
        with pytest.raises(WebSocketDisconnect):
            with client.websocket_connect("/ws/terminal/sess-anon?zone=eu-prod"):
                pass

        ro_tok = _token(settings, sub="viewer", role="ReadOnly")
        with pytest.raises(WebSocketDisconnect):
            with client.websocket_connect(
                f"/ws/terminal/sess-ro?zone=eu-prod&access_token={ro_tok}"
            ):
                pass

        zone_tok = _token(settings, sub="marco", role="Operator", zones=["eu-prod"])
        with pytest.raises(WebSocketDisconnect):
            with client.websocket_connect(
                f"/ws/terminal/sess-scada?zone=ot-scada&access_token={zone_tok}"
            ):
                pass

        with client.websocket_connect(
            f"/ws/terminal/sess-ok?zone=eu-prod&operator=spoofed_root&access_token={zone_tok}"
        ) as ws:
            banner = ws.receive_json()
            assert "Operator: marco" in banner["ansi"]
            assert "spoofed_root" not in banner["ansi"]
            ws.send_text("whoami")
            out = ws.receive_json()
            assert "uid=1000(marco)" in out["ansi"]


@pytest.mark.asyncio
async def test_authenticate_websocket_returns_exact_close_codes() -> None:
    """authenticate_websocket raises 4401 for unauthenticated and 4403 for RBAC/zone denials."""
    app, settings = _make_enforced_app()
    state = app.state.airlock

    anon_ws = MagicMock()
    anon_ws.headers = {}
    anon_ws.cookies = {}
    anon_ws.query_params = {}
    with pytest.raises(WebSocketAuthError) as exc_4401:
        await authenticate_websocket(anon_ws, state, permission="sessions:connect")
    assert exc_4401.value.code == 4401

    ro_ws = MagicMock()
    ro_ws.headers = {"authorization": f"Bearer {_token(settings, sub='viewer', role='ReadOnly')}"}
    ro_ws.cookies = {}
    ro_ws.query_params = {}
    with pytest.raises(WebSocketAuthError) as exc_4403:
        await authenticate_websocket(ro_ws, state, permission="sessions:connect")
    assert exc_4403.value.code == 4403
