"""TDD tests for Airlock v2.2.0 P1/P2 closures: rotation, historian, HA, SSH/SFTP & OIDC."""

from __future__ import annotations

import asyncio
import json
import sys
import time
import warnings
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import asyncssh
import pytest
from joserfc import jwt
from joserfc.errors import ExpiredTokenError
from joserfc.jwk import RSAKey

from onepam.accounts.drivers_targets import (
    MSSQLRotationDriver,
    NetworkSwitchSSHRotationDriver,
)
from onepam.accounts.vault import (
    AccountRecordIn,
    LocalEnvelopeVault,
    SSHCAIssuer,
    VaultAccountStore,
)
from onepam.assets.store import AssetOut, AssetStore
from onepam.auth.connectors import AuthProviderConfig
from onepam.auth.oidc_client import LiveOIDCAuthenticator
from onepam.auth.store import AuthStore
from onepam.core.config import generate_master_key
from onepam.core.crypto import EnvelopeCrypto
from onepam.gateways.historian_connectors import (
    MSSQLHistorianConnector,
    PIWebAPIHistorianConnector,
)
from onepam.gateways.historian_sql_proxy import (
    HistorianQueryProxy,
    bound_readonly_sql,
)
from onepam.gateways.ssh_host_keys import HostKeyStore, compute_ed25519_metadata
from onepam.gateways.ssh_server import NativeSSHGateway
from onepam.policies.models import AssetPermissionRule, FileTransferACL
from onepam.policies.store import PolicyStore
from onepam.storage.service import StorageService


class _InteractiveSwitchSSHServer(asyncssh.SSHServer):
    """In-process asyncssh server emulating a Cisco IE or RuggedCom CLI switch."""

    def __init__(self, state: dict[str, object]) -> None:
        self._state = state

    def begin_auth(self, username: str) -> bool:
        return True

    def password_auth_supported(self) -> bool:
        return True

    def validate_password(self, username: str, password: str) -> bool:
        return password == self._state.get("password")

    def session_requested(self) -> asyncssh.SSHServerSession[str]:
        return _InteractiveSwitchSession(self._state)


class _InteractiveSwitchSession(asyncssh.SSHServerSession[str]):
    """Stateful Cisco IOS-XE / RuggedCom prompt simulator."""

    def __init__(self, state: dict[str, object]) -> None:
        self._state = state
        self._chan: asyncssh.SSHServerChannel[str] | None = None
        self._buf = ""
        self._mode = "user_exec"
        self._awaiting_enable_pw = False
        self._awaiting_confirm = False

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
            self._chan.write("\r\nSwitch>")
        return True

    def data_received(self, data: str, datatype: asyncssh.DataType) -> None:
        _ = datatype
        self._buf += data
        while "\n" in self._buf:
            line, self._buf = self._buf.split("\n", 1)
            cmd = line.strip()
            self._handle_line(cmd)

    def _handle_line(self, cmd: str) -> None:
        assert self._chan is not None
        log = self._state.setdefault("commands", [])
        assert isinstance(log, list)
        log.append(cmd)

        if self._state.get("inject_error_on") and str(self._state["inject_error_on"]) in cmd:
            self._chan.write("\r\n% Invalid input detected at '^' marker.\r\nSwitch(config)#")
            return

        if self._awaiting_enable_pw:
            self._awaiting_enable_pw = False
            if cmd == self._state.get("enable_secret"):
                self._mode = "priv_exec"
                self._chan.write("\r\nSwitch#")
            else:
                self._chan.write("\r\n% Bad secrets\r\nAuthorization failed\r\nSwitch>")
            return

        if self._awaiting_confirm:
            self._awaiting_confirm = False
            self._state["nvram_saved"] = True
            self._chan.write("\r\n[OK]\r\nSwitch#")
            return

        if cmd == "enable" and self._mode == "user_exec":
            if self._state.get("enable_secret"):
                self._awaiting_enable_pw = True
                self._chan.write("\r\nPassword: ")
            else:
                self._mode = "priv_exec"
                self._chan.write("\r\nSwitch#")
            return

        if cmd == "configure terminal" and self._mode == "priv_exec":
            self._mode = "config"
            self._chan.write("\r\nEnter configuration commands, one per line.\r\nSwitch(config)#")
            return

        if cmd.startswith("username ") and " secret " in cmd and self._mode == "config":
            new_pw = cmd.split(" secret ", 1)[1].strip()
            self._state["pending_password"] = new_pw
            self._chan.write("\r\nSwitch(config)#")
            return

        if cmd == "end" and self._mode == "config":
            self._mode = "priv_exec"
            self._chan.write("\r\nSwitch#")
            return

        if cmd == "write memory" and self._mode == "priv_exec":
            self._awaiting_confirm = True
            self._chan.write(
                "\r\nBuilding configuration...\r\nDestination filename [startup-config]? [confirm]"
            )
            return

        if cmd == "exit":
            if self._state.get("pending_password"):
                self._state["password"] = self._state["pending_password"]
            self._chan.exit(0)
            return

        self._chan.write("\r\n% Incomplete command.\r\nSwitch>")


