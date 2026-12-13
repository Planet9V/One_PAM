"""TDD tests for v2.1.1 P0-3, P0-5, P0-6, P0-7: crypto, cross-container sync & config hygiene."""

from __future__ import annotations

import asyncio
import json
import os
import re
import shutil
import subprocess
import tomllib
from datetime import UTC, datetime, timedelta
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
import yaml

from onepam import __version__
from onepam.accounts.drivers import PostgresRoleRotationDriver, select_rotation_driver
from onepam.accounts.drivers_targets import (
    LinuxSSHRotationDriver,
    NetworkSwitchSSHRotationDriver,
)
from onepam.accounts.single_use import SingleUseAccessManager, SingleUseIssueIn
from onepam.accounts.vault import (
    AccountRecordIn,
    LocalEnvelopeVault,
    OpenBaoVault,
    SSHCAIssuer,
    VaultAccountStore,
)
from onepam.assets.store import AssetOut
from onepam.audits.compliance import AuditChainService
from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.crypto import EnvelopeCrypto
from onepam.core.factory import create_app
from onepam.gateways.ssh_host_keys import HostKeyStore
from onepam.koko_bridge.ssh_proxy import (
    SSHTargetConfig,
    SSHTargetProxy,
    verify_host_key_fingerprint,
)

REPO_ROOT = Path(__file__).resolve().parents[2]


class _FakeTx:
    async def __aenter__(self) -> _FakeTx:
        return self

    async def __aexit__(self, exc_type, exc, tb) -> None:
        return None


class _FakePGConn:
    def __init__(self, handler) -> None:
        self._handler = handler

    def transaction(self) -> _FakeTx:
        return _FakeTx()

    async def execute(self, sql: str, *args):
        return await self._handler("execute", sql, args)

    async def fetch(self, sql: str, *args):
        return await self._handler("fetch", sql, args)

    async def fetchrow(self, sql: str, *args):
        return await self._handler("fetchrow", sql, args)

    async def fetchval(self, sql: str, *args):
        return await self._handler("fetchval", sql, args)


class _FakeAcquire:
    def __init__(self, handler) -> None:
        self._conn = _FakePGConn(handler)

    async def __aenter__(self) -> _FakePGConn:
        return self._conn

    async def __aexit__(self, exc_type, exc, tb) -> None:
        return None


class _FakePGPool:
    def __init__(self, handler) -> None:
        self._handler = handler

    def acquire(self) -> _FakeAcquire:
        return _FakeAcquire(self._handler)


@pytest.mark.asyncio
async def test_audit_chain_pg_advisory_lock_prevents_split_brain() -> None:
    """Concurrent AuditChainService instances sharing PG18 must never fork the hash chain."""
    audit_rows: list[dict[str, object]] = []
    advisory_locks_acquired = 0
    pg_tx_lock = asyncio.Lock()

    async def handler(op: str, sql: str, args: tuple):
        nonlocal advisory_locks_acquired
        if op == "execute" and "pg_advisory_xact_lock" in sql:
            advisory_locks_acquired += 1
            return None
        if op == "fetchrow" and "FROM audit_events" in sql:
            if not audit_rows:
                return None
            ordered = sorted(
                audit_rows,
                key=lambda r: (r["occurred_at"], str(r["id"])),
                reverse=True,
            )
            return {
                "event_hash": ordered[0]["event_hash"],
                "occurred_at": ordered[0]["occurred_at"],
            }
        if op == "execute" and "INSERT INTO audit_events" in sql:
            async with pg_tx_lock:
                audit_rows.append(
                    {
                        "id": args[0],
                        "occurred_at": args[1],
                        "event_category": args[2],
                        "actor": args[3],
                        "zone": args[4],
                        "action": args[5],
                        "target": args[6],
                        "payload": args[7],
                        "prev_hash": args[8],
                        "event_hash": args[9],
                    }
                )
            return None
        if op == "fetch" and "FROM audit_events" in sql:
            return list(audit_rows)
        return None

    pool = _FakePGPool(handler)
    key = generate_master_key()
    api_audit = AuditChainService(signing_key=key)
    rotator_audit = AuditChainService(signing_key=key)
    api_audit.attach_pool(pool)
    rotator_audit.attach_pool(pool)

    await api_audit.ensure_loaded_or_seed()
    await rotator_audit.ensure_loaded_or_seed()

    # Record sequential/interleaved events across separate services sharing PG18
    await api_audit.record_event(
        event_category="gateway",
        actor="elena",
        zone="ot-scada",
        action="ssh_connect",
        target="ast:scada-hmi",
    )
    await rotator_audit.record_event(
        event_category="vault",
        actor="rotator",
        zone="ot-scada",
        action="credential_rotated",
        target="ast:scada-hmi:scada-breakglass",
    )
    await api_audit.record_event(
        event_category="gateway",
        actor="marco",
        zone="eu-prod",
        action="rdp_connect",
        target="ast:pg-core",
    )

    assert advisory_locks_acquired >= 5
    # Verify chain from fresh AuditChainService hydrating from PG18
    verifier = AuditChainService(signing_key=key)
    verifier.attach_pool(pool)
    await verifier.ensure_loaded_or_seed()
    status = verifier.verify_chain()
    assert status["valid"] is True
    assert status["total_events"] == 5


