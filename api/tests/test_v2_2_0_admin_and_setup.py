"""TDD tests for Airlock v2.2.0 Admin Console, Setup Wizard, Runtime Settings & Full CRUD."""

from __future__ import annotations

import datetime as dt
import importlib.util
import json
from pathlib import Path
from typing import Any
from unittest.mock import AsyncMock, patch

import pytest
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.x509.oid import NameOID
from fastapi.testclient import TestClient

from onepam import __version__
from onepam.accounts.vault import OpenBaoVault
from onepam.auth.rbac import ROLE_PERMISSIONS
from onepam.auth.tokens import issue_token
from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.factory import create_app
from onepam.sentinel.session_guard import SessionGuardStateMachine

REPO_ROOT = Path(__file__).resolve().parents[2]


class _FakeConn:
    """Minimal asyncpg connection mock for unit-testing PG18 persistence."""

    def __init__(self, handler: Any) -> None:
        self._handler = handler

    async def execute(self, sql: str, *args: Any) -> str:
        return await self._handler("execute", sql, args)

    async def fetch(self, sql: str, *args: Any) -> list[dict[str, Any]]:
        return await self._handler("fetch", sql, args)

    async def fetchrow(self, sql: str, *args: Any) -> dict[str, Any] | None:
        return await self._handler("fetchrow", sql, args)

    async def fetchval(self, sql: str, *args: Any) -> Any:
        return await self._handler("fetchval", sql, args)


class _FakePoolAcquire:
    def __init__(self, conn: _FakeConn) -> None:
        self._conn = conn

    async def __aenter__(self) -> _FakeConn:
        return self._conn

    async def __aexit__(self, *_args: Any) -> None:
        return None


class _FakePool:
    def __init__(self, conn: _FakeConn) -> None:
        self._conn = conn

    def acquire(self) -> _FakePoolAcquire:
        return _FakePoolAcquire(self._conn)


def _make_settings(*, auth_enforced: bool = True) -> AirlockSettings:
    return AirlockSettings(
        allowed_hosts=["testserver", "localhost", "127.0.0.1"],
        master_key=generate_master_key(),
        auth_enforced=auth_enforced,
        bootstrap_token="test-bootstrap-token-1234",
        embed_base_url="",
        openbao_url="",
    )


def _make_app(settings: AirlockSettings | None = None):
    cfg = settings or _make_settings()
    mock_store = AsyncMock()
    mock_store._pool = None
    mock_store.list_sessions.return_value = []
    mock_store.embedder = AsyncMock()
    mock_store.embedder.base_url = cfg.embed_base_url
    mock_store.embedder.model = cfg.embed_model
    mock_store.embedder.api_key = cfg.embed_api_key
    mock_store.embedder.timeout_seconds = cfg.embed_timeout_seconds
    return create_app(settings=cfg, search_store=mock_store), cfg


def _auth_header(
    cfg: AirlockSettings,
    *,
    sub: str = "admin",
    role: str = "SystemAdmin",
    zones: list[str] | None = None,
) -> dict[str, str]:
    tok = issue_token(
        subject=sub,
        role=role,
        zones=zones or ["*"],
        master_key_b64=cfg.master_key,
    )
    return {"Authorization": f"Bearer {tok}"}


def _generate_self_signed_pem(cn: str = "airlock-test-ca") -> str:
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    subject = issuer = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, cn)])
    now = dt.datetime.now(dt.UTC)
    cert = (
        x509.CertificateBuilder()
        .subject_name(subject)
        .issuer_name(issuer)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - dt.timedelta(days=1))
        .not_valid_after(now + dt.timedelta(days=365))
        .add_extension(x509.BasicConstraints(ca=True, path_length=None), critical=True)
        .sign(key, hashes.SHA256())
    )
    return cert.public_bytes(serialization.Encoding.PEM).decode("utf-8")


def test_alembic_0010_revision_and_ddl() -> None:
    """Verify Alembic 0010 migration metadata and SQL DDL for pam_settings & pam_ca_certs."""
    mig_path = (
        REPO_ROOT / "api" / "alembic" / "versions" / "0010_v2_2_0_admin_console_and_settings.py"
    )
    assert mig_path.is_file()
    spec = importlib.util.spec_from_file_location("mig_0010", mig_path)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    assert mod.revision == "0010_v2_2_0_admin_console_and_settings"
    assert mod.down_revision == "0009_v2_1_1_p0_security_closure"

    executed: list[str] = []
    with patch("alembic.op.execute", side_effect=lambda sql: executed.append(str(sql))):
        mod.upgrade()
        assert any("pam_settings" in s for s in executed)
        assert any("pam_ca_certs" in s for s in executed)
        executed.clear()
        mod.downgrade()
        assert any("DROP TABLE IF EXISTS pam_ca_certs" in s for s in executed)
        assert any("DROP TABLE IF EXISTS pam_settings" in s for s in executed)


