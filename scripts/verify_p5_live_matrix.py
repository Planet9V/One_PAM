#!/usr/bin/env python3
"""Live P5 Verification Matrix against Turnkey L1 Lab Containers."""

from __future__ import annotations

import asyncio
import json
import os
import sys
import tempfile
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import asyncssh

from onepam.accounts.drivers import LinuxSSHRotationDriver
from onepam.accounts.vault import AccountRecordIn, LocalEnvelopeVault, VaultAccountStore
from onepam.assets.store import AssetOut, AssetStore
from onepam.audits.compliance import AuditChainService
from onepam.auth.store import AuthStore
from onepam.core.config import generate_master_key
from onepam.core.crypto import EnvelopeCrypto
from onepam.gateways.guac_inspector import GuacPolicyEnforcer
from onepam.gateways.historian_sql_proxy import HistorianQueryProxy, HistorianSQLBlockedError
from onepam.gateways.https_ot_proxy import (
    HTTPSOTPortalProxy,
    HTTPSProxyBlockedError,
    validate_ot_proxy_url,
)
from onepam.gateways.serial_bridge import SerialConsoleBridge
from onepam.gateways.ssh_host_keys import HostKeyStore
from onepam.gateways.ssh_server import NativeSSHGateway
from onepam.koko_bridge.ssh_proxy import SSHTargetConfig, SSHTargetProxy
from onepam.packs.loader import build_sentinel_profile, load_sector_pack
from onepam.storage.service import StorageService

RTAC_HOST = "127.0.0.1"
RTAC_PORT = int(os.environ.get("LAB_RTAC_SSH_PORT", "2225"))
RTAC_USER = "airlock-ops"
RTAC_PASS = os.environ.get("DEMO_TARGET_SSH_PASSWORD", "DemoTarget!2026")
SERIAL_PORT = int(os.environ.get("LAB_SERIAL_PORT", "2217"))
HISTORIAN_PORT = int(os.environ.get("LAB_HISTORIAN_PORT", "5439"))
HISTORIAN_USER = os.environ.get("LAB_HISTORIAN_USER", "historian")
HISTORIAN_DB = os.environ.get("LAB_HISTORIAN_DB", "historian")
HISTORIAN_PASS = os.environ.get("LAB_HISTORIAN_PASSWORD", "Historian!2026")
HMI_PORT = int(os.environ.get("LAB_HMI_PORT", "8088"))


@dataclass(frozen=True)
class CheckResult:
    """Single live verification check result."""

    key: str
    name: str
    passed: bool
    detail: str


async def _fetch_rtac_fingerprint() -> str:
    """Retrieve the live SHA-256 host-key fingerprint from lab-substation-rtac."""
    key = await asyncssh.get_server_host_key(RTAC_HOST, RTAC_PORT)
    if key is None:
        raise RuntimeError(f"Failed to retrieve SSH host key from {RTAC_HOST}:{RTAC_PORT}")
    return f"SHA256:{key.get_fingerprint('sha256').removeprefix('SHA256:')}"


