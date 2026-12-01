"""TDD tests for Milestone P1: real wire SSH/SFTP bastion, persisted host keys & per-asset PTY."""

from __future__ import annotations

from pathlib import Path

import asyncssh
import pytest
from fastapi.testclient import TestClient

from onepam.accounts.vault import AccountRecordIn, LocalEnvelopeVault, VaultAccountStore
from onepam.assets.store import AssetOut, AssetStore
from onepam.auth.store import AuthStore
from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.crypto import EnvelopeCrypto
from onepam.core.factory import create_app
from onepam.gateways.ssh_host_keys import HostKeyStore, compute_ed25519_metadata
from onepam.gateways.ssh_server import NativeSSHGateway
from onepam.koko_bridge.ssh_proxy import SSHTargetConfig, SSHTargetProxy
from onepam.storage.service import StorageService


class _MockTargetServer(asyncssh.SSHServer):
    """In-process real asyncssh target server simulating a stateful POSIX/RTAC shell."""

    def __init__(self, expected_user: str, expected_pw: str) -> None:
        self._user = expected_user
        self._pw = expected_pw

    def begin_auth(self, username: str) -> bool:
        return True

    def password_auth_supported(self) -> bool:
        return True

    def validate_password(self, username: str, password: str) -> bool:
        return username == self._user and password == self._pw

    def session_requested(self) -> asyncssh.SSHServerSession[str]:
        return _MockTargetSession()


class _MockTargetSession(asyncssh.SSHServerSession[str]):
    """Stateful mock SSH target supporting persistent PTY cd/pwd + exec."""

    def __init__(self) -> None:
        self._chan: asyncssh.SSHServerChannel[str] | None = None
        self._cwd = "/home/airlock-ops"
        self._buf = ""

    def connection_made(self, chan: asyncssh.SSHServerChannel[str]) -> None:
        self._chan = chan

    def pty_requested(
        self,
        term_type: str,
        term_size: tuple[int, int, int, int],
        term_modes: dict[int, int],
    ) -> bool:
        _ = term_type, term_size, term_modes
        return True

    def shell_requested(self) -> bool:
        if self._chan is not None:
            self._chan.write("target$ ")
        return True

    def exec_requested(self, command: str) -> bool:
        self._pending_exec = command
        return True

    def session_started(self) -> None:
        cmd = getattr(self, "_pending_exec", None)
        if cmd is not None and self._chan is not None:
            out = self._eval(cmd)
            self._chan.write(out + "\n")
            self._chan.exit(0)

    def _eval(self, command: str) -> str:
        cmd = command.strip()
        if cmd.startswith("cd "):
            self._cwd = cmd[3:].strip()
            return ""
        if cmd == "pwd":
            return self._cwd
        if cmd == "whoami":
            return "rtac-ops"
        if cmd.startswith("printf "):
            # Echo sentinel marker cleanly for run_pty_command
            return cmd.split("'", 2)[1].replace("\\n", "\n").replace("%d", "0")
        return f"target-ran:{cmd}"

    def data_received(self, data: str, datatype: asyncssh.DataType) -> None:
        _ = datatype
        self._buf += data
        while "\n" in self._buf:
            line, self._buf = self._buf.split("\n", 1)
            stripped = line.strip()
            if not stripped:
                continue
            if stripped == "exit":
                if self._chan is not None:
                    self._chan.exit(0)
                return
            if self._chan is not None:
                if "printf " in stripped and "__AL_DONE_" in stripped:
                    # Extract exact marker string from printf '\n__AL_DONE_xxxx__:%d\n' $?
                    start = stripped.find("__AL_DONE_")
                    end = stripped.find(":%d", start)
                    marker = stripped[start:end]
                    self._chan.write(f"\n{marker}:0\n")
                else:
                    res = self._eval(stripped)
                    if res:
                        self._chan.write(res + "\n")


async def _start_mock_ssh_target(
    user: str = "rtac-ops",
    password: str = "TargetSecret!2026",
) -> tuple[asyncssh.SSHAcceptor, int, str]:
    host_key_pem = NativeSSHGateway._generate_ephemeral_host_key()
    _, fp = compute_ed25519_metadata(host_key_pem)
    srv = await asyncssh.create_server(
        lambda: _MockTargetServer(user, password),
        "127.0.0.1",
        0,
        server_host_keys=[asyncssh.import_private_key(host_key_pem)],
    )
    port = int(srv.sockets[0].getsockname()[1])
    return srv, port, fp