def test_setup_wizard_open_on_fresh_install_and_409_after_initialize() -> None:
    """A fresh install has the env bootstrap admin but setup is not complete until recorded.

    v2.2.0 treated "any user exists" as setup complete, which closed the wizard on every
    real stack because the bootstrap admin is always seeded. Completion is now recorded
    state: open on a fresh install, guarded by the bootstrap token, 409 afterwards.
    """
    app, cfg = _make_app()
    with TestClient(app) as client:
        # 1. Fresh install: the bootstrap admin exists, the wizard is still open
        st = client.get("/api/v1/setup/status")
        assert st.status_code == 200
        body = st.json()
        assert body["setup_complete"] is False
        assert body["seeded_users"] == 1
        assert body["bootstrap_admin_username"] == cfg.bootstrap_admin_username
        assert set(body["checks"].keys()) == {
            "postgres",
            "redis",
            "master_key",
            "embedder",
            "openbao",
        }
        assert body["checks"]["master_key"] is True

        # Invalid bootstrap token -> 403
        bad_tok = client.post(
            "/api/v1/setup/initialize",
            headers={"X-Airlock-Bootstrap-Token": "wrong-token"},
            json={
                "admin_password": "FreshAdmin!Pass2026#",
                "organization_name": "Nordic Grid Co-op",
                "public_url": "https://pam.nordicgrid.eu",
                "sector_pack": "electric_coop",
                "enroll_totp": True,
            },
        )
        assert bad_tok.status_code == 403

        # Valid bootstrap token -> guided setup sets a new admin password
        ok = client.post(
            "/api/v1/setup/initialize",
            headers={"X-Airlock-Bootstrap-Token": cfg.bootstrap_token},
            json={
                "admin_password": "FreshAdmin!Pass2026#",
                "organization_name": "Nordic Grid Co-op",
                "public_url": "https://pam.nordicgrid.eu",
                "sector_pack": "electric_coop",
                "enroll_totp": True,
            },
        )
        assert ok.status_code == 200
        init_body = ok.json()
        assert init_body["setup_complete"] is True
        assert init_body["admin_username"] == "admin"
        assert init_body["sector_pack"] == "electric_coop"
        assert init_body["organization_name"] == "Nordic Grid Co-op"
        assert init_body["public_url"] == "https://pam.nordicgrid.eu"
        assert init_body["totp_enrollment"] is not None
        assert init_body["totp_enrollment"]["otpauth_uri"].startswith("otpauth://totp/")

        # Setup status is now complete, hides the bootstrap username, and repeats 409
        after = client.get("/api/v1/setup/status")
        assert after.status_code == 200
        assert after.json()["setup_complete"] is True
        assert "bootstrap_admin_username" not in after.json()

        repeat = client.post(
            "/api/v1/setup/initialize",
            headers={"X-Airlock-Bootstrap-Token": cfg.bootstrap_token},
            json={
                "admin_password": "Another!Password2026",
                "organization_name": "Other",
                "public_url": "https://other.eu",
            },
        )
        assert repeat.status_code == 409

        # Admin signs in with the password set during setup; the env default no longer works
        login = client.post(
            "/api/v1/auth/login",
            json={"username": "admin", "password": "FreshAdmin!Pass2026#"},
        )
        assert login.status_code == 200
        assert login.json()["status"] == "authenticated"
        assert login.json()["password_change_required"] is False
        old = client.post(
            "/api/v1/auth/login",
            json={"username": "admin", "password": cfg.bootstrap_admin_password},
        )
        assert old.status_code == 401