async def test_network_switch_expect_enable_confirm_and_error_rejection(capsys) -> None:
    """P1-1/P1-4: Switch driver handles > enable, [confirm], and rejects CLI errors cleanly."""
    state: dict[str, object] = {
        "password": "OldSwitch!2026",
        "enable_secret": "EnableSecret!99",
        "nvram_saved": False,
        "commands": [],
    }
    host_pem = NativeSSHGateway._generate_ephemeral_host_key()
    _, fp = compute_ed25519_metadata(host_pem)

    srv = await asyncssh.create_server(
        lambda: _InteractiveSwitchSSHServer(state),
        "127.0.0.1",
        0,
        server_host_keys=[asyncssh.import_private_key(host_pem)],
    )
    port = int(srv.sockets[0].getsockname()[1])

    crypto = EnvelopeCrypto(generate_master_key())
    vault = VaultAccountStore(backend=LocalEnvelopeVault(crypto))
    acc = await vault.upsert_account(
        AccountRecordIn(
            asset_id="ast:ie-4000",
            username="netops",
            secret="OldSwitch!2026",
            privileged=True,
        )
    )

    try:
        driver = NetworkSwitchSSHRotationDriver(
            vault_store=vault,
            address=f"127.0.0.1:{port}",
            vendor="cisco_ie",
            ssh_host_key_fingerprint=fp,
            rotation_meta={"enable_secret": "EnableSecret!99"},
            production_mode=True,
        )
        res = await driver.rotate(acc, "NextSwitch!2026")
        assert res["verified"] is True
        assert state["nvram_saved"] is True
        assert await vault.reveal_secret(acc.id) == "NextSwitch!2026"
        assert "NextSwitch!2026" not in capsys.readouterr().err

        # Simulate switch returning '% Invalid input' -> must reject & keep vault secret intact
        state["inject_error_on"] = "username netops"
        bad_driver = NetworkSwitchSSHRotationDriver(
            vault_store=vault,
            address=f"127.0.0.1:{port}",
            vendor="cisco_ie",
            ssh_host_key_fingerprint=fp,
            rotation_meta={"enable_secret": "EnableSecret!99"},
            production_mode=True,
        )
        with pytest.raises(RuntimeError, match="Switch rotation rejected"):
            await bad_driver.rotate(acc, "ShouldNotCommit!99")
        assert await vault.reveal_secret(acc.id) == "NextSwitch!2026"
        err_text = capsys.readouterr().err
        assert "ShouldNotCommit!99" not in err_text
    finally:
        srv.close()
        await srv.wait_closed()


async def test_mssql_rotation_driver_validation_alter_login_and_tls() -> None:
    """P1-1/P1-4: MSSQL driver validates identifiers, uses ALTER LOGIN, and enforces strict TLS."""
    crypto = EnvelopeCrypto(generate_master_key())
    vault = VaultAccountStore(backend=LocalEnvelopeVault(crypto))

    for bad_user in ("bad]login", "bad'user", "bad;DROP", "", "a" * 129):
        bad_acc = AccountRecordIn(asset_id="ast:ms-1", username=bad_user or "x", secret="Old!1")
        rec = await vault.upsert_account(bad_acc)
        if bad_user == "":
            rec = rec.model_copy(update={"username": ""})
        drv = MSSQLRotationDriver(vault_store=vault, address="10.0.0.5:1433")
        with pytest.raises(ValueError, match="Invalid MSSQL login identifier"):
            await drv.rotate(rec, "NewMS!2026")

    ok_acc = await vault.upsert_account(
        AccountRecordIn(
            asset_id="ast:ms-tls",
            username=r"CORP\svc_sql-01",
            secret="OldMS!2026",
            privileged=True,
        )
    )
    drv = MSSQLRotationDriver(
        vault_store=vault,
        address="sql.corp.local:1433",
        verify_ssl=True,
        production_mode=True,
    )
    assert drv.encryption_mode == "strict"

    executed_sql: list[str] = []
    fake_cur = MagicMock()
    fake_cur.execute = MagicMock(side_effect=lambda q, *a: executed_sql.append(q))
    fake_cur.__enter__ = MagicMock(return_value=fake_cur)
    fake_cur.__exit__ = MagicMock(return_value=False)
    fake_ms_conn = MagicMock()
    fake_ms_conn.cursor = MagicMock(return_value=fake_cur)
    fake_ms_conn.__enter__ = MagicMock(return_value=fake_ms_conn)
    fake_ms_conn.__exit__ = MagicMock(return_value=False)
    connect_mock = MagicMock(return_value=fake_ms_conn)
    fake_pytds = SimpleNamespace(connect=connect_mock)

    with patch.dict(sys.modules, {"pytds": fake_pytds}):
        meta = await drv.rotate(ok_acc, "Pa'ssword!2026")

    assert meta["verified"] is True
    assert meta["encryption_mode"] == "strict"
    assert any(
        "ALTER LOGIN [CORP\\svc_sql-01] WITH PASSWORD = 'Pa''ssword!2026'" in q
        for q in executed_sql
    )
    assert connect_mock.call_args.kwargs["validate_host"] is True
    assert connect_mock.call_args.kwargs["enc_login_only"] is False


