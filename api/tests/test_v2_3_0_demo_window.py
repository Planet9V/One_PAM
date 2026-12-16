"""Tests for Demo-Sandbox-only single-click asset access window issuance."""

from __future__ import annotations

from unittest.mock import AsyncMock

from fastapi.testclient import TestClient

from onepam.auth.tokens import issue_token, verify_token
from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.factory import create_app


def _make_app(*, production_mode: bool = False, seed_demo_users: bool = True):
    settings = AirlockSettings(
        allowed_hosts=["testserver", "localhost", "127.0.0.1"],
        master_key=generate_master_key(),
        auth_enforced=True,
        production_mode=production_mode,
        seed_demo_users=seed_demo_users,
        sandbox_fallback_enabled=not production_mode,
        bootstrap_admin_password="SuperStrongAdmin!2026"
        if production_mode
        else "AirlockAdmin!2026",
        bootstrap_token="prod-bootstrap-token-9999"
        if production_mode
        else "airlock-bootstrap-token-dev",
    )
    mock_store = AsyncMock()
    mock_store.list_sessions.return_value = []
    return create_app(settings=settings, search_store=mock_store), settings


def test_demo_window_grants_jit_and_mfa_cookie_in_demo_mode() -> None:
    """Demo sandbox mode mints an approved JIT grant and MFA-verified airlock_session cookie."""
    app, settings = _make_app(production_mode=False, seed_demo_users=True)
    client = TestClient(app)
    token = issue_token(
        subject="elena",
        role="Operator",
        zones=["ot-scada"],
        master_key_b64=settings.master_key,
        token_type="access",
        mfa_verified=False,
    )

    resp = client.post(
        "/api/v1/assets/ast:scada-hmi/demo-window",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["granted"] is True
    assert body["asset_id"] == "ast:scada-hmi"
    assert body["zone"] == "ot-scada"
    assert body["ttl_seconds"] == 1800

    cookie_val = resp.cookies.get("airlock_session")
    assert cookie_val
    verified = verify_token(cookie_val, master_key_b64=settings.master_key)
    assert verified.sub == "elena"
    assert verified.mfa_verified is True

    state = app.state.airlock
    assert state.workflow_store.has_active_approved_grant(
        requester="elena",
        zone="ot-scada",
        asset_id="ast:scada-hmi",
    )


def test_demo_window_blocked_in_production_mode() -> None:
    """Production mode refuses demo session window issuance fail-closed (403)."""
    app, settings = _make_app(production_mode=True, seed_demo_users=False)
    client = TestClient(app)
    token = issue_token(
        subject="admin",
        role="SystemAdmin",
        zones=["*"],
        master_key_b64=settings.master_key,
        token_type="access",
        mfa_verified=True,
    )

    resp = client.post(
        "/api/v1/assets/ast:scada-hmi/demo-window",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 403


def test_demo_window_returns_404_for_unknown_asset() -> None:
    """Unknown asset IDs return HTTP 404 without minting any grant."""
    app, settings = _make_app(production_mode=False, seed_demo_users=True)
    client = TestClient(app)
    token = issue_token(
        subject="admin",
        role="SystemAdmin",
        zones=["*"],
        master_key_b64=settings.master_key,
        token_type="access",
        mfa_verified=False,
    )

    resp = client.post(
        "/api/v1/assets/ast-does-not-exist/demo-window",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 404