@pytest.mark.asyncio
async def test_runtime_settings_pg_persistence_and_hot_reload() -> None:
    """Verify pam_settings secret encryption, masking, PG persistence, and hot-reload."""
    settings_rows: dict[str, dict[str, Any]] = {}
    cert_rows: dict[str, dict[str, Any]] = {}
    runtime_state: dict[str, Any] = {}

    async def pg_handler(op: str, sql: str, args: tuple[Any, ...]) -> Any:
        if op == "execute" and "INSERT INTO pam_settings" in sql:
            settings_rows[args[0]] = {
                "key": args[0],
                "category": args[1],
                "value_json": json.loads(args[2]) if isinstance(args[2], str) else args[2],
                "secret_encrypted": args[3],
                "updated_by": args[4],
            }
        elif op == "fetch" and "FROM pam_settings" in sql:
            return list(settings_rows.values())
        elif op == "execute" and "INSERT INTO pam_ca_certs" in sql:
            cert_rows[args[0]] = {
                "id": args[0],
                "name": args[1],
                "pem_bundle": args[2],
                "sha256": args[3],
                "enabled": args[4],
                "created_at": dt.datetime.now(dt.UTC),
            }
        elif op == "execute" and "DELETE FROM pam_ca_certs" in sql:
            cert_rows.pop(args[0], None)
        elif op == "fetch" and "FROM pam_ca_certs" in sql:
            return list(cert_rows.values())
        elif op == "execute" and "INSERT INTO pam_runtime_state" in sql:
            runtime_state[args[0]] = json.loads(args[1]) if isinstance(args[1], str) else args[1]
        elif op == "fetchrow" and "FROM pam_runtime_state" in sql:
            key = args[0]
            if key in runtime_state:
                return {"value_json": runtime_state[key]}
        return None

    fake_pool = _FakePool(_FakeConn(pg_handler))
    app, cfg = _make_app()
    admin_hdr = _auth_header(cfg, sub="admin", role="SystemAdmin")
    op_hdr = _auth_header(cfg, sub="marco", role="Operator")

    with TestClient(app) as client:
        app.state.airlock.runtime_settings.attach_pool(fake_pool)
        await app.state.airlock.runtime_settings.ensure_schema_and_load(cfg)

        # Operator denied 403, anonymous 401
        assert client.get("/api/v1/admin/settings").status_code == 401
        assert client.get("/api/v1/admin/settings", headers=op_hdr).status_code == 403

        # Update settings across SIEM, OpenBao, ITSM, AI, RateLimiter
        put_resp = client.put(
            "/api/v1/admin/settings",
            headers=admin_hdr,
            json={
                "settings": {
                    "organization_name": "Rhine Water Utility",
                    "siem_webhook_url": "https://siem.rhine.local/events",
                    "siem_splunk_hec_url": "https://splunk.rhine.local:8088",
                    "siem_splunk_hec_token": "splunk-secret-token-999",
                    "openbao_url": "https://bao.rhine.local:8200",
                    "openbao_token": "hvs.openbao-token-xyz",
                    "openbao_mount": "kv-airlock",
                    "ticket_provider": "github",
                    "ticket_github_repo": "eigenia/ops-tickets",
                    "ticket_github_token": "ghp_secret_123",
                    "chatops_webhook_url": "https://chat.rhine.local/hook",
                    "llm_base_url": "http://localhost:11434/v1",
                    "llm_model": "qwen3:14b",
                    "embed_base_url": "http://localhost:11434/v1",
                    "embed_model": "qwen3-embedding:4b",
                    "login_max_attempts": 8,
                    "login_window_seconds": 600,
                }
            },
        )
        assert put_resp.status_code == 200
        put_data = put_resp.json()
        assert "openbao_url" in put_data["updated"]
        assert "openbao" in put_data["hot_reloaded"]
        assert "siem" in put_data["hot_reloaded"]
        assert "itsm" in put_data["hot_reloaded"]
        assert "login_limiter" in put_data["hot_reloaded"]

        # Verify hot reload took effect immediately on state
        state = app.state.airlock
        assert isinstance(state.vault_store.backend, OpenBaoVault)
        assert state.vault_store.backend.mount == "kv-airlock"
        assert state.login_limiter.max_attempts == 8
        assert state.login_limiter.window_seconds == 600
        assert state.ticket_provider.name == "github"
        assert state.search_store.embedder.model == "qwen3-embedding:4b"
        assert state.settings.llm_model == "qwen3:14b"

        # Verify secrets encrypted in PG18 and masked in GET
        assert settings_rows["openbao_token"]["secret_encrypted"].startswith("v1:")
        assert settings_rows["siem_splunk_hec_token"]["secret_encrypted"].startswith("v1:")

        get_resp = client.get("/api/v1/admin/settings", headers=admin_hdr)
        assert get_resp.status_code == 200
        get_data = get_resp.json()
        assert "openbao_token" in get_data["masked_secrets"]
        assert get_data["categories"]["vault"]["openbao_token"] == "***"
        assert get_data["categories"]["siem"]["siem_splunk_hec_token"] == "***"

        # Saving "***" placeholder must NOT overwrite real secret
        noop_resp = client.put(
            "/api/v1/admin/settings",
            headers=admin_hdr,
            json={"settings": {"openbao_token": "***", "organization_name": "Rhine Water 2"}},
        )
        assert noop_resp.status_code == 200
        assert state.settings.openbao_token == "hvs.openbao-token-xyz"

        # CA Certs CRUD & validation
        bad_cert = client.post(
            "/api/v1/admin/ca-certs",
            headers=admin_hdr,
            json={"name": "Bad CA", "pem_bundle": "not-a-cert"},
        )
        assert bad_cert.status_code == 400

        pem = _generate_self_signed_pem("Rhine Root CA")
        add_cert = client.post(
            "/api/v1/admin/ca-certs",
            headers=admin_hdr,
            json={"name": "Rhine Root CA", "pem_bundle": pem},
        )
        assert add_cert.status_code == 200
        cert_out = add_cert.json()
        assert len(cert_out["sha256"]) == 64

        certs_list = client.get("/api/v1/admin/ca-certs", headers=admin_hdr)
        assert certs_list.status_code == 200
        assert any(c["id"] == cert_out["id"] for c in certs_list.json())

        del_cert = client.delete(f"/api/v1/admin/ca-certs/{cert_out['id']}", headers=admin_hdr)
        assert del_cert.status_code == 200
        assert del_cert.json()["deleted"] is True


