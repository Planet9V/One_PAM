"""Sentinel-gated asyncssh proxy bridging interactive WebSocket terminals to SSH targets."""

from __future__ import annotations

import asyncio
import sys
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any

import asyncssh

if TYPE_CHECKING:
    from onepam.core.state import AirlockState


@dataclass(frozen=True, slots=True)
class SSHTargetConfig:
    """Connection parameters for a downstream SSH target."""

    host: str
    port: int = 2222
    username: str = "airlock-ops"
    password: str = ""
    timeout_seconds: float = 3.0
    known_hosts: Any = None


class SSHTargetProxy:
    """Thin asyncssh command execution bridge guarded upstream by Active AI Sentinel."""

    def __init__(self, config: SSHTargetConfig) -> None:
        self.config = config
        self._conn: asyncssh.SSHClientConnection | None = None

    @property
    def connected(self) -> bool:
        """Return ``True`` while an active SSH client connection is open."""
        return self._conn is not None

    async def connect(self) -> bool:
        """Establish SSH transport to the target host; logs and returns False on error."""
        try:
            self._conn = await asyncssh.connect(
                self.config.host,
                port=self.config.port,
                username=self.config.username,
                password=self.config.password or None,
                known_hosts=self.config.known_hosts,
                connect_timeout=self.config.timeout_seconds,
            )
            return True
        except Exception as exc:  # noqa: BLE001
            print(
                f"[onepam-api] SSH target proxy connect failed for "
                f"{self.config.username}@{self.config.host}:{self.config.port}: {exc}",
                file=sys.stderr,
            )
            self._conn = None
            return False

    async def run_command(self, command: str, timeout: float = 10.0) -> str:
        """Execute a Sentinel-approved command on the connected SSH target."""
        if self._conn is None:
            raise RuntimeError("SSHTargetProxy is not connected")
        result = await asyncio.wait_for(self._conn.run(command, check=False), timeout=timeout)
        stdout = str(result.stdout or "")
        stderr = str(result.stderr or "")
        combined = stdout
        if stderr:
            combined = f"{combined}\n{stderr}" if combined else stderr
        cleaned = combined.rstrip("\r\n").replace("\r\n", "\n").replace("\n", "\r\n")
        return cleaned or f"[exit {result.exit_status}]"

    async def close(self) -> None:
        """Close the SSH connection cleanly if open."""
        if self._conn is None:
            return
        try:
            self._conn.close()
            await self._conn.wait_closed()
        except Exception as exc:  # noqa: BLE001
            print(f"[onepam-api] SSH proxy close error: {exc}", file=sys.stderr)
        finally:
            self._conn = None


async def resolve_ssh_target(state: AirlockState, asset_id: str) -> SSHTargetConfig | None:
    """Resolve optional SSH target parameters from runtime config and vaulted credentials.

    Returns ``None`` when SSH proxying is disabled or no ``AIRLOCK_SSH_TARGET_HOST`` is set,
    keeping unit tests and unconfigured deployments in deterministic local sandbox mode.
    """
    cfg = state.settings
    host = cfg.ssh_target_host.strip()
    if not cfg.ssh_proxy_enabled or not host:
        return None

    username = cfg.ssh_target_username.strip() or "airlock-ops"
    password = cfg.ssh_target_password

    accounts = state.vault_store.list_accounts(asset_id=asset_id)
    if accounts:
        preferred = next(
            (acc for acc in accounts if acc.username == username),
            accounts[0],
        )
        try:
            password = await state.vault_store.reveal_secret(preferred.id)
            username = preferred.username
        except Exception as exc:  # noqa: BLE001
            print(
                f"[onepam-api] Vault secret lookup skipped for {preferred.id}: {exc}",
                file=sys.stderr,
            )

    return SSHTargetConfig(
        host=host,
        port=cfg.ssh_target_port,
        username=username,
        password=password,
        timeout_seconds=cfg.ssh_connect_timeout_seconds,
    )