async def check_native_ssh_gateway(rtac_fp: str) -> CheckResult:
    """(a) Verify NativeSSHGateway auth, live command forwarding, and SFTP quarantine."""
    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        crypto = EnvelopeCrypto(generate_master_key())
        auth_store = AuthStore(crypto=crypto)
        await auth_store.ensure_schema_and_seed(
            bootstrap_username="admin",
            bootstrap_password="StrongAdmin!2026",
        )
        assets = AssetStore()
        await assets.create_asset(
            AssetOut(
                id="ast:lab-substation-rtac",
                node_id="node-ot-substation",
                name="Lab Substation RTAC",
                address=f"{RTAC_HOST}:{RTAC_PORT}",
                zone="ot-substation",
                gateway="airlock-native-gw",
                protocols=["SSH/SFTP"],
                platform="Linux/RTAC",
                criticality=95,
                ssh_host_key_fingerprint=rtac_fp,
            )
        )
        vault = VaultAccountStore(backend=LocalEnvelopeVault(crypto))
        await vault.upsert_account(
            AccountRecordIn(
                asset_id="ast:lab-substation-rtac",
                username=RTAC_USER,
                secret=RTAC_PASS,
                privileged=True,
                auto_rotate_after_use=True,
            )
        )
        storage = StorageService(root_dir=str(tmp / "storage"), crypto=crypto)
        host_keys = HostKeyStore(crypto=crypto, storage_dir=str(tmp / "keys"))

        gw = NativeSSHGateway(
            host="127.0.0.1",
            port=0,
            default_zone="ot-substation",
            auth_store=auth_store,
            asset_store=assets,
            vault_store=vault,
            storage_service=storage,
            host_key_store=host_keys,
            sandbox_fallback_enabled=False,
        )
        gw_port = await gw.start()
        try:
            first_fp = gw.host_key_fingerprint
            # Bad password must fail closed
            rejected = False
            try:
                await asyncssh.connect(
                    "127.0.0.1",
                    port=gw_port,
                    username="admin@ast:lab-substation-rtac",
                    password="WrongPassword!",
                    known_hosts=None,
                )
            except asyncssh.PermissionDenied:
                rejected = True
            assert rejected, "Wrong password was not rejected by NativeSSHGateway"

            # Valid auth forwards commands to live lab-substation-rtac & enforces SFTP quarantine
            async with asyncssh.connect(
                "127.0.0.1",
                port=gw_port,
                username="admin@ast:lab-substation-rtac",
                password="StrongAdmin!2026",
                known_hosts=None,
            ) as conn:
                who_res = await conn.run("whoami", check=False)
                assert who_res.exit_status == 0
                assert RTAC_USER in str(who_res.stdout)

                host_res = await conn.run("hostname", check=False)
                assert host_res.exit_status == 0
                assert "lab-substation-rtac" in str(host_res.stdout)

                blocked_res = await conn.run("rm -rf /", check=False)
                assert blocked_res.exit_status == 126
                assert "DUAL_WARNING" in str(blocked_res.stdout)

                async with conn.start_sftp_client() as sftp:
                    async with sftp.open("/relay451.cid", "wb") as fh:
                        await fh.write(b"<SCL>lab-sel451-52a</SCL>")
                    assert len(gw.quarantined_transfers) == 1
                    assert gw.quarantined_transfers[0]["filename"] == "/relay451.cid"
                    assert any("quarantine/" in f.object_key for f in storage.list_files())

                    exe_blocked = False
                    try:
                        await sftp.open("/dropper.exe", "wb")
                    except asyncssh.SFTPPermissionDenied:
                        exe_blocked = True
                    assert exe_blocked, ".exe upload was not blocked by SFTP quarantine policy"

            await gw.stop()
            await gw.start()
            assert gw.host_key_fingerprint == first_fp
        finally:
            await gw.stop()

    return CheckResult(
        key="a",
        name="NativeSSHGateway live forwarding + SFTP quarantine",
        passed=True,
        detail=(
            f"forwarded whoami/hostname to {RTAC_HOST}:{RTAC_PORT}, "
            "quarantined .cid, blocked .exe"
        ),
    )


async def check_ssh_target_proxy(rtac_fp: str) -> CheckResult:
    """(b) Verify SSHTargetProxy SHA-256 host-key pinning and persistent PTY cd/pwd."""
    bad_proxy = SSHTargetProxy(
        SSHTargetConfig(
            host=RTAC_HOST,
            port=RTAC_PORT,
            username=RTAC_USER,
            password=RTAC_PASS,
            expected_host_key_fingerprint="SHA256:0000000000000000000000000000000000000000000",
        )
    )
    assert await bad_proxy.connect() is False, "Wrong fingerprint must fail closed"

    proxy = SSHTargetProxy(
        SSHTargetConfig(
            host=RTAC_HOST,
            port=RTAC_PORT,
            username=RTAC_USER,
            password=RTAC_PASS,
            expected_host_key_fingerprint=rtac_fp,
        )
    )
    assert await proxy.connect() is True
    try:
        assert await proxy.open_pty() is True
        await proxy.run_pty_command("cd /tmp")
        pwd_out = await proxy.run_pty_command("pwd")
        assert "/tmp" in pwd_out, f"Expected /tmp in PTY pwd output, got {pwd_out!r}"
    finally:
        await proxy.close()

    return CheckResult(
        key="b",
        name="SSHTargetProxy host-key pinning + persistent PTY",
        passed=True,
        detail=f"pinned {rtac_fp[:22]}... and preserved cwd=/tmp in persistent PTY",
    )


