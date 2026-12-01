"""TDD tests for Milestone P3: live Linux SSH, AD LDAPS, OT switch & MSSQL rotation drivers."""

from __future__ import annotations

import sys
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import asyncssh
import pytest

from onepam.accounts.drivers import (
    ActiveDirectoryLDAPSRotationDriver,
    LinuxSSHRotationDriver,
    MSSQLRotationDriver,
    NetworkSwitchSSHRotationDriver,
    select_rotation_driver,
)
from onepam.accounts.vault import AccountRecordIn, LocalEnvelopeVault, VaultAccountStore
from onepam.assets.store import AssetOut
from onepam.core.config import generate_master_key
from onepam.core.crypto import EnvelopeCrypto
from onepam.gateways.ssh_host_keys import compute_ed25519_metadata
from onepam.gateways.ssh_server import NativeSSHGateway


class _FakeLinuxChpasswdServer(asyncssh.SSHServer):
    def __init__(self, state: dict[str, object]) -> None:
        self._state = state

    def begin_auth(self, username: str) -> bool:
        return True

    def password_auth_supported(self) -> bool:
        return True

    def validate_password(self, username: str, password: str) -> bool:
        expected = self._state["passwords"].get(username)  # type: ignore[index]
        return password == expected


async def test_linux_ssh_rotation_driver_real_asyncssh_chpasswd_and_verify() -> None:
    """Verify LinuxSSHRotationDriver rotates via stdin chpasswd and verifies login."""
    state: dict[str, object] = {
        "passwords": {"rtac-ops": "OldPass!2026"},
        "chpasswd_stdin": [],
        "fail_verify": False,
    }
    host_pem = NativeSSHGateway._generate_ephemeral_host_key()
    _, fp = compute_ed25519_metadata(host_pem)

    async def _proc_handler(proc: asyncssh.SSHServerProcess[str]) -> None:
        cmd = proc.command or ""
        if "chpasswd" in cmd:
            stdin_data = await proc.stdin.read()
            state["chpasswd_stdin"].append(stdin_data)  # type: ignore[attr-defined]
            user, new_pw = stdin_data.strip().split(":", 1)
            if not state["fail_verify"]:
                state["passwords"][user] = new_pw  # type: ignore[index]
            proc.exit(0)
            return
        proc.exit(0)

    srv = await asyncssh.create_server(
        lambda: _FakeLinuxChpasswdServer(state),
        "127.0.0.1",
        0,
        server_host_keys=[asyncssh.import_private_key(host_pem)],
        process_factory=_proc_handler,
    )
    port = int(srv.sockets[0].getsockname()[1])

    crypto = EnvelopeCrypto(generate_master_key())
    vault = VaultAccountStore(backend=LocalEnvelopeVault(crypto))
    acc = await vault.upsert_account(
        AccountRecordIn(
            asset_id="ast:rtac-1",
            username="rtac-ops",
            secret="OldPass!2026",
            privileged=True,
            auto_rotate_after_use=True,
        )
    )
    asset = AssetOut(
        id="ast:rtac-1",
        node_id="node-ot",
        name="RTAC Linux",
        address=f"127.0.0.1:{port}",
        zone="ot-scada",
        gateway="airlock-native-gw",
        protocols=["SSH/SFTP"],
        platform="Linux",
        criticality=95,
        ssh_host_key_fingerprint=fp,
        rotation_protocol="linux_ssh",
    )

    try:
        driver = select_rotation_driver(account=acc, vault_store=vault, asset=asset)
        assert isinstance(driver, LinuxSSHRotationDriver)

        # If target verification fails, vault secret MUST remain unchanged (OldPass!2026)
        state["fail_verify"] = True
        with pytest.raises(asyncssh.PermissionDenied):
            await driver.rotate(acc, "UnverifiedPass!999")
        assert await vault.reveal_secret(acc.id) == "OldPass!2026"

        # Successful two-phase rotation updates target and commits vault
        state["fail_verify"] = False
        meta = await driver.rotate(acc, "RotatedPass!2026")
        assert meta["verified"] is True
        assert await vault.reveal_secret(acc.id) == "RotatedPass!2026"
        assert any("rtac-ops:RotatedPass!2026" in item for item in state["chpasswd_stdin"])  # type: ignore[arg-type]
    finally:
        srv.close()
        await srv.wait_closed()