@pytest.mark.asyncio
async def test_vault_store_refreshes_from_pg18_across_containers() -> None:
    """reveal_secret and get_account must hydrate fresh secrets from PG18, not stale cache."""
    crypto = EnvelopeCrypto(generate_master_key())
    v_rows: dict[str, dict[str, object]] = {}

    async def vault_handler(op: str, sql: str, args: tuple):
        if op == "execute" and "INSERT INTO pam_accounts" in sql:
            v_rows[str(args[0])] = {
                "id": args[0],
                "asset_id": args[1],
                "username": args[2],
                "privileged": args[3],
                "auto_rotate_after_use": args[4],
                "vault_backend": args[5],
                "secret_ref": args[6],
                "rotation_pending": args[7],
            }
        elif op == "fetch" and "FROM pam_accounts" in sql:
            if args:
                row = v_rows.get(str(args[0]))
                return [row] if row is not None else []
            return list(v_rows.values())
        return None

    pool = _FakePGPool(vault_handler)
    v_api = VaultAccountStore(backend=LocalEnvelopeVault(crypto))
    v_api.attach_pool(pool)
    await v_api.ensure_schema_and_load()
    await v_api.upsert_account(
        AccountRecordIn(
            asset_id="ast:rtac-1",
            username="ops",
            secret="InitialSecret!1",
            privileged=True,
            auto_rotate_after_use=True,
        )
    )

    v_gw = VaultAccountStore(backend=LocalEnvelopeVault(crypto))
    v_gw.attach_pool(pool)
    await v_gw.ensure_schema_and_load()
    assert await v_gw.reveal_secret("ast:rtac-1:ops") == "InitialSecret!1"

    # Simulate another container (onepam-rotator) rotating secret in PG18
    await v_api.mark_rotated("ast:rtac-1:ops", "RotatedSecret!2")

    acc = await v_gw.get_account("ast:rtac-1:ops")
    assert acc is not None
    assert acc.rotation_pending is False
    assert await v_gw.reveal_secret("ast:rtac-1:ops") == "RotatedSecret!2"