async def test_pi_web_api_search_then_streamsets_and_retry_fallback(capsys) -> None:
    """P1-2: PI Web API maps queries to search/query + streamsets/value by webId with retry."""
    calls: list[tuple[str, object]] = []

    search_resp = MagicMock()
    search_resp.raise_for_status = MagicMock()
    search_resp.json = MagicMock(
        return_value={
            "Items": [
                {"Name": "BUS1.FREQ_HZ", "WebId": "F1DP-BUS1"},
                {"Name": "RELAY52A.STATE", "WebId": "F1DP-52A"},
            ]
        }
    )

    stream_resp = MagicMock()
    stream_resp.raise_for_status = MagicMock()
    stream_resp.json = MagicMock(
        return_value={
            "Items": [
                {
                    "Name": "BUS1.FREQ_HZ",
                    "WebId": "F1DP-BUS1",
                    "Value": {"Timestamp": "2026-12-01T12:00:00Z", "Value": 60.02, "Good": True},
                },
            ]
        }
    )

    async def _fake_get(url: str, *, params=None, headers=None):
        _ = headers
        calls.append((url, params))
        if len(calls) == 1:
            raise RuntimeError("transient network blip")
        if url.endswith("/piwebapi/search/query"):
            return search_resp
        return stream_resp

    fake_http = AsyncMock()
    fake_http.__aenter__ = AsyncMock(return_value=fake_http)
    fake_http.__aexit__ = AsyncMock(return_value=False)
    fake_http.get = AsyncMock(side_effect=_fake_get)

    connector = PIWebAPIHistorianConnector(verify_ssl=True)
    with patch("onepam.gateways.historian_connectors.httpx.AsyncClient", return_value=fake_http):
        cols, rows = await connector.execute_readonly(
            base_url="https://pi.ot.internal",
            auth_secret="pi-token",
            sql="SELECT * FROM tags WHERE tag LIKE 'BUS1%'",
            max_rows=50,
        )

    assert "Value" in cols and "Name" in cols
    assert rows[0]["Name"] == "BUS1.FREQ_HZ"
    assert rows[0]["Value"] == 60.02
    assert any(u.endswith("/piwebapi/search/query") for u, _ in calls)
    assert any(
        u.endswith("/piwebapi/streamsets/value") and ("webId", "F1DP-BUS1") in (p or [])
        for u, p in calls
    )


async def test_historian_outer_row_bounding_pg_and_mssql_cte() -> None:
    """P1-2: Outer row limits wrap PG & MSSQL SELECT/WITH queries without breaking CTEs."""
    pg_select = bound_readonly_sql("SELECT tag, val FROM tags", dialect="postgres", max_rows=25)
    assert pg_select == "SELECT * FROM (SELECT tag, val FROM tags) AS _airlock_q LIMIT 25"

    pg_cte = bound_readonly_sql(
        "WITH latest AS (SELECT tag, val FROM tags) SELECT * FROM latest",
        dialect="postgres",
        max_rows=40,
    )
    assert pg_cte.startswith("SELECT * FROM (WITH latest AS")
    assert pg_cte.endswith(") AS _airlock_q LIMIT 40")

    pg_explain = bound_readonly_sql("EXPLAIN SELECT 1", dialect="postgres", max_rows=10)
    assert pg_explain == "EXPLAIN SELECT 1"

    ms_select = bound_readonly_sql(
        "SELECT TagName, Value FROM History", dialect="mssql", max_rows=15
    )
    assert ms_select == "SELECT TOP (15) * FROM (SELECT TagName, Value FROM History) AS _airlock_q"

    ms_cte = bound_readonly_sql(
        "WITH h AS (SELECT TagName, Value FROM History) "
        "SELECT TagName, Value FROM h ORDER BY TagName",
        dialect="mssql",
        max_rows=15,
    )
    assert ms_cte.startswith("WITH h AS (SELECT TagName, Value FROM History) SELECT TOP (15)")
    assert "FROM (WITH" not in ms_cte

    # Verify MSSQLHistorianConnector sends bounded SQL and SET ROWCOUNT
    executed: list[str] = []
    fake_cur = MagicMock()
    fake_cur.description = [("TagName",), ("Value",)]
    fake_cur.fetchall = MagicMock(return_value=[("BUS1", 60.0)])
    fake_cur.execute = MagicMock(side_effect=lambda q: executed.append(q))
    fake_cur.__enter__ = MagicMock(return_value=fake_cur)
    fake_cur.__exit__ = MagicMock(return_value=False)
    fake_conn = MagicMock()
    fake_conn.cursor = MagicMock(return_value=fake_cur)
    fake_conn.__enter__ = MagicMock(return_value=fake_conn)
    fake_conn.__exit__ = MagicMock(return_value=False)
    fake_pytds = SimpleNamespace(connect=MagicMock(return_value=fake_conn))

    ms_conn = MSSQLHistorianConnector()
    with patch.dict(sys.modules, {"pytds": fake_pytds}):
        await ms_conn.execute_readonly(
            host="10.0.0.10",
            username="sa",
            password="pw",
            sql="SELECT TagName, Value FROM History",
            max_rows=12,
        )
    assert any("SET ROWCOUNT 12" in q for q in executed)
    assert any("SELECT TOP (12) * FROM (SELECT TagName, Value FROM History)" in q for q in executed)

    # Verify HistorianQueryProxy passes max_rows through to PG connector
    assets = AssetStore()
    await assets.create_asset(
        AssetOut(
            id="ast:pg-bound",
            node_id="node-ot",
            name="PG Historian",
            address="10.0.0.11:5432",
            zone="ot-scada",
            gateway="airlock-historian-proxy",
            protocols=["PostgreSQL"],
            platform="PostgreSQL",
            criticality=90,
            historian_engine="postgres",
        )
    )
    tx_cm = AsyncMock()
    tx_cm.__aenter__ = AsyncMock(return_value=None)
    tx_cm.__aexit__ = AsyncMock(return_value=False)
    pg_fake_conn = MagicMock()
    pg_fake_conn.transaction = MagicMock(return_value=tx_cm)
    pg_fake_conn.fetch = AsyncMock(return_value=[{"x": 1}])
    pg_fake_conn.close = AsyncMock()

    proxy = HistorianQueryProxy(asset_store=assets, sandbox_fallback_enabled=False)
    with patch(
        "onepam.gateways.historian_connectors.asyncpg.connect",
        new=AsyncMock(return_value=pg_fake_conn),
    ):
        await proxy.execute(
            asset_id="ast:pg-bound",
            sql="SELECT x FROM t",
            max_rows=33,
            external_dsn="postgresql://u:p@10.0.0.11:5432/h",
        )
    fetched_sql = pg_fake_conn.fetch.call_args.args[0]
    assert fetched_sql == "SELECT * FROM (SELECT x FROM t) AS _airlock_q LIMIT 33"