async def test_host_key_store_persists_fingerprint_across_reloads(tmp_path: Path) -> None:
    """Verify HostKeyStore encrypts and reloads the exact same Ed25519 key from disk."""
    key = generate_master_key()
    store1 = HostKeyStore(crypto=EnvelopeCrypto(key), storage_dir=str(tmp_path))
    pem1, fp1 = await store1.load_or_create_ed25519("native-ssh-gateway")

    store2 = HostKeyStore(crypto=EnvelopeCrypto(key), storage_dir=str(tmp_path))
    pem2, fp2 = await store2.load_or_create_ed25519("native-ssh-gateway")
    assert fp1 == fp2
    assert pem1 == pem2
    enc_file = tmp_path / "ssh_host_native-ssh-gateway.enc"
    assert enc_file.is_file()
    assert "BEGIN PRIVATE KEY" not in enc_file.read_text(encoding="utf-8")


async def test_native_ssh_gateway_real_auth_proxying_and_sftp_quarantine(tmp_path: Path) -> None:
    """Verify fail-closed auth, live upstream SSH exec forwarding & wire SFTP quarantine."""
    target_srv, target_port, target_fp = await _start_mock_ssh_target()
    key = generate_master_key()
    crypto = EnvelopeCrypto(key)
    auth_store = AuthStore(crypto=crypto)
    await auth_store.ensure_schema_and_seed(
        bootstrap_username="admin",
        bootstrap_password="StrongAdmin!2026",
    )
    assets = AssetStore()
    await assets.create_asset(
        AssetOut(
            id="ast:lab-rtac",
            node_id="node-ot-scada",
            name="Lab RTAC",
            address=f"127.0.0.1:{target_port}",
            zone="ot-scada",
            gateway="airlock-native-gw",
            protocols=["SSH/SFTP"],
            platform="Linux/RTAC",
            criticality=95,
            ssh_host_key_fingerprint=target_fp,
        )
    )
    vault = VaultAccountStore(backend=LocalEnvelopeVault(crypto))
    await vault.upsert_account(
        AccountRecordIn(
            asset_id="ast:lab-rtac",
            username="rtac-ops",
            secret="TargetSecret!2026",
            privileged=True,
            auto_rotate_after_use=True,
        )
    )
    storage = StorageService(root_dir=str(tmp_path / "storage"), crypto=crypto)
    host_keys = HostKeyStore(crypto=crypto, storage_dir=str(tmp_path / "keys"))

    audit_log: list[tuple[str, str, str, dict[str, object]]] = []

    async def _audit(actor: str, zone: str, action: str, payload: dict[str, object]) -> None:
        audit_log.append((actor, zone, action, payload))

    # Gateway with NO auth backing must fail closed (reject any password)
    unauthed_gw = NativeSSHGateway(host="127.0.0.1", port=0)
    unauthed_port = await unauthed_gw.start()
    try:
        with pytest.raises(asyncssh.PermissionDenied):
            await asyncssh.connect(
                "127.0.0.1",
                port=unauthed_port,
                username="admin",
                password="any-password",
                known_hosts=None,
            )
    finally:
        await unauthed_gw.stop()

    gw = NativeSSHGateway(
        host="127.0.0.1",
        port=0,
        default_zone="ot-scada",
        auth_store=auth_store,
        asset_store=assets,
        vault_store=vault,
        storage_service=storage,
        host_key_store=host_keys,
        audit_callback=_audit,
        sandbox_fallback_enabled=False,
    )
    gw_port = await gw.start()
    try:
        first_fp = gw.host_key_fingerprint
        # Wrong password rejected
        with pytest.raises(asyncssh.PermissionDenied):
            await asyncssh.connect(
                "127.0.0.1",
                port=gw_port,
                username="admin@ast:lab-rtac",
                password="WrongPassword!",
                known_hosts=None,
            )

        # Valid operator@asset authenticates and proxies real command output from _MockTargetServer
        async with asyncssh.connect(
            "127.0.0.1",
            port=gw_port,
            username="admin@ast:lab-rtac",
            password="StrongAdmin!2026",
            known_hosts=None,
        ) as conn:
            ok_res = await conn.run("whoami", check=False)
            assert ok_res.exit_status == 0
            assert "rtac-ops" in ok_res.stdout

            blocked_res = await conn.run("rm -rf /", check=False)
            assert blocked_res.exit_status == 126
            assert "DUAL_WARNING" in blocked_res.stdout

            # Real SFTP upload: .cid allowed + SHA-256 quarantined; .exe blocked
            async with conn.start_sftp_client() as sftp:
                async with sftp.open("/relay451.cid", "wb") as fh:
                    await fh.write(b"<SCL>breaker-52a</SCL>")
                assert len(gw.quarantined_transfers) == 1
                assert gw.quarantined_transfers[0]["filename"] == "/relay451.cid"
                assert any("quarantine/" in f.object_key for f in storage.list_files())

                with pytest.raises(asyncssh.SFTPPermissionDenied):
                    await sftp.open("/dropper.exe", "wb")

        # Gateway restart preserves exact same Ed25519 host key fingerprint
        await gw.stop()
        await gw.start()
        assert gw.host_key_fingerprint == first_fp
    finally:
        await gw.stop()
        target_srv.close()
        await target_srv.wait_closed()