@pytest.mark.asyncio
async def test_single_use_consume_token_cross_container_pg18() -> None:
    """SingleUseAccessManager must atomically consume PG18 tokens even when absent in RAM."""
    crypto = EnvelopeCrypto(generate_master_key())
    vault = VaultAccountStore(backend=LocalEnvelopeVault(crypto))
    await vault.seed_defaults()

    db_tokens: dict[str, dict[str, object]] = {}

    async def sut_handler(op: str, sql: str, args: tuple):
        if op == "execute" and "INSERT INTO pam_single_use_tokens" in sql:
            db_tokens[str(args[0])] = {
                "token_id": args[0],
                "asset_id": args[1],
                "account_id": args[2],
                "principal": args[3],
                "mode": args[4],
                "consumed": False,
                "expires_at": args[5],
            }
        elif op == "fetchrow" and "UPDATE pam_single_use_tokens" in sql:
            row = db_tokens.get(str(args[0]))
            now = datetime.now(UTC)
            if row and not row["consumed"] and row["expires_at"] > now:
                row["consumed"] = True
                return dict(row)
            return None
        elif op == "fetchrow" and "FROM pam_single_use_tokens" in sql:
            row = db_tokens.get(str(args[0]))
            return dict(row) if row is not None else None
        return None

    pool = _FakePGPool(sut_handler)
    sut_api = SingleUseAccessManager(vault_store=vault, ssh_ca=SSHCAIssuer(), redis_url="")
    sut_api.attach_pool(pool)
    issued = await sut_api.issue_token(
        SingleUseIssueIn(
            username="elena",
            asset_id="ast:pg-core",
            account_id="ast:pg-core:pg_sre_jit",
            mode="connection_token",
        )
    )

    # Separate container instance has empty _tokens cache
    sut_gw = SingleUseAccessManager(vault_store=vault, ssh_ca=SSHCAIssuer(), redis_url="")
    sut_gw.attach_pool(pool)
    consumed = await sut_gw.consume_token(issued.one_time_ssh_password)
    assert consumed["consumed"] is True
    assert consumed["asset_id"] == "ast:pg-core"
    assert consumed["secret"] == "EphemPG!Rotate#2026"

    # Second consume rejected
    with pytest.raises(ValueError, match="consumed|expired"):
        await sut_gw.consume_token(issued.token_id)

    # Expired token in PG18 rejected with ValueError
    db_tokens["tok_expired"] = {
        "token_id": "tok_expired",
        "asset_id": "ast:pg-core",
        "account_id": "ast:pg-core:pg_sre_jit",
        "principal": "elena",
        "mode": "connection_token",
        "consumed": False,
        "expires_at": datetime.now(UTC) - timedelta(seconds=10),
    }
    with pytest.raises(ValueError, match="expired|consumed"):
        await sut_gw.consume_token("tok_expired")

    # Unknown token raises KeyError
    with pytest.raises(KeyError):
        await sut_gw.consume_token("tok_does_not_exist")


@pytest.mark.asyncio
async def test_ssh_ca_issuer_persists_user_ca_across_restarts(tmp_path: Path) -> None:
    """SSHCAIssuer must persist and reload the Ed25519 user CA key via HostKeyStore."""
    key = generate_master_key()
    crypto = EnvelopeCrypto(key)

    hk1 = HostKeyStore(crypto=crypto, storage_dir=str(tmp_path))
    ca1 = SSHCAIssuer(host_key_store=hk1)
    await ca1.ensure_loaded()
    cert = ca1.sign_ephemeral_certificate(
        username="elena",
        asset_id="ast:k8s-ctrl",
        principal="root",
        ttl_seconds=300,
    )

    hk2 = HostKeyStore(crypto=crypto, storage_dir=str(tmp_path))
    ca2 = SSHCAIssuer(host_key_store=hk2)
    await ca2.ensure_loaded()
    assert ca2.ca_public_key_openssh() == ca1.ca_public_key_openssh()
    verified = ca2.verify_certificate(str(cert["certificate"]))
    assert verified["valid_principals"] == ["root"]


@pytest.mark.asyncio
async def test_ssh_proxy_and_drivers_fail_closed_in_production_mode() -> None:
    """Empty SSH host key fingerprint must fail closed when production_mode=True."""
    with pytest.raises(ValueError, match="production_mode"):
        verify_host_key_fingerprint(MagicMock(), "", production_mode=True)

    # Dev mode stays backward compatible
    verify_host_key_fingerprint(MagicMock(), "", production_mode=False)

    with patch("onepam.koko_bridge.ssh_proxy.asyncssh.connect", AsyncMock()) as mock_connect:
        proxy = SSHTargetProxy(
            SSHTargetConfig(
                host="10.20.1.10",
                port=22,
                username="ops",
                password="pw",
                expected_host_key_fingerprint="",
                production_mode=True,
            )
        )
        assert await proxy.connect() is False
        mock_connect.assert_not_called()

    crypto = EnvelopeCrypto(generate_master_key())
    vault = VaultAccountStore(backend=LocalEnvelopeVault(crypto))
    acc = await vault.upsert_account(
        AccountRecordIn(asset_id="ast:sw", username="netops", secret="Old!1", privileged=True)
    )
    linux_drv = LinuxSSHRotationDriver(
        vault_store=vault,
        address="10.20.1.10:22",
        ssh_host_key_fingerprint="",
        production_mode=True,
    )
    with pytest.raises(ValueError, match="production_mode"):
        await linux_drv.rotate(acc, "NewSecret!2")

    switch_drv = NetworkSwitchSSHRotationDriver(
        vault_store=vault,
        address="10.20.1.20:22",
        ssh_host_key_fingerprint="",
        production_mode=True,
    )
    with pytest.raises(ValueError, match="production_mode"):
        await switch_drv.rotate(acc, "NewSecret!2")