def test_ha_standby_bootstrap_and_keepalived_hooks() -> None:
    """P1-3: Compose HA standby bootstraps via pg_basebackup and keepalived wires VRRP hooks."""
    repo_root = Path(__file__).resolve().parents[2]
    compose_ha = (repo_root / "docker" / "docker-compose.ha.yml").read_text(encoding="utf-8")
    assert "PG_VERSION" in compose_ha
    assert "pg_basebackup" in compose_ha
    assert "-R" in compose_ha

    keepalived = (repo_root / "docker" / "keepalived" / "keepalived.conf.template").read_text(
        encoding="utf-8"
    )
    assert "vrrp_script" in keepalived
    assert "notify_master" in keepalived
    assert "ha_promote.sh" in keepalived

    promote_sh = (repo_root / "scripts" / "ha_promote.sh").read_text(encoding="utf-8")
    assert "onepam-db-standby" in promote_sh
    assert "SHOW data_directory" in promote_sh
    assert "/var/lib/postgresql/18/docker" in promote_sh
    assert "--check" in promote_sh
    assert "--notify-master" in promote_sh


class _TargetSFTPImpl(asyncssh.SFTPServer):
    """In-memory upstream SFTP server supporting upload and download."""

    def __init__(self, chan: asyncssh.SSHServerChannel[bytes], files: dict[str, bytes]) -> None:
        super().__init__(chan)
        self._files = files

    async def open(self, path: bytes, pflags: int, attrs: asyncssh.SFTPAttrs):
        _ = attrs
        name = path.decode("utf-8", errors="replace")
        is_write = bool(pflags & (asyncssh.FXF_WRITE | asyncssh.FXF_CREAT | asyncssh.FXF_TRUNC))
        if is_write:
            return SimpleNamespace(name=name, is_write=True, buf=bytearray())
        if name not in self._files:
            raise asyncssh.SFTPNoSuchFile(name)
        return SimpleNamespace(name=name, is_write=False, buf=bytearray(self._files[name]))

    async def read(self, file_obj, offset: int, size: int) -> bytes:
        return bytes(file_obj.buf[offset : offset + size])

    async def write(self, file_obj, offset: int, data: bytes) -> int:
        end = offset + len(data)
        if end > len(file_obj.buf):
            file_obj.buf.extend(b"\x00" * (end - len(file_obj.buf)))
        file_obj.buf[offset:end] = data
        return len(data)

    async def close(self, file_obj) -> None:
        if file_obj.is_write:
            self._files[file_obj.name] = bytes(file_obj.buf)

    async def stat(self, path: bytes) -> asyncssh.SFTPAttrs:
        name = path.decode("utf-8", errors="replace")
        if name in self._files:
            return asyncssh.SFTPAttrs(size=len(self._files[name]), permissions=0o100644)
        raise asyncssh.SFTPNoSuchFile(name)

    async def fstat(self, file_obj) -> asyncssh.SFTPAttrs:
        return asyncssh.SFTPAttrs(size=len(file_obj.buf), permissions=0o100644)

    async def realpath(self, path: bytes) -> bytes:
        return path


class _UpstreamSSHWithSFTPPty(asyncssh.SSHServer):
    """Real asyncssh target server supporting interactive PTY and SFTP subsystem."""

    def __init__(self, files: dict[str, bytes], state: dict[str, object]) -> None:
        self._files = files
        self._state = state

    def begin_auth(self, username: str) -> bool:
        return True

    def password_auth_supported(self) -> bool:
        return True

    def validate_password(self, username: str, password: str) -> bool:
        return username == "rtac-ops" and password == "TargetSecret!2026"

    def session_requested(self) -> asyncssh.SSHServerSession[str]:
        return _UpstreamInteractiveSession(self._state)