async def test_active_directory_ldaps_rotation_driver() -> None:
    """Verify AD driver refuses plaintext ldap:// and sends UTF-16LE unicodePwd over ldaps://."""
    crypto = EnvelopeCrypto(generate_master_key())
    vault = VaultAccountStore(backend=LocalEnvelopeVault(crypto))
    acc = await vault.upsert_account(
        AccountRecordIn(
            asset_id="ast:ad-hmi",
            username="scada_svc",
            secret="OldADPass!2026",
            privileged=True,
        )
    )

    bad_driver = ActiveDirectoryLDAPSRotationDriver(
        vault_store=vault,
        ldaps_url="ldap://dc01.corp.local:389",
        target_dn="CN=scada_svc,OU=ServiceAccounts,DC=corp,DC=local",
    )
    with pytest.raises(ValueError, match="ldaps://"):
        await bad_driver.rotate(acc, "NextAD!2026")

    good_asset = AssetOut(
        id="ast:ad-hmi",
        node_id="node-ot",
        name="SCADA HMI AD",
        address="dc01.corp.local:636",
        zone="ot-scada",
        gateway="rdp-gw",
        protocols=["RDP"],
        platform="Windows/AD",
        criticality=95,
        rotation_protocol="ad_ldaps",
        rotation_meta={
            "ldaps_url": "ldaps://dc01.corp.local:636",
            "target_dn": "CN=scada_svc,OU=ServiceAccounts,DC=corp,DC=local",
        },
    )
    driver = select_rotation_driver(account=acc, vault_store=vault, asset=good_asset)
    assert isinstance(driver, ActiveDirectoryLDAPSRotationDriver)

    mod_conn = MagicMock()
    mod_conn.modify = MagicMock(return_value=True)
    mod_conn.bound = True
    mod_conn.__enter__ = MagicMock(return_value=mod_conn)
    mod_conn.__exit__ = MagicMock(return_value=False)

    verify_conn = MagicMock()
    verify_conn.bound = True
    verify_conn.__enter__ = MagicMock(return_value=verify_conn)
    verify_conn.__exit__ = MagicMock(return_value=False)

    with (
        patch("onepam.accounts.drivers_targets.Server", return_value=MagicMock()),
        patch(
            "onepam.accounts.drivers_targets.Connection",
            side_effect=[mod_conn, verify_conn],
        ),
    ):
        meta = await driver.rotate(acc, "NextADPass!2026")

    assert meta["verified"] is True
    assert await vault.reveal_secret(acc.id) == "NextADPass!2026"
    mod_call = mod_conn.modify.call_args.args
    assert mod_call[0] == "CN=scada_svc,OU=ServiceAccounts,DC=corp,DC=local"
    assert mod_call[1]["unicodePwd"][0][1][0] == '"NextADPass!2026"'.encode("utf-16-le")