def test_admin_diagnostics_and_ssh_key_rotation() -> None:
    """Verify diagnostics endpoint and SSH host key / CA rotation endpoints."""
    app, cfg = _make_app()
    admin_hdr = _auth_header(cfg, sub="admin", role="SystemAdmin")
    with TestClient(app) as client:
        diag1 = client.get("/api/v1/admin/diagnostics", headers=admin_hdr)
        assert diag1.status_code == 200
        d1 = diag1.json()
        assert d1["version"] == "2.6.1"
        assert d1["sbom_components"] >= 1
        assert d1["sbom_violations"] == 0
        assert d1["ssh_host_fingerprint"].startswith("SHA256:")
        assert d1["ssh_ca_public_key"].startswith("ssh-ed25519 ")
        assert isinstance(d1["telemetry_queue_depth"], int)
        assert isinstance(d1["active_sessions"], int)
        assert isinstance(d1["ha"], dict)

        rot_host = client.post("/api/v1/admin/ssh-host-keys/rotate", headers=admin_hdr)
        assert rot_host.status_code == 200
        new_host_fp = rot_host.json()["fingerprint"]
        assert new_host_fp != d1["ssh_host_fingerprint"]

        rot_ca = client.post("/api/v1/admin/ssh-ca/rotate", headers=admin_hdr)
        assert rot_ca.status_code == 200
        new_ca_pub = rot_ca.json()["ssh_ca_public_key"]
        assert new_ca_pub != d1["ssh_ca_public_key"]

        diag2 = client.get("/api/v1/admin/diagnostics", headers=admin_hdr)
        assert diag2.json()["ssh_host_fingerprint"] == new_host_fp
        assert diag2.json()["ssh_ca_public_key"] == new_ca_pub