class _UpstreamInteractiveSession(asyncssh.SSHServerSession[str]):
    """Interactive PTY target session tracking raw keystrokes & executed lines."""

    def __init__(self, state: dict[str, object]) -> None:
        self._state = state
        self._chan: asyncssh.SSHServerChannel[str] | None = None
        self._line = ""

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
            self._chan.write("rtac$ ")
        return True

    def data_received(self, data: str, datatype: asyncssh.DataType) -> None:
        _ = datatype
        assert self._chan is not None
        raw_log = self._state.setdefault("raw_chunks", [])
        assert isinstance(raw_log, list)
        raw_log.append(data)

        for ch in data:
            if ch == "\x03":
                self._line = ""
                self._chan.write("^C\r\nrtac$ ")
            elif ch == "\x15":
                self._line = ""
            elif ch in ("\x7f", "\x08"):
                self._line = self._line[:-1]
            elif ch in ("\r", "\n"):
                cmd = self._line.strip()
                self._line = ""
                if cmd:
                    ran = self._state.setdefault("executed", [])
                    assert isinstance(ran, list)
                    ran.append(cmd)
                if cmd == "pwd":
                    self._chan.write("\r\n/var/rtac/sub1\r\nrtac$ ")
                elif cmd == "exit":
                    self._chan.exit(0)
                    return
                else:
                    self._chan.write(f"\r\nok:{cmd}\r\nrtac$ ")
            else:
                self._line += ch


async def test_native_ssh_gateway_dynamic_upstream_sftp_download_and_acl(tmp_path: Path) -> None:
    """P2-1: Dynamic upstream SFTP supports download, upload quarantine, and FileTransferACL."""
    upstream_files: dict[str, bytes] = {"/telemetry.csv": b"bus1,60.01\n"}
    upstream_state: dict[str, object] = {}
    target_pem = NativeSSHGateway._generate_ephemeral_host_key()
    _, target_fp = compute_ed25519_metadata(target_pem)
    target_srv = await asyncssh.create_server(
        lambda: _UpstreamSSHWithSFTPPty(upstream_files, upstream_state),
        "127.0.0.1",
        0,
        server_host_keys=[asyncssh.import_private_key(target_pem)],
        sftp_factory=lambda chan: _TargetSFTPImpl(chan, upstream_files),
    )
    target_port = int(target_srv.sockets[0].getsockname()[1])

    crypto = EnvelopeCrypto(generate_master_key())
    auth_store = AuthStore(crypto=crypto)
    await auth_store.ensure_schema_and_seed(
        bootstrap_username="admin",
        bootstrap_password="StrongAdmin!2026",
    )
    assets = AssetStore()
    await assets.create_asset(
        AssetOut(
            id="ast:rtac-sftp",
            node_id="node-eu-prod",
            name="EU Prod SFTP Host",
            address=f"127.0.0.1:{target_port}",
            zone="eu-prod",
            gateway="airlock-native-gw",
            protocols=["SSH/SFTP"],
            platform="Linux",
            criticality=80,
            ssh_host_key_fingerprint=target_fp,
        )
    )
    vault = VaultAccountStore(backend=LocalEnvelopeVault(crypto))
    await vault.upsert_account(
        AccountRecordIn(
            asset_id="ast:rtac-sftp",
            username="rtac-ops",
            secret="TargetSecret!2026",
            privileged=True,
        )
    )
    policy_store = PolicyStore()
    await policy_store.upsert_file_acl(
        FileTransferACL(
            id="file-eu-1mb",
            name="EU 1MB Cap",
            zone="eu-prod",
            allow_upload=True,
            allow_download=True,
            max_file_mb=1,
        )
    )
    storage = StorageService(root_dir=str(tmp_path / "storage"), crypto=crypto)
    host_keys = HostKeyStore(crypto=crypto, storage_dir=str(tmp_path / "keys"))

    gw = NativeSSHGateway(
        host="127.0.0.1",
        port=0,
        default_zone="eu-prod",
        auth_store=auth_store,
        asset_store=assets,
        vault_store=vault,
        policy_store=policy_store,
        storage_service=storage,
        host_key_store=host_keys,
        sandbox_fallback_enabled=False,
    )
    gw_port = await gw.start()
    try:
        async with asyncssh.connect(
            "127.0.0.1",
            port=gw_port,
            username="admin@ast:rtac-sftp",
            password="StrongAdmin!2026",
            known_hosts=None,
        ) as conn:
            assert any(
                ctx == ("admin", "ast:rtac-sftp", "eu-prod", "SystemAdmin")
                for ctx in gw._conn_contexts.values()
            )
            async with conn.start_sftp_client() as sftp:
                # Download from upstream SFTP succeeds
                async with sftp.open("/telemetry.csv", "rb") as dl:
                    downloaded = await dl.read()
                assert downloaded == b"bus1,60.01\n"

                # Upload is quarantined AND forwarded upstream
                async with sftp.open("/config.cid", "wb") as ul:
                    await ul.write(b"<SCL>ok</SCL>")
                assert upstream_files.get("/config.cid") == b"<SCL>ok</SCL>"
                assert any("quarantine/" in f.object_key for f in storage.list_files())

                # Exceeding FileTransferACL max_file_mb=1 is rejected
                with pytest.raises(asyncssh.SFTPPermissionDenied):
                    async with sftp.open("/too_big.bin", "wb") as big:
                        await big.write(b"x" * (1024 * 1024 + 10))

        # Disable download via FileTransferACL -> download denied
        await policy_store.upsert_file_acl(
            FileTransferACL(
                id="file-eu-1mb",
                name="EU No Download",
                zone="eu-prod",
                allow_upload=True,
                allow_download=False,
                max_file_mb=1,
            )
        )
        async with asyncssh.connect(
            "127.0.0.1",
            port=gw_port,
            username="admin@ast:rtac-sftp",
            password="StrongAdmin!2026",
            known_hosts=None,
        ) as conn:
            async with conn.start_sftp_client() as sftp:
                with pytest.raises(asyncssh.SFTPPermissionDenied):
                    await sftp.open("/telemetry.csv", "rb")
    finally:
        await gw.stop()
        target_srv.close()
        await target_srv.wait_closed()


