"""Sentinel-gated asyncssh proxy bridging interactive WebSocket terminals to SSH targets."""

from __future__ import annotations

import asyncio
import hmac
import secrets
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any

import asyncssh

from onepam.core.logging import get_logger

_logger = get_logger(__name__)

if TYPE_CHECKING:
    from onepam.core.state import AirlockState


def parse_host_port(address: str, default_port: int = 22) -> tuple[str, int]:
    """Parse ``host``, ``host:port``, or ``[ipv6]:port`` into ``(host, port)``."""
    raw = address.strip()
    if not raw:
        return "", default_port
    if raw.startswith("["):
        end_idx = raw.find("]")
        if end_idx != -1:
            host = raw[1:end_idx]
            rest = raw[end_idx + 1 :].lstrip(":")
            if rest.isdigit():
                return host, int(rest)
            return host, default_port
    if ":" in raw and raw.count(":") == 1:
        host_part, port_part = raw.rsplit(":", 1)
        if port_part.isdigit():
            return host_part.strip(), int(port_part)
    return raw, default_port


def _normalize_fingerprint(fp: str) -> str:
    cleaned = fp.strip()
    if cleaned.lower().startswith("sha256:"):
        cleaned = cleaned[7:]
    return cleaned


def verify_host_key_fingerprint(
    conn: asyncssh.SSHClientConnection,
    expected_fingerprint: str,
    *,
    production_mode: bool = False,
) -> None:
    """Verify upstream SSH server host key SHA-256 fingerprint fail-closed.

    Raises:
        ValueError: If the server host key is unavailable, does not match, or is
            missing in ``production_mode=True``.
    """
    expected_norm = _normalize_fingerprint(expected_fingerprint)
    if not expected_norm:
        if production_mode:
            raise ValueError(
                "SSH upstream host key SHA-256 fingerprint is required in production_mode"
            )
        return
    server_key = conn.get_server_host_key() if hasattr(conn, "get_server_host_key") else None
    if server_key is None:
        raise ValueError("SSH upstream server did not expose a host key (fail-closed)")
    actual_norm = _normalize_fingerprint(server_key.get_fingerprint("sha256"))
    if not hmac.compare_digest(actual_norm, expected_norm):
        raise ValueError(
            f"SSH host key fingerprint mismatch (expected SHA256:{expected_norm}, "
            f"got SHA256:{actual_norm})"
        )


class PinnedHostKeySSHClient(asyncssh.SSHClient):
    """``asyncssh.SSHClient`` verifying SHA-256 host key fingerprint BEFORE userauth."""

    def __init__(self, expected_fingerprint: str) -> None:
        super().__init__()
        self._expected_norm = _normalize_fingerprint(expected_fingerprint)

    def validate_host_public_key(
        self,
        host: str,
        addr: str,
        port: int,
        key: asyncssh.SSHKey,
    ) -> bool:
        """Verify host key SHA-256 digest before sending credentials (VULN-09)."""
        _ = host, addr, port
        if not self._expected_norm:
            return False
        actual_norm = _normalize_fingerprint(key.get_fingerprint("sha256"))
        return hmac.compare_digest(actual_norm, self._expected_norm)


@dataclass(frozen=True, slots=True)
class SSHTargetConfig:
    """Connection parameters for a downstream SSH target."""

    host: str
    port: int = 2222
    username: str = "airlock-ops"
    password: str = ""
    timeout_seconds: float = 3.0
    known_hosts: Any = None
    client_keys: tuple[Any, ...] = ()
    expected_host_key_fingerprint: str = ""
    use_pty: bool = True
    production_mode: bool = False