def test_users_crud_me_permissions_passkey_delete_and_password_change() -> None:
    """Verify /auth/me permissions, full user CRUD without secret leakage, and passkey delete."""
    app, cfg = _make_app()
    admin_hdr = _auth_header(cfg, sub="admin", role="SystemAdmin")
    op_hdr = _auth_header(cfg, sub="marco", role="Operator")

    with TestClient(app) as client:
        me_op = client.get("/api/v1/auth/me", headers=op_hdr)
        assert me_op.status_code == 200
        assert me_op.json()["permissions"] == sorted(ROLE_PERMISSIONS["Operator"])

        # Create Operator user marco
        created = client.post(
            "/api/v1/auth/users",
            headers=admin_hdr,
            json={
                "username": "marco",
                "display_name": "Marco Operator",
                "role": "Operator",
                "zones": ["eu-prod"],
                "password": "Marco!Password2026",
            },
        )
        assert created.status_code == 200
        c_body = created.json()
        assert c_body["username"] == "marco"
        for forbidden in ("password_hash", "totp_encrypted_secret", "recovery_hashes"):
            assert forbidden not in c_body

        # List users never leaks hashes/secrets
        listed = client.get("/api/v1/auth/users", headers=admin_hdr)
        assert listed.status_code == 200
        for user_row in listed.json():
            for forbidden in ("password_hash", "totp_encrypted_secret", "recovery_hashes"):
                assert forbidden not in user_row

        # Patch user
        patched = client.patch(
            "/api/v1/auth/users/marco",
            headers=admin_hdr,
            json={"display_name": "Marco Senior Ops", "zones": ["eu-prod", "ot-scada"]},
        )
        assert patched.status_code == 200
        assert patched.json()["display_name"] == "Marco Senior Ops"
        assert "ot-scada" in patched.json()["zones"]

        # Enroll TOTP for marco then admin resets MFA
        enr = client.post("/api/v1/auth/totp/enroll", headers=op_hdr, json={"username": "marco"})
        assert enr.status_code == 200
        reset = client.post("/api/v1/auth/users/marco/reset-mfa", headers=admin_hdr)
        assert reset.status_code == 200
        assert reset.json()["totp_enabled"] is False

        # Self password change (wrong current password -> 401, valid -> 200)
        bad_pw = client.post(
            "/api/v1/auth/users/me/password",
            headers=op_hdr,
            json={"current_password": "Wrong!Password2026", "new_password": "Marco!NewPass2026#"},
        )
        assert bad_pw.status_code == 401

        ok_pw = client.post(
            "/api/v1/auth/users/me/password",
            headers=op_hdr,
            json={"current_password": "Marco!Password2026", "new_password": "Marco!NewPass2026#"},
        )
        assert ok_pw.status_code == 200

        # Add a passkey for marco; non-owner non-admin cannot delete (403); owner can delete
        chal = client.post(
            "/api/v1/auth/passkey/challenge",
            headers=op_hdr,
            json={"username": "marco"},
        ).json()
        import base64

        cdj = base64.urlsafe_b64encode(
            json.dumps(
                {
                    "type": "webauthn.create",
                    "challenge": chal["challenge_b64url"],
                    "origin": cfg.public_url,
                }
            ).encode()
        ).decode()
        reg = client.post(
            "/api/v1/auth/passkey/register",
            headers=op_hdr,
            json={
                "username": "marco",
                "credential_id": "cred-marco-1",
                "client_data_json_b64": cdj,
                "public_key_pem": "pk-pem",
                "device_label": "YubiKey 5C",
            },
        )
        assert reg.status_code == 200

        elena_hdr = _auth_header(cfg, sub="elena", role="Approver")
        forbidden_del = client.delete("/api/v1/auth/passkeys/cred-marco-1", headers=elena_hdr)
        assert forbidden_del.status_code == 403

        ok_del_pk = client.delete("/api/v1/auth/passkeys/cred-marco-1", headers=op_hdr)
        assert ok_del_pk.status_code == 200

        # Delete user marco
        del_user = client.delete("/api/v1/auth/users/marco", headers=admin_hdr)
        assert del_user.status_code == 200