async def test_native_ssh_gateway_cast_recording_search_ingest_and_observe_audit(
    tmp_path: Path,
) -> None:
    """P2-2: NativeSSHGateway records Asciinema .cast, ingests SearchStore & emits OBSERVE."""
    crypto = EnvelopeCrypto(generate_master_key())
    auth_store = AuthStore(crypto=crypto)
    await auth_store.ensure_schema_and_seed(
        bootstrap_username="admin",
        bootstrap_password="StrongAdmin!2026",
    )
    storage = StorageService(root_dir=str(tmp_path / "storage"), crypto=crypto)
    host_keys = HostKeyStore(crypto=crypto, storage_dir=str(tmp_path / "keys"))
    mock_search = MagicMock()
    mock_search.ingest_session = AsyncMock(return_value=None)
    audit_events: list[tuple[str, str, str, dict[str, object]]] = []

    async def _audit(actor: str, zone: str, action: str, payload: dict[str, object]) -> None:
        audit_events.append((actor, zone, action, payload))

    gw = NativeSSHGateway(
        host="127.0.0.1",
        port=0,
        default_zone="eu-prod",
        auth_store=auth_store,
        storage_service=storage,
        host_key_store=host_keys,
        search_store=mock_search,
        audit_callback=_audit,
        sandbox_fallback_enabled=True,
    )
    port = await gw.start()
    try:
        async with asyncssh.connect(
            "127.0.0.1",
            port=port,
            username="admin",
            password="StrongAdmin!2026",
            known_hosts=None,
        ) as conn:
            res = await conn.run("whoami", check=False)
            assert res.exit_status == 0

        cast_files = [f for f in storage.list_files() if f.object_key.startswith("recordings/")]
        assert len(cast_files) == 1
        cast_key = cast_files[0].object_key
        assert cast_key.endswith(".cast")
        raw_cast = (await storage.get_bytes_async(cast_key)).decode("utf-8")
        lines = [json.loads(line) for line in raw_cast.strip().splitlines()]
        assert lines[0]["version"] == 2
        assert any(frame[1] == "o" and "whoami" in frame[2] for frame in lines[1:])

        assert any(action == "NATIVE_SSH_OBSERVE" for _, _, action, _ in audit_events)
        mock_search.ingest_session.assert_awaited_once()
        ingested = mock_search.ingest_session.call_args.args[0]
        assert ingested.operator == "admin"
        assert ingested.recording_uri.endswith(".cast")
        assert ingested.events[0].content == "whoami"
    finally:
        await gw.stop()