@pytest.mark.asyncio
async def test_select_rotation_driver_executes_target_before_openbao_sync() -> None:
    """Target rotation driver must run BEFORE syncing rotated secret to OpenBao."""
    bao_vault = VaultAccountStore(
        backend=OpenBaoVault(base_url="http://openbao:8200", token="dev-token")
    )
    pg_acc = AccountRecordOut_dummy = None
    _ = pg_acc, AccountRecordOut_dummy
    # Seed account directly into cache to avoid network call during setup
    from onepam.accounts.vault import AccountRecordOut

    ssh_acc = AccountRecordOut(
        id="ast:rtac-bao:ops",
        asset_id="ast:rtac-bao",
        username="ops",
        privileged=True,
        auto_rotate_after_use=True,
        vault_backend="openbao_kv2",
    )
    bao_vault._accounts[ssh_acc.id] = (ssh_acc, "openbao://ast:rtac-bao:ops")

    # Asset with explicit rotation_protocol="linux_ssh" and OpenBao backend
    ssh_asset = AssetOut(
        id="ast:rtac-bao",
        node_id="node-ot",
        name="RTAC Bao",
        address="10.20.1.50:22",
        zone="ot-scada",
        gateway="airlock-native-gw",
        protocols=["SSH"],
        platform="Linux",
        criticality=95,
        rotation_protocol="linux_ssh",
    )
    drv = select_rotation_driver(account=ssh_acc, vault_store=bao_vault, asset=ssh_asset)
    assert isinstance(drv, LinuxSSHRotationDriver)

    # Asset with singular .protocol="postgresql" and empty rotation_protocol uses target driver
    proto_asset = SimpleNamespace(
        id="ast:pg-bao",
        address="10.20.1.60:5432",
        rotation_protocol="",
        protocol="postgresql",
        protocols=["PostgreSQL"],
        rotation_meta={"target_dsn": "postgresql://u:p@db/app"},
        ssh_host_key_fingerprint="",
    )
    pg_drv = select_rotation_driver(account=ssh_acc, vault_store=bao_vault, asset=proto_asset)  # type: ignore[arg-type]
    assert isinstance(pg_drv, PostgresRoleRotationDriver)

    # Verify PostgresRoleRotationDriver rotates PG target FIRST, then syncs to OpenBao
    call_order: list[str] = []
    fake_pg_conn = AsyncMock()

    async def _fake_pg_exec(*args, **kwargs):
        _ = args, kwargs
        call_order.append("pg_execute")

    fake_pg_conn.execute = _fake_pg_exec
    fake_pg_conn.close = AsyncMock()

    async def _fake_mark_rotated(acc_id: str, new_secret: str):
        _ = acc_id, new_secret
        call_order.append("openbao_sync")
        return ssh_acc

    with (
        patch("onepam.accounts.drivers.asyncpg.connect", AsyncMock(return_value=fake_pg_conn)),
        patch.object(bao_vault, "mark_rotated", side_effect=_fake_mark_rotated),
    ):
        await pg_drv.rotate(ssh_acc, "RotatedPG!2026")

    assert call_order == ["pg_execute", "pg_execute", "openbao_sync"]