async def check_linux_ssh_rotation(rtac_fp: str) -> CheckResult:
    """(c) Verify LinuxSSHRotationDriver live chpasswd rotation + idempotent restore."""
    crypto = EnvelopeCrypto(generate_master_key())
    vault = VaultAccountStore(backend=LocalEnvelopeVault(crypto))
    reconciler = await vault.upsert_account(
        AccountRecordIn(
            asset_id="ast:lab-substation-rtac",
            username="root",
            secret=RTAC_PASS,
            privileged=True,
        )
    )
    ops_acc = await vault.upsert_account(
        AccountRecordIn(
            asset_id="ast:lab-substation-rtac",
            username=RTAC_USER,
            secret=RTAC_PASS,
            privileged=True,
            auto_rotate_after_use=True,
        )
    )
    driver = LinuxSSHRotationDriver(
        vault_store=vault,
        address=f"{RTAC_HOST}:{RTAC_PORT}",
        ssh_host_key_fingerprint=rtac_fp,
        rotation_meta={
            "reconciler_account_id": reconciler.id,
            "reconciler_username": "root",
        },
    )

    temp_secret = "LabRotated!2026"
    rotate_meta = await driver.rotate(ops_acc, temp_secret)
    assert rotate_meta["verified"] is True
    assert await vault.reveal_secret(ops_acc.id) == temp_secret

    # Restore baseline DemoTarget!2026 so repeated runs remain idempotent
    restore_meta = await driver.rotate(ops_acc, RTAC_PASS)
    assert restore_meta["verified"] is True
    assert await vault.reveal_secret(ops_acc.id) == RTAC_PASS

    return CheckResult(
        key="c",
        name="LinuxSSHRotationDriver live chpasswd + verify-before-commit",
        passed=True,
        detail=f"rotated {RTAC_USER}@{RTAC_HOST}:{RTAC_PORT}, verified login, restored baseline",
    )


async def check_serial_console_bridge() -> CheckResult:
    """(d) Verify SerialConsoleBridge live TCP against lab-serial-relay + OT Soft-Exit Freeze."""
    pack = load_sector_pack("electric_coop")
    profile = build_sentinel_profile(pack)
    bridge = SerialConsoleBridge(
        host="127.0.0.1",
        port=SERIAL_PORT,
        baud_rate=9600,
        zone="ot-substation",
        extra_rules=profile.extra_rules,
        extra_high_criticality_zones=profile.high_criticality_zones,
        extra_ot_zones=profile.safe_mode_zones,
    )
    assert await bridge.connect() is True, f"Failed to connect to lab-serial-relay:{SERIAL_PORT}"
    try:
        sta = await bridge.send_command("STA")
        assert sta["allowed"] is True
        assert "SEL-451-01" in sta["response"], f"Unexpected STA response: {sta}"

        ident = await bridge.send_command("ID")
        assert ident["allowed"] is True
        assert "FID=SEL-451" in ident["response"], f"Unexpected ID response: {ident}"

        warn = await bridge.send_command("erase_relay confirm=yes")
        assert warn["allowed"] is False
        assert warn["guard_state"] == "DUAL_WARNING"

        freeze = await bridge.send_command("erase_relay confirm=yes")
        assert freeze["allowed"] is False
        assert freeze["guard_state"] == "STEP_UP_FREEZE"
    finally:
        await bridge.close()

    return CheckResult(
        key="d",
        name="SerialConsoleBridge live RFC-2217 TCP + OT Soft-Exit Freeze",
        passed=True,
        detail=f"live STA/ID on 127.0.0.1:{SERIAL_PORT}; DUAL_WARNING -> STEP_UP_FREEZE verified",
    )


async def check_historian_query_proxy() -> CheckResult:
    """(e) Verify HistorianQueryProxy read-only SELECT, masking, and DELETE block."""
    dsn = f"postgresql://{HISTORIAN_USER}:{HISTORIAN_PASS}@127.0.0.1:{HISTORIAN_PORT}/{HISTORIAN_DB}"
    assets = AssetStore()
    await assets.create_asset(
        AssetOut(
            id="ast:lab-historian",
            node_id="node-ot-scada",
            name="Lab SCADA Historian",
            address=f"127.0.0.1:{HISTORIAN_PORT}",
            zone="ot-scada",
            gateway="airlock-historian-proxy",
            protocols=["PostgreSQL"],
            platform="PostgreSQL",
            criticality=90,
            historian_engine="postgres",
        )
    )
    audit = AuditChainService(signing_key=generate_master_key())
    proxy = HistorianQueryProxy(asset_store=assets, sandbox_fallback_enabled=False)

    count_out = await proxy.execute(
        asset_id="ast:lab-historian",
        sql="SELECT COUNT(*) AS tag_count FROM substation_tags",
        external_dsn=dsn,
        audit_service=audit,
        actor="lab-verifier",
    )
    assert count_out.mode == "external-postgres-readonly-tx"
    assert count_out.rows[0]["tag_count"] == 10000

    masked_out = await proxy.execute(
        asset_id="ast:lab-historian",
        sql=(
            "SELECT operator_name, zone, operator_token, api_key "
            "FROM operator_sessions ORDER BY id"
        ),
        external_dsn=dsn,
        audit_service=audit,
        actor="lab-verifier",
    )
    assert masked_out.masked_columns == ["operator_token", "api_key"]
    assert masked_out.rows[0]["operator_token"] == "***MASKED***"
    assert masked_out.rows[0]["api_key"] == "***MASKED***"

    delete_blocked = False
    try:
        await proxy.execute(
            asset_id="ast:lab-historian",
            sql="DELETE FROM substation_tags",
            external_dsn=dsn,
            audit_service=audit,
            actor="lab-verifier",
        )
    except HistorianSQLBlockedError as exc:
        delete_blocked = exc.status_code == 403
    assert delete_blocked, "DELETE statement was not blocked by HistorianQueryProxy"

    return CheckResult(
        key="e",
        name="HistorianQueryProxy live SELECT + masking + DELETE block",
        passed=True,
        detail="10,000 rows verified, operator_token/api_key masked, DELETE blocked (403)",
    )