async def test_native_ssh_gateway_ssh_ca_cert_auth_and_rogue_ca_rejection(tmp_path: Path) -> None:
    """P2-3: NativeSSHGateway verifies OpenSSH user certs against SSHCAIssuer + RBAC/JIT."""
    crypto = EnvelopeCrypto(generate_master_key())
    auth_store = AuthStore(crypto=crypto)
    await auth_store.ensure_schema_and_seed(
        bootstrap_username="admin",
        bootstrap_password="StrongAdmin!2026",
    )
    host_keys = HostKeyStore(crypto=crypto, storage_dir=str(tmp_path / "keys"))
    trusted_ca = SSHCAIssuer(host_key_store=host_keys)
    await trusted_ca.ensure_loaded()
    rogue_ca = SSHCAIssuer()

    assets = AssetStore()
    await assets.create_asset(
        AssetOut(
            id="ast:cert-target",
            node_id="node-eu-prod",
            name="EU Cert Target",
            address="127.0.0.1:22",
            zone="eu-prod",
            gateway="airlock-native-gw",
            protocols=["SSH"],
            platform="Linux",
            criticality=70,
        )
    )
    policy_store = PolicyStore()
    await policy_store.upsert_asset_permission(
        AssetPermissionRule(
            id="perm-admin-eu",
            subject="SystemAdmin",
            ltree_prefix="eigenia",
            asset_id="*",
            actions=["connect"],
        )
    )

    gw = NativeSSHGateway(
        host="127.0.0.1",
        port=0,
        default_zone="eu-prod",
        auth_store=auth_store,
        asset_store=assets,
        policy_store=policy_store,
        ssh_ca=trusted_ca,
        host_key_store=host_keys,
        sandbox_fallback_enabled=True,
    )
    port = await gw.start()
    try:
        good_cert_info = trusted_ca.sign_ephemeral_certificate(
            username="admin",
            asset_id="ast:cert-target",
            principal="admin",
            ttl_seconds=300,
        )
        good_priv = asyncssh.import_private_key(str(good_cert_info["ephemeral_private_key_pem"]))
        good_cert = asyncssh.import_certificate(str(good_cert_info["certificate"]))

        async with asyncssh.connect(
            "127.0.0.1",
            port=port,
            username="admin@ast:cert-target",
            client_keys=[(good_priv, good_cert)],
            known_hosts=None,
        ) as conn:
            res = await conn.run("uptime", check=False)
            assert res.exit_status == 0

        # Rogue CA cert must be rejected
        rogue_cert_info = rogue_ca.sign_ephemeral_certificate(
            username="admin",
            asset_id="ast:cert-target",
            principal="admin",
            ttl_seconds=300,
        )
        rogue_priv = asyncssh.import_private_key(str(rogue_cert_info["ephemeral_private_key_pem"]))
        rogue_cert = asyncssh.import_certificate(str(rogue_cert_info["certificate"]))
        with pytest.raises(asyncssh.PermissionDenied):
            await asyncssh.connect(
                "127.0.0.1",
                port=port,
                username="admin@ast:cert-target",
                client_keys=[(rogue_priv, rogue_cert)],
                known_hosts=None,
            )

        # Asset scope mismatch must be rejected
        wrong_asset_info = trusted_ca.sign_ephemeral_certificate(
            username="admin",
            asset_id="ast:other-asset",
            principal="admin",
            ttl_seconds=300,
        )
        wrong_priv = asyncssh.import_private_key(str(wrong_asset_info["ephemeral_private_key_pem"]))
        wrong_cert = asyncssh.import_certificate(str(wrong_asset_info["certificate"]))
        with pytest.raises(asyncssh.PermissionDenied):
            await asyncssh.connect(
                "127.0.0.1",
                port=port,
                username="admin@ast:cert-target",
                client_keys=[(wrong_priv, wrong_cert)],
                known_hosts=None,
            )
    finally:
        await gw.stop()


async def test_native_ssh_gateway_interactive_pty_ansi_csi_backspace_and_sentinel(
    tmp_path: Path,
) -> None:
    """P2-4: Interactive PTY streams char-by-char, passes CSI/Ctrl+C, handles BS & Sentinel."""
    upstream_files: dict[str, bytes] = {}
    upstream_state: dict[str, object] = {}
    target_pem = NativeSSHGateway._generate_ephemeral_host_key()
    _, target_fp = compute_ed25519_metadata(target_pem)
    target_srv = await asyncssh.create_server(
        lambda: _UpstreamSSHWithSFTPPty(upstream_files, upstream_state),
        "127.0.0.1",
        0,
        server_host_keys=[asyncssh.import_private_key(target_pem)],
        line_editor=False,
    )
    target_port = int(target_srv.sockets[0].getsockname()[1])

    crypto = EnvelopeCrypto(generate_master_key())
    auth_store = AuthStore(crypto=crypto)
    await auth_store.ensure_schema_and_seed(
        bootstrap_username="admin",
        bootstrap_password="StrongAdmin!2026",
    )
    assets = AssetStore()
    await assets.create_asset(
        AssetOut(
            id="ast:pty-rtac",
            node_id="node-ot-scada",
            name="PTY RTAC",
            address=f"127.0.0.1:{target_port}",
            zone="ot-scada",
            gateway="airlock-native-gw",
            protocols=["SSH"],
            platform="Linux",
            criticality=95,
            ssh_host_key_fingerprint=target_fp,
        )
    )
    vault = VaultAccountStore(backend=LocalEnvelopeVault(crypto))
    await vault.upsert_account(
        AccountRecordIn(
            asset_id="ast:pty-rtac",
            username="rtac-ops",
            secret="TargetSecret!2026",
            privileged=True,
        )
    )
    storage = StorageService(root_dir=str(tmp_path / "storage"), crypto=crypto)
    host_keys = HostKeyStore(crypto=crypto, storage_dir=str(tmp_path / "keys"))

    gw = NativeSSHGateway(
        host="127.0.0.1",
        port=0,
        default_zone="ot-scada",
        auth_store=auth_store,
        asset_store=assets,
        vault_store=vault,
        storage_service=storage,
        host_key_store=host_keys,
        sandbox_fallback_enabled=False,
    )
    gw_port = await gw.start()
    try:
        async with asyncssh.connect(
            "127.0.0.1",
            port=gw_port,
            username="admin@ast:pty-rtac",
            password="StrongAdmin!2026",
            known_hosts=None,
        ) as conn:
            proc = await conn.create_process(term_type="xterm-256color")
            # Send CSI Up Arrow + Ctrl+C -> passes through immediately without breaking buffer
            proc.stdin.write("\x1b[A\x03")
            await proc.stdin.drain()
            await asyncio.sleep(0.15)

            # Type "pwdd\x7f\r" -> backspace repairs shadow buffer to "pwd"
            for ch in "pwdd\x7f\r":
                proc.stdin.write(ch)
                await proc.stdin.drain()
                await asyncio.sleep(0.02)

            # Collect output until /var/rtac/sub1 appears
            buf = ""
            for _ in range(20):
                try:
                    chunk = await asyncio.wait_for(proc.stdout.read(4096), timeout=0.2)
                    buf += chunk
                    if "/var/rtac/sub1" in buf:
                        break
                except TimeoutError:
                    continue
            assert "/var/rtac/sub1" in buf

            # Send dangerous command -> Sentinel blocks BEFORE \r reaches upstream
            proc.stdin.write("rm -rf /\r")
            await proc.stdin.drain()
            blocked_buf = ""
            for _ in range(20):
                try:
                    chunk = await asyncio.wait_for(proc.stdout.read(4096), timeout=0.2)
                    blocked_buf += chunk
                    if "DUAL_WARNING" in blocked_buf:
                        break
                except TimeoutError:
                    continue
            assert "DUAL_WARNING" in blocked_buf

            proc.stdin.write("exit\r")
            await proc.stdin.drain()
            await asyncio.wait_for(proc.wait(), timeout=3.0)

        executed = upstream_state.get("executed", [])
        assert "pwd" in executed
        assert not any("rm -rf" in str(item) for item in executed)
        raw_chunks = "".join(str(c) for c in upstream_state.get("raw_chunks", []))
        assert "\x1b[A" in raw_chunks
        assert "\x03" in raw_chunks
        assert "\x15" in raw_chunks
    finally:
        await gw.stop()
        target_srv.close()
        await target_srv.wait_closed()