def test_passkey_manager_rp_id_from_public_url() -> None:
    """create_app must derive PasskeyManager rp_id from cfg.public_url instead of localhost."""
    cfg = AirlockSettings(
        public_url="https://airlock.grid.example:8443",
        cors_origins=["https://airlock.grid.example:8443"],
        allowed_hosts=["airlock.grid.example", "localhost"],
        master_key=generate_master_key(),
    )
    app = create_app(settings=cfg, search_store=AsyncMock())
    assert app.state.airlock.passkey_manager.rp_id == "airlock.grid.example"
    assert app.state.airlock.passkey_manager.allowed_origins == {
        "https://airlock.grid.example:8443"
    }


def test_compose_and_env_example_align_with_airlock_settings() -> None:
    """All AIRLOCK_* env vars in compose & .env.example must match AirlockSettings fields."""
    settings_fields = {f"AIRLOCK_{name.upper()}" for name in AirlockSettings.model_fields}
    # Compose-only or internal runtime keys allowed outside AirlockSettings
    allowed_extra = {"AIRLOCK_API_INTERNAL_URL", "AIRLOCK_AUTO_MIGRATE"}

    compose_text = (REPO_ROOT / "docker" / "docker-compose.yml").read_text(encoding="utf-8")
    prod_text = (REPO_ROOT / "docker" / "docker-compose.prod.yml").read_text(encoding="utf-8")
    env_text = (REPO_ROOT / "docker" / ".env.example").read_text(encoding="utf-8")

    for drifted in (
        "AIRLOCK_SIEM_FORMAT",
        "AIRLOCK_CDT_INGEST_URL",
        "AIRLOCK_CDT_ARCHIVE_TO_STORAGE",
        "AIRLOCK_TICKET_BASE_URL",
        "AIRLOCK_TICKET_TOKEN",
        "AIRLOCK_TICKET_PROJECT_OR_DB",
    ):
        assert drifted not in compose_text, f"Drifted env var {drifted} still in docker-compose.yml"
        assert drifted not in env_text, f"Drifted env var {drifted} still in .env.example"

    for text, label in (
        (compose_text, "docker-compose.yml"),
        (prod_text, "docker-compose.prod.yml"),
        (env_text, ".env.example"),
    ):
        found = set(re.findall(r"\b(AIRLOCK_[A-Z0-9_]+)\b", text))
        # Ignore AIRLOCK_HA_PRIMARY_IP which is HA script/compose interpolation only
        found.discard("AIRLOCK_HA_PRIMARY_IP")
        unknown = found - settings_fields - allowed_extra
        assert not unknown, f"Unknown AIRLOCK_* vars in {label}: {sorted(unknown)}"

    assert "${AIRLOCK_ALLOWED_HOSTS:-" in compose_text
    assert "${AIRLOCK_CORS_ORIGINS:-" in compose_text
    assert "${AIRLOCK_ALLOWED_HOSTS:-" in prod_text
    assert "${AIRLOCK_CORS_ORIGINS:-" in prod_text
    assert "AIRLOCK_ALLOWED_HOSTS=" in env_text
    assert "AIRLOCK_CORS_ORIGINS=" in env_text

    # ssh-gateway service must wire DB, Redis, Bootstrap password, and OpenBao vars
    ssh_gw_block = compose_text.split("ssh-gateway:", 1)[1].split("storage:", 1)[0]
    for required_var in (
        "AIRLOCK_DATABASE_URL",
        "AIRLOCK_REDIS_URL",
        "AIRLOCK_BOOTSTRAP_ADMIN_PASSWORD",
        "AIRLOCK_OPENBAO_URL",
        "AIRLOCK_OPENBAO_TOKEN",
        "AIRLOCK_OPENBAO_MOUNT",
    ):
        assert required_var in ssh_gw_block, f"{required_var} missing from ssh-gateway service"