def test_assets_ltree_vault_connect_profile_shares_storage_policies_sessions_audits() -> None:
    """Verify full v2.2.0 CRUD across assets, vault, connect-profile, shares, policies, audits."""
    app, cfg = _make_app()
    admin_hdr = _auth_header(cfg, sub="admin", role="SystemAdmin")
    op_hdr = _auth_header(cfg, sub="marco", role="Operator", zones=["eu-prod", "ot-scada"])

    with TestClient(app) as client:
        # 1. Asset tree node CRUD
        node_add = client.post(
            "/api/v1/assets/nodes",
            headers=admin_hdr,
            json={
                "id": "node-substation",
                "name": "Substation 4",
                "path": "eigenia.ot_scada.sub4",
                "zone": "ot-scada",
            },
        )
        assert node_add.status_code == 200
        node_patch = client.patch(
            "/api/v1/assets/nodes/node-substation",
            headers=admin_hdr,
            json={"name": "Substation 4B"},
        )
        assert node_patch.status_code == 200
        assert node_patch.json()["name"] == "Substation 4B"

        # 2. Asset create/patch/delete with 9 v2.1 OT fields
        asset_add = client.post(
            "/api/v1/assets",
            headers=admin_hdr,
            json={
                "id": "ast:plc-sub4",
                "node_id": "node-substation",
                "name": "PLC Substation 4",
                "address": "172.30.4.10:502",
                "zone": "ot-scada",
                "gateway": "ot-airgap-gw",
                "protocols": ["SSH/SFTP", "HTTP Admin"],
                "platform": "Linux/OT",
                "criticality": 95,
                "read_only": True,
                "http_url": "https://172.30.4.10:8443",
                "serial_host": "172.30.4.11",
                "serial_port": 4001,
                "historian_engine": "pi_web_api",
                "historian_dsn_ref": "https://pi.ot.local/piwebapi",
                "ssh_host_key_fingerprint": "SHA256:abc",
                "rotation_protocol": "ssh_ca",
                "rotation_meta": {"port": 22},
            },
        )
        assert asset_add.status_code == 200
        asset_patch = client.patch(
            "/api/v1/assets/ast:plc-sub4",
            headers=admin_hdr,
            json={"read_only": False, "serial_port": 4002},
        )
        assert asset_patch.status_code == 200
        assert asset_patch.json()["read_only"] is False
        assert asset_patch.json()["serial_port"] == 4002

        # 3. Vault account CRUD + rotate + Operator connect-profile
        acc_add = client.post(
            "/api/v1/vault/accounts",
            headers=admin_hdr,
            json={
                "asset_id": "ast:plc-sub4",
                "username": "plc_ops",
                "secret": "InitialPLC!2026",
                "privileged": True,
                "auto_rotate_after_use": False,
            },
        )
        assert acc_add.status_code == 200
        acc_id = acc_add.json()["id"]

        acc_patch = client.patch(
            f"/api/v1/vault/accounts/{acc_id}",
            headers=admin_hdr,
            json={"auto_rotate_after_use": True, "secret": "UpdatedPLC!2026"},
        )
        assert acc_patch.status_code == 200
        assert acc_patch.json()["auto_rotate_after_use"] is True

        # Operator CANNOT call /vault/accounts (403)
        assert client.get("/api/v1/vault/accounts", headers=op_hdr).status_code == 403

        # Operator CAN call /assets/{id}/connect-profile and receives sanitized accounts
        prof = client.get("/api/v1/assets/ast:plc-sub4/connect-profile", headers=op_hdr)
        assert prof.status_code == 200
        p_body = prof.json()
        assert p_body["asset_id"] == "ast:plc-sub4"
        assert p_body["zone"] == "ot-scada"
        assert len(p_body["accounts"]) == 1
        assert p_body["accounts"][0]["username"] == "plc_ops"
        assert "secret" not in p_body["accounts"][0]
        assert "secret_ref" not in p_body["accounts"][0]

        # Rotate account
        rot = client.post(f"/api/v1/vault/accounts/{acc_id}/rotate", headers=admin_hdr)
        assert rot.status_code == 200
        assert rot.json()["rotated"] is True

        # Delete vault account, asset, node
        del_acc = client.delete(f"/api/v1/vault/accounts/{acc_id}", headers=admin_hdr)
        assert del_acc.status_code == 200
        del_ast = client.delete("/api/v1/assets/ast:plc-sub4", headers=admin_hdr)
        assert del_ast.status_code == 200
        del_node = client.delete("/api/v1/assets/nodes/node-substation", headers=admin_hdr)
        assert del_node.status_code == 200

        # 4. Guest shares listing masks non-owner PINs
        shr_admin = client.post(
            "/api/v1/single-use/shares",
            headers=admin_hdr,
            json={"session_id": "ses-1", "host_username": "admin", "vendor_email": "v@example.com"},
        )
        assert shr_admin.status_code == 200
        shares_op = client.get("/api/v1/single-use/shares", headers=op_hdr)
        assert shares_op.status_code == 200
        admin_share_for_op = next(
            s for s in shares_op.json() if s["share_id"] == shr_admin.json()["share_id"]
        )
        assert admin_share_for_op["verification_code"] == "***"

        # 5. Verified storage download
        app.state.airlock.storage_service.put_bytes(
            object_key="recordings/test-dl.cast",
            data=b'{"version":2}\n',
            content_type="application/x-asciicast",
        )
        dl = client.get("/api/v1/storage/files/recordings/test-dl.cast/download", headers=op_hdr)
        assert dl.status_code == 200
        assert dl.content == b'{"version":2}\n'
        assert "attachment;" in dl.headers["content-disposition"]

        missing_dl = client.get(
            "/api/v1/storage/files/recordings/missing.cast/download",
            headers=op_hdr,
        )
        assert missing_dl.status_code == 404

        # 6. Policy DELETE across all 6 kinds + RBAC enforcement
        assert (
            client.delete(
                "/api/v1/policies/login-acls/login-global-default", headers=op_hdr
            ).status_code
            == 403
        )
        for kind, acl_id in (
            ("login-acls", "login-global-default"),
            ("command-acls", "cmd-deny-history-clear"),
            ("clipboard-acls", "clip-ot-restricted"),
            ("file-acls", "file-ot-restricted"),
            ("access-acls", "access-ot-scada"),
            ("asset-permissions", "perm-ops-eu"),
        ):
            res = client.delete(f"/api/v1/policies/{kind}/{acl_id}", headers=admin_hdr)
            assert res.status_code == 200

        # 7. Active sessions endpoint
        guard = SessionGuardStateMachine(session_id="ses-live-1", zone="ot-scada", operator="marco")
        guard.evaluate_command(80, "STEP_UP", "risky")
        app.state.airlock.active_session_guards["ses-live-1"] = guard
        app.state.airlock.koko_active_sessions["ses-live-1"] = {
            "session_id": "ses-live-1",
            "operator": "marco",
            "asset_id": "ast:scada-hmi",
            "zone": "ot-scada",
        }
        active = client.get("/api/v1/sessions/active", headers=op_hdr)
        assert active.status_code == 200
        rows = active.json()
        assert len(rows) == 1
        assert rows[0]["session_id"] == "ses-live-1"
        assert rows[0]["asset_id"] == "ast:scada-hmi"
        assert rows[0]["state"] == "DUAL_WARNING"
        assert rows[0]["countdown_seconds"] == 60
        assert rows[0]["frozen"] is False

        # 8. Audits export JSON attachment & backward-compatible dict
        exp_default = client.get("/api/v1/audits/export?framework=NIS2", headers=admin_hdr)
        assert exp_default.status_code == 200
        assert exp_default.json()["framework"] == "NIS2"

        exp_dl = client.get("/api/v1/audits/export?framework=NIS2&format=json", headers=admin_hdr)
        assert exp_dl.status_code == 200
        assert 'filename="airlock-audit-export.json"' in exp_dl.headers["content-disposition"]
        assert json.loads(exp_dl.content)["framework"] == "NIS2"
        assert __version__ == "2.6.1"