async def test_oidc_client_uses_joserfc_without_authlib_warnings() -> None:
    """P2-5: LiveOIDCAuthenticator uses joserfc with zero AuthlibDeprecationWarning."""
    import onepam.auth.oidc_client as oidc_mod

    assert "authlib" not in Path(oidc_mod.__file__).read_text(encoding="utf-8")

    rsa_key = RSAKey.generate_key(2048, parameters={"kid": "kid-v22"})
    pub_jwk = rsa_key.as_dict(private=False)
    valid_tok = jwt.encode(
        {"alg": "RS256", "kid": "kid-v22"},
        {
            "sub": "sre-alice",
            "email": "alice@eigenia.eu",
            "groups": ["Airlock-Admins"],
            "iss": "https://idp.eigenia.eu",
            "aud": "eigenia-airlock-sp",
            "exp": int(time.time()) + 300,
        },
        rsa_key,
    )
    expired_tok = jwt.encode(
        {"alg": "RS256", "kid": "kid-v22"},
        {
            "sub": "sre-alice",
            "iss": "https://idp.eigenia.eu",
            "aud": "eigenia-airlock-sp",
            "exp": int(time.time()) - 60,
        },
        rsa_key,
    )

    cfg = AuthProviderConfig(
        id="idp-oidc",
        name="Entra",
        kind="oidc",
        endpoint="https://idp.eigenia.eu",
        client_id="eigenia-airlock-sp",
        group_role_map={"Airlock-Admins": "SystemAdmin"},
        token_endpoint="https://idp.eigenia.eu/token",
        jwks_uri="https://idp.eigenia.eu/jwks",
        issuer="https://idp.eigenia.eu",
    )
    auth = LiveOIDCAuthenticator(cfg, redirect_uri="https://airlock.eigenia.eu/callback")

    def _mock_http(tok: str):
        fake_http = MagicMock()
        fake_http.__aenter__ = AsyncMock(return_value=fake_http)
        fake_http.__aexit__ = AsyncMock(return_value=False)
        fake_http.post = AsyncMock(
            return_value=SimpleNamespace(
                raise_for_status=lambda: None,
                json=lambda: {"id_token": tok},
            )
        )
        fake_http.get = AsyncMock(
            return_value=SimpleNamespace(
                raise_for_status=lambda: None,
                json=lambda: {"keys": [pub_jwk]},
            )
        )
        return fake_http

    with warnings.catch_warnings(record=True) as caught:
        warnings.simplefilter("always")
        with patch("onepam.auth.oidc_client.httpx.AsyncClient", return_value=_mock_http(valid_tok)):
            res = await auth.exchange_and_verify(code="c1", code_verifier="v" * 44)
        assert res.username == "alice@eigenia.eu"
        assert res.role == "SystemAdmin"

        with (
            patch(
                "onepam.auth.oidc_client.httpx.AsyncClient",
                return_value=_mock_http(expired_tok),
            ),
            pytest.raises(ExpiredTokenError),
        ):
            await auth.exchange_and_verify(code="c1", code_verifier="v" * 44)

    assert not any("AuthlibDeprecationWarning" in type(w.message).__name__ for w in caught)