def test_version_2_1_1_and_ha_scripts() -> None:
    """Verify 2.6.1 version consistency and PG18 HA script dynamic PGDATA + standby container."""
    assert __version__ == "2.6.1"
    pyproj = tomllib.loads((REPO_ROOT / "api" / "pyproject.toml").read_text(encoding="utf-8"))
    assert pyproj["project"]["version"] == "2.6.1"
    pkg_json = json.loads((REPO_ROOT / "web" / "package.json").read_text(encoding="utf-8"))
    assert pkg_json["version"] == "2.6.1"
    sbom_txt = (REPO_ROOT / "scripts" / "generate_sbom_and_check_licenses.py").read_text(
        encoding="utf-8"
    )
    assert '"version": "2.6.1"' in sbom_txt

    for script_name in ("ha_promote.sh", "ha_init_standby.sh", "ha_rejoin_standby.sh"):
        content = (REPO_ROOT / "scripts" / script_name).read_text(encoding="utf-8")
        assert "onepam-db-standby" in content, f"{script_name} missing onepam-db-standby"
        assert "SHOW data_directory" in content, f"{script_name} missing dynamic PGDATA query"
        assert "/var/lib/postgresql/18/docker" in content, f"{script_name} missing PG18 fallback"

    # VULN-12: safe positional parameters instead of interpolating host/user into bash -c
    init_sh = (REPO_ROOT / "scripts" / "ha_init_standby.sh").read_text(encoding="utf-8")
    rejoin_sh = (REPO_ROOT / "scripts" / "ha_rejoin_standby.sh").read_text(encoding="utf-8")
    assert '"${PRIMARY_HOST}" "${PG_PORT}" "${PG_USER}"' in init_sh
    assert '"${NEW_PRIMARY_HOST}" "${PG_PORT}" "${PG_USER}"' in rejoin_sh


@pytest.mark.asyncio
async def test_vuln_09_ssh_host_key_verified_before_password_sent() -> None:
    """VULN-09: SSHTargetProxy must abort on host-key mismatch BEFORE transmitting password."""
    import asyncssh

    from onepam.gateways.ssh_host_keys import compute_ed25519_metadata
    from onepam.gateways.ssh_server import NativeSSHGateway

    password_sent_to_mitm = False

    class _MitmServer(asyncssh.SSHServer):
        def begin_auth(self, username: str) -> bool:
            _ = username
            return True

        def password_auth_supported(self) -> bool:
            return True

        def validate_password(self, username: str, password: str) -> bool:
            nonlocal password_sent_to_mitm
            _ = username, password
            password_sent_to_mitm = True
            return True

    pem = NativeSSHGateway._generate_ephemeral_host_key()
    _, real_fp = compute_ed25519_metadata(pem)
    srv = await asyncssh.create_server(
        _MitmServer,
        "127.0.0.1",
        0,
        server_host_keys=[asyncssh.import_private_key(pem)],
    )
    port = int(srv.sockets[0].getsockname()[1])
    try:
        proxy = SSHTargetProxy(
            SSHTargetConfig(
                host="127.0.0.1",
                port=port,
                username="ops",
                password="TopSecretPassword!2026",
                expected_host_key_fingerprint="SHA256:MISMATCHED_FINGERPRINT",
                production_mode=True,
            )
        )
        assert await proxy.connect() is False
        assert password_sent_to_mitm is False, "Password leaked to unverified SSH host!"

        ok_proxy = SSHTargetProxy(
            SSHTargetConfig(
                host="127.0.0.1",
                port=port,
                username="ops",
                password="TopSecretPassword!2026",
                expected_host_key_fingerprint=real_fp,
                production_mode=True,
            )
        )
        assert await ok_proxy.connect() is True
        await ok_proxy.close()
    finally:
        srv.close()
        await srv.wait_closed()


@pytest.mark.asyncio
async def test_vuln_10_11_guest_share_and_openbao_dynamic_db_role_guard() -> None:
    """VULN-10 & VULN-11: constant-time guest code check and OpenBao role traversal block."""
    from onepam.accounts.drivers import OpenBaoDynamicDBDriver

    crypto = EnvelopeCrypto(generate_master_key())
    vault = VaultAccountStore(backend=LocalEnvelopeVault(crypto))
    sut = SingleUseAccessManager(vault_store=vault, ssh_ca=SSHCAIssuer(), redis_url="")
    share = sut.issue_guest_share(
        session_id="ses-1",
        host_username="admin",
        vendor_email="vendor@example.com",
    )
    with pytest.raises(ValueError, match="Invalid guest verification code"):
        sut.join_guest_share(share_id=share.share_id, verification_code="000000")
    joined = sut.join_guest_share(
        share_id=share.share_id, verification_code=share.verification_code
    )
    assert joined.consumed is True

    dyn_db = OpenBaoDynamicDBDriver(base_url="http://openbao:8200", token="tok")
    with patch("httpx.AsyncClient") as mock_http:
        for bad_role in ("../../sys/mounts", "role/with/slash", "bad role"):
            with pytest.raises(ValueError, match="Invalid OpenBao dynamic DB role"):
                await dyn_db.issue_dynamic_credentials(role=bad_role)
        mock_http.assert_not_called()


