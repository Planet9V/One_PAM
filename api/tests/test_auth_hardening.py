"""Unit tests for login rate limiting, Secure cookies, and public_url wiring."""

from __future__ import annotations

from unittest.mock import AsyncMock

from fastapi.testclient import TestClient

from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.factory import create_app


def _make_auth_app(*, hsts_enabled: bool = False, max_attempts: int = 3):
    settings = AirlockSettings(
        master_key=generate_master_key(),
        allowed_hosts=["testserver", "localhost", "127.0.0.1"],
        auth_enforced=True,
        hsts_enabled=hsts_enabled,
        public_url="https://pam.eigenia.eu",
        login_max_attempts=max_attempts,
        login_window_seconds=300,
    )
    mock_store = AsyncMock()
    return create_app(settings=settings, search_store=mock_store), settings


def test_cookie_secure_flag_matches_hsts_setting() -> None:
    """Session cookie emits Secure when hsts_enabled=True and omits on plain HTTP."""
    app_http, settings_http = _make_auth_app(hsts_enabled=False)
    with TestClient(app_http) as client:
        resp = client.post(
            "/api/v1/auth/login",
            json={
                "username": settings_http.bootstrap_admin_username,
                "password": settings_http.bootstrap_admin_password,
            },
        )
        assert resp.status_code == 200
        cookie_hdr = resp.headers.get("set-cookie", "").lower()
        assert "httponly" in cookie_hdr
        assert "; secure" not in cookie_hdr

    app_https, settings_https = _make_auth_app(hsts_enabled=True)
    with TestClient(app_https) as client:
        resp = client.post(
            "/api/v1/auth/login",
            json={
                "username": settings_https.bootstrap_admin_username,
                "password": settings_https.bootstrap_admin_password,
            },
        )
        assert resp.status_code == 200
        cookie_hdr = resp.headers.get("set-cookie", "").lower()
        assert "httponly" in cookie_hdr
        assert "secure" in cookie_hdr


def test_oidc_and_saml_use_configured_public_url() -> None:
    """OIDC redirect_uri and SAML ACS URL use AIRLOCK_PUBLIC_URL instead of localhost."""
    app, _ = _make_auth_app()
    with TestClient(app) as client:
        pkce = client.post("/api/v1/auth/oidc/pkce")
        assert pkce.status_code == 200
        assert "https%3A%2F%2Fpam.eigenia.eu%2Fauth%2Fcallback" in pkce.json()["authorize_url"]

        saml = client.get("/api/v1/auth/saml/metadata")
        assert saml.status_code == 200
        assert "https://pam.eigenia.eu/api/v1/auth/saml/acs" in saml.json()["metadata_xml"]


def test_login_brute_force_lockout_and_reset_on_success() -> None:
    """Excess failed logins trigger 429 + Retry-After + auth_lockout audit; valid resets."""
    app, settings = _make_auth_app(max_attempts=3)
    with TestClient(app) as client:
        for _ in range(3):
            bad = client.post(
                "/api/v1/auth/login",
                json={"username": settings.bootstrap_admin_username, "password": "wrong-password"},
            )
            assert bad.status_code == 401

        locked = client.post(
            "/api/v1/auth/login",
            json={
                "username": settings.bootstrap_admin_username,
                "password": settings.bootstrap_admin_password,
            },
        )
        assert locked.status_code == 429
        assert int(locked.headers.get("Retry-After", "0")) >= 1

        events = app.state.airlock.audit_service.list_events()
        assert any(ev.action == "auth_lockout" for ev in events)

        other_ok = client.post(
            "/api/v1/auth/login",
            json={"username": "marco", "password": "wrong-password"},
        )
        assert other_ok.status_code == 401


def test_login_rate_limiter_resets_after_valid_login() -> None:
    """Two failed attempts followed by valid login clears the sliding-window counter."""
    app, settings = _make_auth_app(max_attempts=3)
    with TestClient(app) as client:
        for _ in range(2):
            resp = client.post(
                "/api/v1/auth/login",
                json={"username": settings.bootstrap_admin_username, "password": "wrong"},
            )
            assert resp.status_code == 401

        ok = client.post(
            "/api/v1/auth/login",
            json={
                "username": settings.bootstrap_admin_username,
                "password": settings.bootstrap_admin_password,
            },
        )
        assert ok.status_code == 200

        # Counter was reset, so 2 more failed attempts stay at 401 rather than tripping 429
        for _ in range(2):
            resp = client.post(
                "/api/v1/auth/login",
                json={"username": settings.bootstrap_admin_username, "password": "wrong"},
            )
            assert resp.status_code == 401