class SSHTargetProxy:
    """Thin asyncssh command and persistent PTY bridge guarded upstream by Active AI Sentinel."""

    def __init__(self, config: SSHTargetConfig) -> None:
        self.config = config
        self._conn: asyncssh.SSHClientConnection | None = None
        self._pty_proc: asyncssh.SSHClientProcess[str] | None = None
        self._pty_lock = asyncio.Lock()

    @property
    def connected(self) -> bool:
        """Return ``True`` while an active SSH client connection is open."""
        return self._conn is not None

    @property
    def has_pty(self) -> bool:
        """Return ``True`` when a persistent upstream interactive PTY shell is open."""
        return self._pty_proc is not None

    async def connect(self) -> bool:
        """Establish SSH transport to target host with optional host-key fingerprint pinning."""
        if (
            self.config.production_mode
            and not _normalize_fingerprint(self.config.expected_host_key_fingerprint)
            and self.config.known_hosts is None
        ):
            _logger.warning(f"[onepam-api] SSH target proxy refused connection to "
                f"{self.config.host}:{self.config.port}: missing host key fingerprint "
                f"in production_mode (fail-closed)")
            self._conn = None
            return False

        try:
            expected_fp = _normalize_fingerprint(self.config.expected_host_key_fingerprint)
            connect_kwargs: dict[str, Any] = {
                "port": self.config.port,
                "username": self.config.username,
                "password": self.config.password or None,
                "known_hosts": (
                    ()
                    if expected_fp and self.config.known_hosts is None
                    else self.config.known_hosts
                ),
                "connect_timeout": self.config.timeout_seconds,
            }
            if expected_fp and self.config.known_hosts is None:
                connect_kwargs["client_factory"] = lambda fp=expected_fp: PinnedHostKeySSHClient(fp)
            if self.config.client_keys:
                connect_kwargs["client_keys"] = list(self.config.client_keys)
            conn = await asyncssh.connect(self.config.host, **connect_kwargs)
            if self.config.expected_host_key_fingerprint or (
                self.config.production_mode and self.config.known_hosts is None
            ):
                try:
                    verify_host_key_fingerprint(
                        conn,
                        self.config.expected_host_key_fingerprint,
                        production_mode=self.config.production_mode,
                    )
                except Exception:
                    conn.close()
                    await conn.wait_closed()
                    raise
            self._conn = conn
            return True
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-api] SSH target proxy connect failed for "
                f"{self.config.username}@{self.config.host}:{self.config.port}: {exc}")
            self._conn = None
            return False

    async def open_pty(
        self,
        *,
        term_type: str = "xterm-256color",
        cols: int = 100,
        rows: int = 28,
    ) -> bool:
        """Open a persistent interactive shell PTY on the connected upstream SSH host."""
        if self._conn is None:
            return False
        if self._pty_proc is not None:
            return True
        create_proc = getattr(self._conn, "create_process", None)
        if not callable(create_proc) or not isinstance(self._conn, asyncssh.SSHClientConnection):
            return False
        try:
            proc = await create_proc(
                term_type=term_type,
                term_size=(cols, rows),
                encoding="utf-8",
                errors="replace",
            )
            self._pty_proc = proc
            # Drain initial MOTD/prompt briefly so first command output stays clean
            await self._drain_initial_banner(timeout=0.35)
            return True
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-api] SSH PTY allocation failed: {exc}")
            self._pty_proc = None
            return False

    async def _drain_initial_banner(self, *, timeout: float = 0.35) -> None:
        if self._pty_proc is None:
            return
        deadline = asyncio.get_running_loop().time() + timeout
        while True:
            remaining = deadline - asyncio.get_running_loop().time()
            if remaining <= 0:
                break
            try:
                chunk = await asyncio.wait_for(
                    self._pty_proc.stdout.read(4096),
                    timeout=min(remaining, 0.1),
                )
                if not chunk:
                    break
            except TimeoutError:
                break

    async def write_pty(self, data: str) -> None:
        """Write raw data to the active upstream PTY stdin."""
        if self._pty_proc is None:
            raise RuntimeError("SSH PTY is not open")
        self._pty_proc.stdin.write(data)
        await self._pty_proc.stdin.drain()

    def resize_pty(self, cols: int, rows: int) -> None:
        """Resize the active upstream PTY window dimensions."""
        if self._pty_proc is not None:
            try:
                self._pty_proc.change_terminal_size(max(20, cols), max(5, rows))
            except Exception as exc:  # noqa: BLE001
                _logger.warning(f"[onepam-api] SSH PTY resize skipped: {exc}")

    async def read_pty(self, timeout: float = 0.15) -> str:
        """Read available chunk from the active upstream PTY stdout."""
        if self._pty_proc is None:
            return ""
        try:
            chunk = await asyncio.wait_for(self._pty_proc.stdout.read(4096), timeout=timeout)
            return str(chunk or "")
        except TimeoutError:
            return ""

    async def run_pty_command(self, command: str, timeout: float = 8.0) -> str:
        """Execute a Sentinel-approved command inside the persistent PTY (preserving pwd/env)."""
        if self._pty_proc is None:
            return await self.run_command(command, timeout=timeout)
        marker = f"__AL_DONE_{secrets.token_hex(6)}__"
        async with self._pty_lock:
            wrapped = f"{command}\nprintf '\\n{marker}:%d\\n' $?\n"
            self._pty_proc.stdin.write(wrapped)
            await self._pty_proc.stdin.drain()

            buf = ""
            deadline = asyncio.get_running_loop().time() + timeout
            while True:
                remaining = deadline - asyncio.get_running_loop().time()
                if remaining <= 0:
                    break
                try:
                    chunk = await asyncio.wait_for(
                        self._pty_proc.stdout.read(4096),
                        timeout=min(remaining, 0.25),
                    )
                except TimeoutError:
                    if f"{marker}:" in buf:
                        break
                    continue
                if not chunk:
                    break
                buf += str(chunk)
                if f"{marker}:" in buf and "\n" in buf.split(f"{marker}:", 1)[1]:
                    break

            if f"{marker}:" in buf:
                before_marker, after_marker = buf.split(f"{marker}:", 1)
                exit_part = after_marker.splitlines()[0].strip() if after_marker else "0"
                # Strip echoed command and wrapped printf line when PTY echo is enabled
                lines = before_marker.replace("\r\n", "\n").splitlines()
                cleaned_lines: list[str] = []
                for line in lines:
                    stripped_line = line.strip()
                    if stripped_line == command.strip() or marker in line:
                        continue
                    cleaned_lines.append(line)
                cleaned = "\r\n".join(cleaned_lines).strip("\r\n")
                return cleaned or f"[exit {exit_part}]"
            cleaned = buf.rstrip("\r\n").replace("\r\n", "\n").replace("\n", "\r\n")
            return cleaned or "[pty timeout]"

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
        """Close the active PTY process and SSH connection cleanly if open."""
        if self._pty_proc is not None:
            try:
                self._pty_proc.close()
            except Exception as exc:  # noqa: BLE001
                _logger.warning(f"[onepam-api] SSH PTY close skipped: {exc}")
            finally:
                self._pty_proc = None
        if self._conn is None:
            return
        try:
            self._conn.close()
            await self._conn.wait_closed()
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-api] SSH proxy close error: {exc}")
        finally:
            self._conn = None