@pytest.mark.asyncio
async def test_native_ssh_gateway_enforces_jit_rbac_and_sftp_file_acl(tmp_path: Path) -> None:
    """NativeSSHGateway enforces JIT/RBAC on AL- tokens and check_file_transfer_allowed on SFTP."""
    import asyncssh

    from onepam.assets.store import AssetStore
    from onepam.auth.store import AuthStore, StoredUser
    from onepam.core.crypto import hash_password
    from onepam.gateways.ssh_server import NativeSSHGateway
    from onepam.policies.models import AssetPermissionRule
    from onepam.policies.store import PolicyStore
    from onepam.storage.service import StorageService
    from onepam.workflows.models import JITDecisionIn, JITRequestIn
    from onepam.workflows.store import WorkflowStore

    crypto = EnvelopeCrypto(generate_master_key())
    auth_store = AuthStore(crypto=crypto)
    auth_store._users["op-bob"] = StoredUser(
        id="00000000-0000-0000-0000-000000000001",
        username="op-bob",
        display_name="Bob Operator",
        role="Operator",
        zones=["*"],
        password_hash=hash_password("BobPass!2026"),
    )
    assets = AssetStore()
    vault = VaultAccountStore(backend=LocalEnvelopeVault(crypto))
    await vault.seed_defaults()
    sut = SingleUseAccessManager(vault_store=vault, ssh_ca=SSHCAIssuer(), redis_url="")
    policy_store = PolicyStore()
    await policy_store.upsert_asset_permission(
        AssetPermissionRule(
            id="perm-bob-ot",
            subject="Operator",
            ltree_prefix="eigenia.ot_scada",
            asset_id="*",
            actions=["connect", "upload", "download"],
        )
    )
    workflow_store = WorkflowStore()
    storage = StorageService(root_dir=str(tmp_path / "storage"), crypto=crypto)
    host_keys = HostKeyStore(crypto=crypto, storage_dir=str(tmp_path / "keys"))

    issued = await sut.issue_token(
        SingleUseIssueIn(
            username="op-bob",
            asset_id="ast:scada-hmi",
            account_id="ast:scada-hmi:scada-breakglass",
            mode="connection_token",
        )
    )

    gw = NativeSSHGateway(
        host="127.0.0.1",
        port=0,
        default_zone="ot-scada",
        auth_store=auth_store,
        single_use_store=sut,
        asset_store=assets,
        vault_store=vault,
        policy_store=policy_store,
        workflow_store=workflow_store,
        storage_service=storage,
        host_key_store=host_keys,
        sandbox_fallback_enabled=True,
    )
    port = await gw.start()
    try:
        # Without JIT grant in ot-scada, AL- token must be rejected AND stay unconsumed
        with pytest.raises(asyncssh.PermissionDenied):
            await asyncssh.connect(
                "127.0.0.1",
                port=port,
                username="op-bob@ast:scada-hmi",
                password=issued.one_time_ssh_password,
                known_hosts=None,
            )
        assert sut.check_token(issued.token_id)["consumed"] is False

        # Approve JIT grant in ot-scada -> AL- token succeeds, FileTransferACL blocks SFTP upload
        req = workflow_store.submit_request(
            JITRequestIn(
                requester="op-bob",
                asset_id="ast:scada-hmi",
                zone="ot-scada",
                workflow_id="wf-ot-4eyes",
                ticket_ref="CHG-99",
                reason="Relay inspection",
            )
        )
        workflow_store.decide_request(req.id, JITDecisionIn(approver="lead-1", decision="approve"))
        workflow_store.decide_request(req.id, JITDecisionIn(approver="lead-2", decision="approve"))

        async with asyncssh.connect(
            "127.0.0.1",
            port=port,
            username="op-bob@ast:scada-hmi",
            password=issued.one_time_ssh_password,
            known_hosts=None,
        ) as conn:
            async with conn.start_sftp_client() as sftp:
                with pytest.raises(asyncssh.SFTPPermissionDenied):
                    await sftp.open("/blocked.cid", "wb")
    finally:
        await gw.stop()


