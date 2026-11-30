"""Unit tests for the Sentinel-gated asyncssh target proxy."""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

from fastapi.testclient import TestClient

from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.factory import create_app


def _make_ssh_app(*, host: str = "target-ssh"):
    settings = AirlockSettings(
        master_key=generate_master_key(),
        allowed_hosts=["testserver", "localhost", "127.0.0.1"],
        ssh_proxy_enabled=True,
        ssh_target_host=host,
        ssh_target_port=2222,
        ssh_target_username="airlock-ops",
        ssh_target_password="TargetDemo!2026",
    )
    return create_app(settings=settings, search_store=AsyncMock())


def test_ssh_proxy_executes_safe_command_blocks_kill_and_closes() -> None:
    """Allowed commands execute over asyncssh; AUTO_KILL commands never touch SSH transport."""
    fake_conn = MagicMock()
    fake_conn.run = AsyncMock(
        return_value=SimpleNamespace(stdout="airlock-ops\n", stderr="", exit_status=0)
    )
    fake_conn.close = MagicMock()
    fake_conn.wait_closed = AsyncMock()

    app = _make_ssh_app(host="target-ssh")
    with patch(
        "onepam.koko_bridge.ssh_proxy.asyncssh.connect",
        new=AsyncMock(return_value=fake_conn),
    ):
        with TestClient(app) as client:
            with client.websocket_connect(
                "/ws/terminal/ssh-live-01?zone=eu-prod&asset_id=ast:demo-ssh"
            ) as ws:
                banner = ws.receive_json()
                assert "SSH LIVE airlock-ops@target-ssh:2222" in banner["ansi"]

                ws.send_text("whoami")
                safe = ws.receive_json()
                assert safe["action"] == "OBSERVE"
                assert "airlock-ops" in safe["ansi"]
                fake_conn.run.assert_awaited_once_with("whoami", check=False)

                ws.send_text("rm -rf /")
                killed = ws.receive_json()
                assert killed["type"] == "terminated"
                assert killed["action"] == "AUTO_KILL"
                assert fake_conn.run.await_count == 1

    fake_conn.close.assert_called_once()
    fake_conn.wait_closed.assert_awaited_once()


def test_ssh_proxy_falls_back_cleanly_to_sandbox_when_host_unreachable() -> None:
    """Unreachable SSH target degrades gracefully to sandbox mode without dropping WS."""
    app = _make_ssh_app(host="unreachable-ssh.invalid")
    with patch(
        "onepam.koko_bridge.ssh_proxy.asyncssh.connect",
        new=AsyncMock(side_effect=OSError("Connection refused")),
    ):
        with TestClient(app) as client:
            with client.websocket_connect(
                "/ws/terminal/ssh-fallback-01?zone=eu-prod&asset_id=ast:demo-ssh"
            ) as ws:
                banner = ws.receive_json()
                assert "Mode: SANDBOX" in banner["ansi"]

                ws.send_text("pwd")
                out = ws.receive_json()
                assert out["action"] == "OBSERVE"
                assert "/var/airlock/eu-prod/ast:demo-ssh" in out["ansi"]