def _asset_supports_direct_ssh(asset: Any, port: int) -> bool:
    """Return True when an asset is explicitly configured as an interactive SSH endpoint."""
    if asset is None:
        return False
    if asset.ssh_host_key_fingerprint or asset.rotation_protocol in ("linux_ssh", "network_ssh"):
        return True
    if port in (22, 2222) and any("ssh" in proto.lower() for proto in asset.protocols):
        return True
    if "ssh_port" in (asset.rotation_meta or {}):
        return True
    return False


async def resolve_ssh_target(state: AirlockState, asset_id: str) -> SSHTargetConfig | None:
    """Resolve per-asset SSH target parameters from AssetStore, Vault, and runtime config.

    Returns ``None`` when SSH proxying is disabled or no SSH target applies to ``asset_id``.
    """
    cfg = state.settings
    if not cfg.ssh_proxy_enabled:
        return None

    asset = state.asset_store.get_asset(asset_id) if hasattr(state, "asset_store") else None
    global_host = cfg.ssh_target_host.strip()
    host = ""
    port = cfg.ssh_target_port
    expected_fp = ""

    if global_host:
        host = global_host
        port = cfg.ssh_target_port
        if asset is not None and asset.ssh_host_key_fingerprint:
            expected_fp = asset.ssh_host_key_fingerprint
    elif asset is not None and asset.address.strip():
        parsed_host, parsed_port = parse_host_port(asset.address, default_port=22)
        if _asset_supports_direct_ssh(asset, parsed_port) and parsed_host:
            ssh_override_port = (asset.rotation_meta or {}).get("ssh_port")
            host = parsed_host
            port = int(ssh_override_port) if ssh_override_port else parsed_port
            expected_fp = asset.ssh_host_key_fingerprint

    if not host:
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
            _logger.warning(f"[onepam-api] Vault secret lookup skipped for {preferred.id}: {exc}")

    # Lab RTAC container hosts only 'airlock-ops' and 'root'; seed-pack EWS assets
    # pointing at lab-substation-rtac:2222 inherit ast-lab-rtac's verified RTAC credentials.
    if host == "lab-substation-rtac" and port == 2222 and username not in {"airlock-ops", "root"}:
        rtac_accounts = state.vault_store.list_accounts(asset_id="ast-lab-rtac")
        rtac_pref = next(
            (acc for acc in rtac_accounts if acc.username in {"airlock-ops", "root"}),
            rtac_accounts[0] if rtac_accounts else None,
        )
        if rtac_pref is not None:
            try:
                password = await state.vault_store.reveal_secret(rtac_pref.id)
                username = rtac_pref.username
            except Exception as exc:  # noqa: BLE001
                _logger.warning(f"[onepam-api] RTAC fallback vault lookup skipped: {exc}")
        rtac_asset = state.asset_store.get_asset("ast-lab-rtac")
        if rtac_asset is not None and rtac_asset.ssh_host_key_fingerprint and not expected_fp:
            expected_fp = rtac_asset.ssh_host_key_fingerprint

    return SSHTargetConfig(
        host=host,
        port=port,
        username=username,
        password=password,
        timeout_seconds=cfg.ssh_connect_timeout_seconds,
        expected_host_key_fingerprint=expected_fp,
        production_mode=cfg.production_mode,
    )
