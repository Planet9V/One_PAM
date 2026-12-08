"""Tests for Wave 1 Kaizen hardening: fail-closed persistence, JSON logs, and ssh_helpers."""

from __future__ import annotations

import json
from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi.testclient import TestClient

from onepam.auth.ratelimit import LoginRateLimiter
from onepam.auth.store import AuthStore
from onepam.auth.totp import ReplayGuardedTOTP
from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.crypto import EnvelopeCrypto
from onepam.core.errors import ControlPlaneStorageError
from onepam.core.factory import create_app
from onepam.core.logging import configure_logging, get_logger
from onepam.gateways import ssh_helpers, ssh_server
from onepam.mcp.oauth import MCPOAuthManager
from onepam.workflows.store import WorkflowStore


def _failing_pool() -> MagicMock:
    conn = AsyncMock()
    conn.fetchrow.side_effect = ConnectionError("pg down")
    conn.fetch.side_effect = ConnectionError("pg down")
    conn.fetchval.side_effect = ConnectionError("pg down")
    conn.execute.side_effect = ConnectionError("pg down")
    acquire_cm = MagicMock()
    acquire_cm.__aenter__ = AsyncMock(return_value=conn)
    acquire_cm.__aexit__ = AsyncMock(return_value=None)
    pool = MagicMock()
    pool.acquire.return_value = acquire_cm
    return pool


@pytest.mark.asyncio
async def test_strict_persistent_storage_fails_closed_across_stores() -> None:
    """When strict_persistent=True, DB/Redis outages raise ControlPlaneStorageError."""
    crypto = EnvelopeCrypto(generate_master_key())
    bad_pool = _failing_pool()

    auth_store = AuthStore(crypto=crypto, strict_persistent=True)
    auth_store.attach_pool(bad_pool)
    with pytest.raises(ControlPlaneStorageError, match="auth_store"):
        await auth_store.get_user("admin")
    with pytest.raises(ControlPlaneStorageError, match="auth_store"):
        await auth_store.list_users()

    totp = ReplayGuardedTOTP(strict_persistent=True)
    bundle = totp.enroll(username="admin", crypto=crypto)
    totp.attach_pool(bad_pool)
    import pyotp

    raw_totp_secret = crypto.decrypt_secret(bundle.encrypted_secret, aad="onepam:totp:admin")
    valid_code = pyotp.TOTP(raw_totp_secret).now()
    with pytest.raises(ControlPlaneStorageError, match="totp_replay"):
        await totp.verify_with_replay_guard_async(
            username="admin",
            encrypted_secret=bundle.encrypted_secret,
            code=valid_code,
            crypto=crypto,
        )

    limiter = LoginRateLimiter(redis_url="", strict_persistent=True)
    with pytest.raises(ControlPlaneStorageError, match="login_limiter"):
        await limiter.check_allowed("admin", "127.0.0.1")
    with pytest.raises(ControlPlaneStorageError, match="login_limiter"):
        await limiter.record_failure("admin", "127.0.0.1")

    wf = WorkflowStore(strict_persistent=True)
    wf.attach_pool(bad_pool)
    with pytest.raises(ControlPlaneStorageError, match="workflow_store"):
        await wf.has_active_approved_grant_async(
            requester="alice", zone="ot-scada", asset_id="ast:1"
        )

    mcp = MCPOAuthManager(master_key_b64=generate_master_key(), strict_persistent=True)
    mcp.attach_pool(bad_pool)
    with pytest.raises(ControlPlaneStorageError, match="mcp_oauth"):
        await mcp.ensure_schema_and_load()


def test_production_mode_enforces_strict_storage_and_returns_503() -> None:
    """Production mode enforces strict persistence and FastAPI returns 503 on storage errors."""
    prod_cfg = AirlockSettings(
        allowed_hosts=["localhost"],
        master_key=generate_master_key(),
        auth_enforced=True,
        production_mode=True,
        sandbox_fallback_enabled=False,
        bootstrap_admin_password="ProdStrongPassword!2026",
        bootstrap_token="prod-bootstrap-token-secure-1",
    )
    assert prod_cfg.effective_strict_persistent_storage is True
    assert prod_cfg.storage_policy == "strict_persistent"

    bad_cfg = AirlockSettings(
        allowed_hosts=["localhost"],
        master_key=generate_master_key(),
        auth_enforced=True,
        production_mode=True,
        sandbox_fallback_enabled=False,
        strict_persistent_storage=False,
        bootstrap_admin_password="ProdStrongPassword!2026",
        bootstrap_token="prod-bootstrap-token-secure-1",
    )
    with pytest.raises(RuntimeError, match="AIRLOCK_STRICT_PERSISTENT_STORAGE=false"):
        bad_cfg.validate_production_security()

    # Verify HTTP 503 handler translates ControlPlaneStorageError cleanly
    strict_app = create_app(
        settings=AirlockSettings(
            allowed_hosts=["testserver", "localhost"],
            master_key=generate_master_key(),
            database_url="",
            redis_url="",
            strict_persistent_storage=True,
        )
    )
    strict_app.state.airlock.auth_store.attach_pool(_failing_pool())
    client = TestClient(strict_app, base_url="http://localhost")
    with client:
        res = client.get("/api/v1/setup/status")
        assert res.status_code == 503
        assert res.json()["subsystem"] == "auth_store"


def test_structured_logger_and_ssh_helpers_reexports(capsys: pytest.CaptureFixture[str]) -> None:
    """Verify StructuredLogger emits valid JSON lines and ssh_server re-exports ssh_helpers."""
    configure_logging("INFO")
    log = get_logger("onepam.test")
    log.debug("suppressed_debug", secret="ignored")
    log.warning("OpenBao fail-closed read error", asset_id="ast:sub-1")
    err_lines = [line for line in capsys.readouterr().err.splitlines() if line.strip()]
    assert len(err_lines) == 1
    parsed = json.loads(err_lines[0])
    assert parsed["level"] == "WARNING"
    assert parsed["logger"] == "onepam.test"
    assert parsed["event"] == "OpenBao fail-closed read error"
    assert parsed["asset_id"] == "ast:sub-1"
    assert "ts" in parsed

    assert ssh_server.parse_bastion_target_username is ssh_helpers.parse_bastion_target_username
    assert ssh_server.encode_cast_payload is ssh_helpers.encode_cast_payload
    assert ssh_server._parse_airlock_cert_key_id is ssh_helpers._parse_airlock_cert_key_id
    assert ssh_server._PTYLineBuffer is ssh_helpers._PTYLineBuffer