async def test_ssh_target_proxy_host_key_pinning_and_persistent_pty() -> None:
    """Verify SSHTargetProxy enforces SHA-256 host pinning and persistent PTY cwd state."""
    target_srv, target_port, target_fp = await _start_mock_ssh_target()
    try:
        # Wrong fingerprint must fail closed
        bad_proxy = SSHTargetProxy(
            SSHTargetConfig(
                host="127.0.0.1",
                port=target_port,
                username="rtac-ops",
                password="TargetSecret!2026",
                expected_host_key_fingerprint="SHA256:WRONGFINGERPRINT",
            )
        )
        assert await bad_proxy.connect() is False

        # Matching fingerprint connects, opens PTY, and preserves cd state across commands
        good_proxy = SSHTargetProxy(
            SSHTargetConfig(
                host="127.0.0.1",
                port=target_port,
                username="rtac-ops",
                password="TargetSecret!2026",
                expected_host_key_fingerprint=target_fp,
            )
        )
        assert await good_proxy.connect() is True
        assert await good_proxy.open_pty() is True
        await good_proxy.run_pty_command("cd /etc/sel")
        pwd_out = await good_proxy.run_pty_command("pwd")
        assert "/etc/sel" in pwd_out
        await good_proxy.close()
    finally:
        target_srv.close()
        await target_srv.wait_closed()


def test_terminal_ws_sector_pack_parity_and_fail_closed_mode() -> None:
    """Verify WebSocket terminal enforces Sector Pack rules and refuses sandbox in prod."""
    # Electric co-op rule 'erase_relay' triggers Sentinel in /ws/terminal
    coop_app = create_app(
        settings=AirlockSettings(
            allowed_hosts=["testserver", "localhost"],
            master_key=generate_master_key(),
            sector_pack="electric_coop",
        )
    )
    with TestClient(coop_app) as client:
        with client.websocket_connect(
            "/ws/terminal/ses-coop-1?zone=ot-substation&asset_id=ast:sel-451-relay"
        ) as ws:
            _ = ws.receive_json()
            ws.send_json({"type": "command", "command": "erase_relay confirm=yes"})
            verdict = ws.receive_json()
            assert verdict["risk_score"] >= 80
            assert verdict["action"] in {"STEP_UP", "AUTO_KILL"}

    # Fail-closed when sandbox_fallback_enabled=False and SSH target is unavailable
    prod_like_app = create_app(
        settings=AirlockSettings(
            allowed_hosts=["testserver", "localhost"],
            master_key=generate_master_key(),
            sandbox_fallback_enabled=False,
        )
    )
    with TestClient(prod_like_app) as client:
        with client.websocket_connect(
            "/ws/terminal/ses-fc-1?zone=eu-prod&asset_id=ast:pg-core"
        ) as ws:
            err = ws.receive_json()
            assert err["type"] == "error"
            assert "FAIL-CLOSED" in err["ansi"]