def test_workstation_canvas_meta_and_procedural_background_generator() -> None:
    """Verify /api/v1/meta exposes public workstation canvas fields and procedural plate gen works offline."""
    app, cfg = _make_app()
    admin_hdr = _auth_header(cfg, sub="admin", role="SystemAdmin")
    op_hdr = _auth_header(cfg, sub="marco", role="Operator")

    with TestClient(app) as client:
        meta = client.get("/api/v1/meta")
        assert meta.status_code == 200
        ws = meta.json().get("workstation", {})
        assert ws["background_preset"] == "sapphire-console"
        assert ws["wireframe_enabled"] is True

        # Non-admin denied
        denied = client.post(
            "/api/v1/admin/workstation/generate-background",
            headers=op_hdr,
            json={"prompt": "Substation gallery", "provider": "procedural"},
        )
        assert denied.status_code == 403

        # Admin procedural plate generation updates active org canvas settings
        gen = client.post(
            "/api/v1/admin/workstation/generate-background",
            headers=admin_hdr,
            json={
                "prompt": "Substation concrete control hall",
                "style": "obsidian_substation",
                "theme": "dark",
                "provider": "procedural",
                "save_as_active": True,
            },
        )
        assert gen.status_code == 200
        body = gen.json()
        assert body["ok"] is True
        assert body["provider_used"] == "procedural"
        assert body["data_url"].startswith("data:image/svg+xml;base64,")
        assert body["saved"] is True

        updated_meta = client.get("/api/v1/meta").json()["workstation"]
        assert updated_meta["background_preset"] == "custom"
        assert updated_meta["background_custom_data_url"].startswith("data:image/svg+xml;base64,")