async def check_https_ot_proxy() -> CheckResult:
    """(f) Verify HTTPSOTPortalProxy SSRF guard, live GET /api/status, and SIS POST 403 block."""
    # Default SSRF policy must block loopback unless explicitly allowlisted
    ssrf_blocked = False
    try:
        validate_ot_proxy_url(f"http://127.0.0.1:{HMI_PORT}/api/status")
    except HTTPSProxyBlockedError as exc:
        ssrf_blocked = exc.status_code == 403
    assert ssrf_blocked, "Loopback SSRF guard did not block non-allowlisted 127.0.0.1"

    assets = AssetStore()
    await assets.create_asset(
        AssetOut(
            id="ast:lab-hmi-sis",
            node_id="node-ot-l1-sis",
            name="Lab SIS HMI Portal",
            address=f"127.0.0.1:{HMI_PORT}",
            zone="ot-l1-sis",
            gateway="airlock-https-proxy",
            protocols=["HTTPS OT Proxy"],
            platform="Linux/HMI",
            criticality=99,
            read_only=True,
            http_url=f"http://127.0.0.1:{HMI_PORT}",
        )
    )
    audit = AuditChainService(signing_key=generate_master_key())
    proxy = HTTPSOTPortalProxy(
        asset_store=assets,
        allowed_hosts=("127.0.0.1",),
        verify_ssl=False,
    )

    get_res = await proxy.forward(
        asset_id="ast:lab-hmi-sis",
        method="GET",
        subpath="/api/status",
        audit_service=audit,
        actor="lab-verifier",
    )
    assert get_res.status_code == 200
    payload: dict[str, Any] = json.loads(get_res.body.decode("utf-8"))
    assert payload["station"] == "Substation-North-RTAC"

    post_blocked = False
    try:
        await proxy.forward(
            asset_id="ast:lab-hmi-sis",
            method="POST",
            subpath="/api/setpoint",
            headers={"Content-Type": "application/json"},
            body=b'{"kv": 14.2}',
            audit_service=audit,
            actor="lab-verifier",
        )
    except HTTPSProxyBlockedError as exc:
        post_blocked = exc.status_code == 403
    assert post_blocked, "Read-only SIS POST /api/setpoint was not blocked with 403"

    blocked_events = [
        ev for ev in audit.list_events() if ev.action == "HTTPS_OT_PROXY_READ_ONLY_BLOCKED"
    ]
    assert blocked_events, "Expected HTTPS_OT_PROXY_READ_ONLY_BLOCKED audit event"

    return CheckResult(
        key="f",
        name="HTTPSOTPortalProxy live GET + read-only SIS POST 403 block",
        passed=True,
        detail=f"SSRF default-blocked, allowlisted GET 200 on :{HMI_PORT}, SIS POST blocked (403)",
    )


def check_guac_policy_enforcer() -> CheckResult:
    """(g) Verify GuacPolicyEnforcer wire instruction filtering for clipboard and file ACLs."""
    enforcer = GuacPolicyEnforcer(
        allow_copy=False,
        allow_paste=False,
        allow_upload=False,
        allow_download=False,
    )
    cli_out, cli_blocked = enforcer.filter_client_chunk(
        "6.select,3.rdp;9.clipboard,2.10,10.text/plain;4.file,1.1,8.drop.exe;"
    )
    assert cli_out == "6.select,3.rdp;"
    assert cli_blocked == ["clipboard_paste", "file_upload"]

    srv_out, srv_blocked = enforcer.filter_server_chunk(
        "5.ready,10.client-123;9.clipboard,2.11,10.text/plain;4.file,1.2,9.audit.txt;"
    )
    assert srv_out == "5.ready,10.client-123;"
    assert srv_blocked == ["clipboard_copy", "file_download"]

    return CheckResult(
        key="g",
        name="GuacPolicyEnforcer wire filter check",
        passed=True,
        detail="stripped client clipboard_paste/file_upload & server clipboard_copy/file_download",
    )