async def test_network_switch_and_mssql_rotation_drivers(capsys) -> None:
    """Verify switch CLI secret redaction, MSSQL driver, and explicit protocol fail-closed."""
    crypto = EnvelopeCrypto(generate_master_key())
    vault = VaultAccountStore(backend=LocalEnvelopeVault(crypto))
    sw_acc = await vault.upsert_account(
        AccountRecordIn(
            asset_id="ast:sw-1",
            username="netops",
            secret="OldSwitch!1",
            privileged=True,
        )
    )
    sw_asset = AssetOut(
        id="ast:sw-1",
        node_id="node-ot",
        name="Cisco IE-4000",
        address="172.30.1.254:22",
        zone="ot-substation",
        gateway="airlock-native-gw",
        protocols=["SSH"],
        platform="Cisco IOS-XE",
        criticality=90,
        rotation_protocol="network_ssh",
        rotation_meta={"vendor": "cisco_ie"},
    )
    sw_driver = select_rotation_driver(account=sw_acc, vault_store=vault, asset=sw_asset)
    assert isinstance(sw_driver, NetworkSwitchSSHRotationDriver)

    sent_lines: list[str] = []
    fake_stdin = MagicMock()
    fake_stdin.write = lambda txt: sent_lines.append(txt)
    fake_stdin.drain = MagicMock(return_value=None)
    fake_stdin.write_eof = MagicMock()

    async def _noop_wait():
        return None

    async def _noop_drain():
        return None

    fake_stdin.drain = _noop_drain
    fake_proc = MagicMock()
    fake_proc.stdin = fake_stdin
    fake_proc.wait = _noop_wait

    async def _create_process(**kwargs):
        _ = kwargs
        return fake_proc

    async def _wait_closed():
        return None

    fake_conn = MagicMock()
    fake_conn.create_process = _create_process
    fake_conn.close = MagicMock()
    fake_conn.wait_closed = _wait_closed

    async def _fake_ssh_connect(*args, **kwargs):
        _ = args, kwargs
        return fake_conn

    with patch("onepam.accounts.drivers_targets.asyncssh.connect", side_effect=_fake_ssh_connect):
        meta = await sw_driver.rotate(sw_acc, "SwitchNewSecret!99")

    assert meta["verified"] is True
    assert "SwitchNewSecret!99" not in str(meta)
    assert any("username netops privilege 15 secret SwitchNewSecret!99" in s for s in sent_lines)
    assert "SwitchNewSecret!99" not in capsys.readouterr().err

    ms_acc = await vault.upsert_account(
        AccountRecordIn(
            asset_id="ast:ms-1",
            username="sa_audit",
            secret="OldMS!1",
            privileged=True,
        )
    )
    ms_asset = AssetOut(
        id="ast:ms-1",
        node_id="node-eu-prod",
        name="ERP MSSQL",
        address="10.20.6.40:1433",
        zone="eu-prod",
        gateway="koko-eu-bastion",
        protocols=["MSSQL"],
        platform="MSSQL",
        criticality=90,
        rotation_protocol="mssql",
    )
    ms_driver = select_rotation_driver(account=ms_acc, vault_store=vault, asset=ms_asset)
    assert isinstance(ms_driver, MSSQLRotationDriver)

    fake_cur = MagicMock()
    fake_cur.__enter__ = MagicMock(return_value=fake_cur)
    fake_cur.__exit__ = MagicMock(return_value=False)
    fake_ms_conn = MagicMock()
    fake_ms_conn.cursor = MagicMock(return_value=fake_cur)
    fake_ms_conn.__enter__ = MagicMock(return_value=fake_ms_conn)
    fake_ms_conn.__exit__ = MagicMock(return_value=False)
    fake_pytds = SimpleNamespace(connect=MagicMock(return_value=fake_ms_conn))
    with patch.dict(sys.modules, {"pytds": fake_pytds}):
        ms_meta = await ms_driver.rotate(ms_acc, "NextMSSQL!2026")
    assert ms_meta["verified"] is True
    assert await vault.reveal_secret(ms_acc.id) == "NextMSSQL!2026"

    # Unknown explicit rotation_protocol fails closed
    bad_asset = ms_asset.model_copy(update={"rotation_protocol": "telnet_magic"})
    with pytest.raises(ValueError, match="Unsupported explicit rotation_protocol"):
        select_rotation_driver(account=ms_acc, vault_store=vault, asset=bad_asset)


def test_python_tds_bundled_and_importable() -> None:
    """Verify bundled MIT python-tds MSSQL driver imports cleanly on Python 3.14."""
    import pytds

    assert callable(getattr(pytds, "connect", None))