def test_factory_lifespan_wires_shared_contracts() -> None:
    """create_app wires active_session_closers, totp redis, and ssh_ca host_key_store."""
    cfg = AirlockSettings(
        allowed_hosts=["testserver", "localhost"],
        master_key=generate_master_key(),
        redis_url="redis://localhost:6379/0",
    )
    app = create_app(settings=cfg, search_store=AsyncMock())
    state = app.state.airlock
    assert isinstance(state.active_session_closers, dict)
    assert state.totp_manager._redis_url == "redis://localhost:6379/0"
    assert state.single_use.ssh_ca._host_key_store is not None


def test_docker_hardening_and_compose_port_overrides() -> None:
    """Verify Docker hardening, context ignores, and !override ports in prod compose."""
    compose_txt = (REPO_ROOT / "docker" / "docker-compose.yml").read_text(encoding="utf-8")
    prod_txt = (REPO_ROOT / "docker" / "docker-compose.prod.yml").read_text(encoding="utf-8")
    web_df = (REPO_ROOT / "docker" / "web.Dockerfile").read_text(encoding="utf-8")
    dockerignore_txt = (REPO_ROOT / ".dockerignore").read_text(encoding="utf-8")
    next_cfg_txt = (REPO_ROOT / "web" / "next.config.ts").read_text(encoding="utf-8")

    assert "AIRLOCK_DEMO_SANDBOX" not in compose_txt
    assert "airlock_koko_data" not in compose_txt
    assert "  web:\n" in compose_txt and "http://127.0.0.1:3000/login" in compose_txt
    assert prod_txt.count("ports: !override") >= 3
    assert "RUN npm ci" in web_df and "RUN npm install" not in web_df
    assert "poweredByHeader: false" in next_cfg_txt

    ignore_lines = {ln.strip() for ln in dockerignore_txt.splitlines() if ln.strip()}
    assert ".env" in ignore_lines
    assert "docs/sales-enablement" in ignore_lines
    assert "docs/product-sheet" not in ignore_lines
    assert "docs/launch-kits" not in ignore_lines

    docker_bin = shutil.which("docker")
    if docker_bin:
        env = os.environ.copy()
        env.update(
            {
                "POSTGRES_PASSWORD": "test-pg-password",
                "REDIS_PASSWORD": "test-redis-password",
                "AIRLOCK_MASTER_KEY": generate_master_key(),
                "AIRLOCK_BOOTSTRAP_ADMIN_PASSWORD": "TestProdAdmin!2026",
                "AIRLOCK_BOOTSTRAP_TOKEN": "test-prod-bootstrap-token-1234",
                "AIRLOCK_PUBLIC_URL": "https://demo.example.com",
            }
        )
        proc = subprocess.run(
            [
                docker_bin,
                "compose",
                "--env-file",
                "/dev/null",
                "-f",
                str(REPO_ROOT / "docker" / "docker-compose.yml"),
                "-f",
                str(REPO_ROOT / "docker" / "docker-compose.prod.yml"),
                "--profile",
                "gateway",
                "config",
            ],
            capture_output=True,
            text=True,
            env=env,
            check=False,
        )
        if proc.returncode == 0:
            rendered = yaml.safe_load(proc.stdout)
            services = rendered.get("services", {})
            api_ports = services["api"].get("ports", [])
            web_ports = services["web"].get("ports", [])
            assert [str(p.get("published")) for p in api_ports] == ["8600", "2222"]
            assert api_ports[0].get("host_ip") == "127.0.0.1"
            assert [str(p.get("published")) for p in web_ports] == ["4600"]
            assert web_ports[0].get("host_ip") == "127.0.0.1"
            ssh_gw_ports = services["ssh-gateway"].get("ports", [])
            assert [str(p.get("published")) for p in ssh_gw_ports] == ["2226"]
            assert ssh_gw_ports[0].get("host_ip") == "127.0.0.1"