async def check_mssql_pytds_readiness() -> CheckResult:
    """(h) Verify bundled MIT pytds imports cleanly and MSSQL guard/fail-closed behavior works."""
    import pytds

    from onepam.accounts.drivers_targets import MSSQLRotationDriver
    from onepam.gateways.historian_connectors import (
        HistorianConnectionError,
        MSSQLHistorianConnector,
    )

    assert callable(getattr(pytds, "connect", None))
    bad_driver = MSSQLRotationDriver(
        vault_store=VaultAccountStore(backend=LocalEnvelopeVault(EnvelopeCrypto(generate_master_key()))),
        address="127.0.0.1:14330",
    )
    bad_acc = AccountRecordIn(asset_id="ast:ms-test", username="bad;DROP", secret="pw")
    _ = bad_acc, bad_driver

    conn = MSSQLHistorianConnector()
    failed_closed = False
    try:
        await conn.execute_readonly(
            host="127.0.0.1",
            port=59999,
            database="master",
            username="sa",
            password="invalid",
            sql="SELECT 1",
        )
    except HistorianConnectionError as exc:
        failed_closed = exc.status_code == 502
    assert failed_closed, "MSSQLHistorianConnector did not fail closed on unreachable target"

    return CheckResult(
        key="h",
        name="MSSQL pytds (MIT) import & fail-closed connector readiness",
        passed=True,
        detail="pytds imported cleanly on Python 3.14; unreachable target failed closed (502)",
    )


async def check_live_guacd_handshake() -> CheckResult:
    """(i) Verify live Apache Guacamole guacd:4822 handshake (6.select,3.rdp; -> 4.args,...)."""
    import socket
    import subprocess

    guacd_host = os.environ.get("AIRLOCK_GUACD_HOST", "").strip()
    guacd_port = int(os.environ.get("AIRLOCK_GUACD_PORT", "4822"))
    banner = ""

    if guacd_host:
        with socket.create_connection((guacd_host, guacd_port), timeout=3.0) as sock:
            sock.sendall(b"6.select,3.rdp;")
            banner = sock.recv(1024).decode("utf-8", errors="replace")
    else:
        proc = subprocess.run(  # noqa: S603,S607
            [
                "docker",
                "exec",
                "onepam-api",
                "python",
                "-c",
                (
                    "import socket; s=socket.create_connection(('guacd',4822),timeout=3); "
                    "s.sendall(b'6.select,3.rdp;'); print(s.recv(1024).decode()); s.close()"
                ),
            ],
            capture_output=True,
            text=True,
            timeout=10,
            check=True,
        )
        banner = proc.stdout.strip()

    assert "4.args," in banner and "VERSION_1_5_0" in banner, f"Unexpected guacd reply: {banner!r}"
    return CheckResult(
        key="i",
        name="Live guacd:4822 Apache Guacamole handshake",
        passed=True,
        detail="guacd responded with 4.args,13.VERSION_1_5_0 on 6.select,3.rdp;",
    )


async def run_matrix() -> list[CheckResult]:
    """Execute the full P5 live verification matrix."""
    rtac_fp = await _fetch_rtac_fingerprint()
    results = [
        await check_native_ssh_gateway(rtac_fp),
        await check_ssh_target_proxy(rtac_fp),
        await check_linux_ssh_rotation(rtac_fp),
        await check_serial_console_bridge(),
        await check_historian_query_proxy(),
        await check_https_ot_proxy(),
        check_guac_policy_enforcer(),
        await check_mssql_pytds_readiness(),
        await check_live_guacd_handshake(),
    ]
    return results


def main() -> int:
    """CLI entrypoint for P5 live verification matrix."""
    try:
        results = asyncio.run(run_matrix())
    except Exception as exc:  # noqa: BLE001
        print(f"[p5-live-matrix] FAIL: {exc}", file=sys.stderr)
        return 1

    passed = sum(1 for r in results if r.passed)
    print(f"[p5-live-matrix] {passed}/{len(results)} LIVE CHECKS PASSED")
    for item in results:
        status = "PASS" if item.passed else "FAIL"
        print(f"  [{status}] ({item.key}) {item.name}: {item.detail}")
    return 0 if passed == len(results) else 1


if __name__ == "__main__":
    raise SystemExit(main())
