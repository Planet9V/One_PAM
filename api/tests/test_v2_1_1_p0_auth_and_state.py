"""TDD tests for Airlock v2.1.1 P0-1, P0-6, P0-7, and security hardening regressions."""

from __future__ import annotations

import base64
import datetime as dt
import hashlib
import importlib.util
import json
import time
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pyotp
import pytest
from authlib.jose import JsonWebKey, jwt
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.x509.oid import NameOID
from fastapi.testclient import TestClient
from lxml import etree
from signxml import XMLSigner

from onepam.auth.connectors import AuthProviderConfig
from onepam.auth.ldap_client import LiveLDAPAuthenticator
from onepam.auth.oidc_client import LiveOIDCAuthenticator
from onepam.auth.store import AUTH_SCHEMA_STATEMENTS, AuthStore
from onepam.auth.tokens import issue_token
from onepam.auth.totp import ReplayGuardedTOTP
from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.crypto import EnvelopeCrypto
from onepam.core.factory import create_app
from onepam.mcp.oauth import MCPAgentClient, MCPOAuthManager
from onepam.packs.loader import load_sector_pack
from onepam.routes.packs import load_persisted_sector_pack
from onepam.storage.service import StorageService


class _FakeConn:
    """Minimal asyncpg connection mock recording SQL queries."""

    def __init__(self, handler=None) -> None:
        self.queries: list[tuple[str, tuple]] = []
        self._handler = handler

    async def execute(self, sql: str, *args):
        self.queries.append((sql.strip(), args))
        if self._handler:
            return await self._handler("execute", sql, args)
        return "OK"

    async def fetch(self, sql: str, *args):
        self.queries.append((sql.strip(), args))
        if self._handler:
            return await self._handler("fetch", sql, args)
        return []

    async def fetchrow(self, sql: str, *args):
        self.queries.append((sql.strip(), args))
        if self._handler:
            return await self._handler("fetchrow", sql, args)
        return None

    async def fetchval(self, sql: str, *args):
        self.queries.append((sql.strip(), args))
        if self._handler:
            return await self._handler("fetchval", sql, args)
        return None


class _FakeAcquire:
    def __init__(self, conn: _FakeConn) -> None:
        self._conn = conn

    async def __aenter__(self) -> _FakeConn:
        return self._conn

    async def __aexit__(self, *_args) -> bool:
        return False


class _FakePool:
    def __init__(self, conn: _FakeConn) -> None:
        self._conn = conn

    def acquire(self) -> _FakeAcquire:
        return _FakeAcquire(self._conn)


def _make_client(**extra_settings) -> TestClient:
    extra_settings.setdefault("master_key", generate_master_key())
    settings = AirlockSettings(
        allowed_hosts=["testserver", "localhost", "127.0.0.1"],
        **extra_settings,
    )
    return TestClient(create_app(settings=settings, search_store=AsyncMock()))


def _make_self_signed_rsa_cert(common_name: str = "eigenia-idp") -> tuple[str, str]:
    priv = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    subject = issuer = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, common_name)])
    now = dt.datetime.now(dt.UTC)
    cert = (
        x509.CertificateBuilder()
        .subject_name(subject)
        .issuer_name(issuer)
        .public_key(priv.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - dt.timedelta(minutes=5))
        .not_valid_after(now + dt.timedelta(days=30))
        .sign(priv, hashes.SHA256())
    )
    return (
        priv.private_bytes(
            serialization.Encoding.PEM,
            serialization.PrivateFormat.PKCS8,
            serialization.NoEncryption(),
        ).decode("utf-8"),
        cert.public_bytes(serialization.Encoding.PEM).decode("utf-8"),
    )


def _sign_saml_xml(priv_pem: str, cert_pem: str, *, subject: str) -> str:
    raw_saml = etree.fromstring(
        (
            '<samlp:Response xmlns:samlp="urn:oasis:names:tc:SAML:2.0:protocol" '
            'xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion" ID="_resp1">'
            "<saml:Issuer>https://sso.eigenia.internal/idp/saml2</saml:Issuer>"
            '<saml:Assertion ID="_a1"><saml:Subject>'
            f"<saml:NameID>{subject}</saml:NameID>"
            "</saml:Subject></saml:Assertion></samlp:Response>"
        ).encode()
    )
    signed_doc = XMLSigner().sign(raw_saml, key=priv_pem, cert=cert_pem)
    return etree.tostring(signed_doc, encoding="unicode")


def test_p0_1_saml_rejects_caller_cert_and_requires_pinned_cfg() -> None:
    """P0-1: SAML ACS rejects caller-supplied idp_x509_cert_pem and unconfigured providers."""
    priv_trusted, cert_trusted = _make_self_signed_rsa_cert("trusted-idp")
    priv_attacker, cert_attacker = _make_self_signed_rsa_cert("attacker-idp")

    trusted_xml = _sign_saml_xml(priv_trusted, cert_trusted, subject="elena@eigenia.eu")
    attacker_xml = _sign_saml_xml(priv_attacker, cert_attacker, subject="admin@attacker.tld")

    with _make_client() as client:
        # Unconfigured SAML provider (no pinned cert on cfg) must fail closed (400)
        unconfigured = client.post(
            "/api/v1/auth/saml/acs",
            json={"saml_response": trusted_xml},
        )
        assert unconfigured.status_code == 400

        # Caller supplying idp_x509_cert_pem override must be strictly rejected (400)
        forged_override = client.post(
            "/api/v1/auth/saml/acs",
            json={"saml_response": attacker_xml, "idp_x509_cert_pem": cert_attacker},
        )
        assert forged_override.status_code == 400
        assert "forbidden" in forged_override.json()["detail"].lower()

        # Pin trusted cert on AuthProviderConfig -> trusted assertion succeeds, attacker fails (401)
        upsert = client.post(
            "/api/v1/auth/providers",
            json={
                "id": "idp-eu-saml",
                "name": "Enterprise Okta / ADFS (SAML 2.0)",
                "kind": "saml",
                "endpoint": "https://sso.eigenia.internal/idp/saml2",
                "client_id": "urn:eigenia:airlock:sp",
                "idp_x509_cert_pem": cert_trusted,
            },
        )
        assert upsert.status_code == 200
        assert upsert.json()["idp_x509_cert_pem"] == cert_trusted

        ok = client.post("/api/v1/auth/saml/acs", json={"saml_response": trusted_xml})
        assert ok.status_code == 200
        assert ok.json()["username"] == "elena@eigenia.eu"

        # Attacker-signed assertion without override cannot bypass pinned cert
        rejected = client.post("/api/v1/auth/saml/acs", json={"saml_response": attacker_xml})
        assert rejected.status_code == 401


@pytest.mark.asyncio
async def test_p0_1_oidc_rejects_caller_overrides_and_enforces_iss_aud() -> None:
    """P0-1: OIDC rejects caller endpoint overrides and enforces iss and aud claims."""
    rsa_key = JsonWebKey.generate_key("RSA", 2048, is_private=True)
    pub_jwk = rsa_key.as_dict(is_private=False)
    pub_jwk["kid"] = "kid-p01"

    def _make_id_token(*, iss: str, aud: str | list[str]) -> str:
        return jwt.encode(
            {"alg": "RS256", "kid": "kid-p01"},
            {
                "sub": "sre-alice",
                "email": "alice@eigenia.eu",
                "groups": ["Airlock-Admins"],
                "iss": iss,
                "aud": aud,
                "exp": int(time.time()) + 300,
            },
            rsa_key,
        ).decode("utf-8")

    cfg = AuthProviderConfig(
        id="idp-entra-oidc",
        name="Entra",
        kind="oidc",
        endpoint="https://login.microsoftonline.com/eigenia-tenant/v2.0",
        client_id="eigenia-airlock-sp",
        group_role_map={"Airlock-Admins": "SystemAdmin"},
        token_endpoint="https://login.microsoftonline.com/eigenia-tenant/oauth2/v2.0/token",
        jwks_uri="https://login.microsoftonline.com/eigenia-tenant/discovery/v2.0/keys",
        issuer="https://login.microsoftonline.com/eigenia-tenant/v2.0",
    )
    auth = LiveOIDCAuthenticator(cfg, redirect_uri="https://airlock.eigenia.eu/auth/callback")

    def _mock_http(id_tok: str):
        fake_http = MagicMock()
        fake_http.__aenter__ = AsyncMock(return_value=fake_http)
        fake_http.__aexit__ = AsyncMock(return_value=None)
        fake_http.post = AsyncMock(
            return_value=SimpleNamespace(
                raise_for_status=lambda: None,
                json=lambda: {"id_token": id_tok, "access_token": "at"},
            )
        )
        fake_http.get = AsyncMock(
            return_value=SimpleNamespace(
                raise_for_status=lambda: None,
                json=lambda: {"keys": [pub_jwk]},
            )
        )
        return fake_http

    # Wrong issuer rejected
    bad_iss = _make_id_token(iss="https://evil.attacker.tld", aud="eigenia-airlock-sp")
    with (
        patch("onepam.auth.oidc_client.httpx.AsyncClient", return_value=_mock_http(bad_iss)),
        pytest.raises(ValueError, match="issuer"),
    ):
        await auth.exchange_and_verify(code="c1", code_verifier="v" * 44)

    # Wrong audience rejected
    bad_aud = _make_id_token(
        iss="https://login.microsoftonline.com/eigenia-tenant/v2.0",
        aud="other-client-id",
    )
    with (
        patch("onepam.auth.oidc_client.httpx.AsyncClient", return_value=_mock_http(bad_aud)),
        pytest.raises(ValueError, match="audience"),
    ):
        await auth.exchange_and_verify(code="c1", code_verifier="v" * 44)

    # Matching iss & aud succeeds
    good_tok = _make_id_token(
        iss="https://login.microsoftonline.com/eigenia-tenant/v2.0",
        aud=["eigenia-airlock-sp"],
    )
    with patch("onepam.auth.oidc_client.httpx.AsyncClient", return_value=_mock_http(good_tok)):
        res = await auth.exchange_and_verify(code="c1", code_verifier="v" * 44)
        assert res.username == "alice@eigenia.eu"
        assert res.role == "SystemAdmin"

    # Route rejects caller-supplied token_endpoint / jwks_uri overrides with HTTP 400
    with _make_client() as client:
        for override in (
            {"token_endpoint": "https://evil.tld/token"},
            {"jwks_uri": "https://evil.tld/jwks"},
        ):
            bad_route = client.post(
                "/api/v1/auth/oidc/callback",
                json={"code": "c1", "code_verifier": "v" * 44, **override},
            )
            assert bad_route.status_code == 400


def test_p0_1_radius_prefers_stored_shared_secret() -> None:
    """P0-1: RADIUS login prefers stored cfg.radius_shared_secret over caller shared_secret."""
    with _make_client() as client:
        upsert = client.post(
            "/api/v1/auth/providers",
            json={
                "id": "idp-ot-radius",
                "name": "OT-SCADA RADIUS Challenge MFA",
                "kind": "radius",
                "endpoint": "radius01.ot.eigenia.internal:1812",
                "radius_shared_secret": "pinned-server-radius-secret",
            },
        )
        assert upsert.status_code == 200
        captured_secrets: list[bytes] = []

        class _FakeRadius:
            def __init__(self, config, *, shared_secret: str) -> None:
                captured_secrets.append(shared_secret.encode("utf-8"))

            async def authenticate(self, **_kwargs):
                return SimpleNamespace(status="accept", username="marco", reply_message="OK")

        with patch("onepam.routes.auth.LiveRADIUSAuthenticator", _FakeRadius):
            res = client.post(
                "/api/v1/auth/radius/login",
                json={
                    "username": "marco",
                    "password": "otp",
                    "shared_secret": "attacker-supplied-secret",
                },
            )
            assert res.status_code == 200
            assert captured_secrets == [b"pinned-server-radius-secret"]


@pytest.mark.asyncio
async def test_p0_1_auth_store_persists_and_hydrates_trust_anchors() -> None:
    """P0-1 & P0-7: AuthStore persists trust-anchor columns and pam_password_history DDL."""
    assert any("pam_password_history" in stmt for stmt in AUTH_SCHEMA_STATEMENTS)
    stored_rows: dict[str, dict] = {}

    async def handler(op: str, sql: str, args: tuple):
        if op == "execute" and "INSERT INTO pam_auth_providers" in sql:
            stored_rows[args[0]] = {
                "id": args[0],
                "name": args[1],
                "kind": args[2],
                "enabled": args[3],
                "verify_ssl": args[4],
                "endpoint": args[5],
                "failover_endpoint": args[6],
                "client_id": args[7],
                "group_role_map": json.loads(args[8]),
                "mfa_challenge_enabled": args[9],
                "idp_x509_cert_pem": args[10],
                "token_endpoint": args[11],
                "jwks_uri": args[12],
                "issuer": args[13],
                "radius_shared_secret": args[14],
            }
        elif op == "fetch" and "FROM pam_auth_providers" in sql:
            return list(stored_rows.values())
        return None

    store1 = AuthStore(crypto=EnvelopeCrypto(generate_master_key()))
    store1.attach_pool(_FakePool(_FakeConn(handler)))
    await store1.upsert_provider(
        AuthProviderConfig(
            id="idp-eu-saml",
            name="Okta SAML",
            kind="saml",
            endpoint="https://sso.eigenia.internal/idp/saml2",
            idp_x509_cert_pem="-----BEGIN CERTIFICATE-----\nTEST\n-----END CERTIFICATE-----",
            issuer="https://sso.eigenia.internal/idp/saml2",
        )
    )

    store2 = AuthStore(crypto=EnvelopeCrypto(generate_master_key()))
    store2.attach_pool(_FakePool(_FakeConn(handler)))
    providers = await store2.list_providers()
    saml = next(p for p in providers if p.id == "idp-eu-saml")
    assert "BEGIN CERTIFICATE" in saml.idp_x509_cert_pem
    assert saml.issuer == "https://sso.eigenia.internal/idp/saml2"


def test_p0_6_ot_break_glass_audit_event_no_typeerror() -> None:
    """P0-6: OT break-glass ITSM bypass records valid audit event without TypeError crash."""
    with _make_client() as client:
        ticket_provider = client.app.state.airlock.ticket_provider
        with patch.object(
            ticket_provider,
            "verify_ticket",
            side_effect=ConnectionError("ITSM unreachable"),
        ):
            res = client.post(
                "/api/v1/jit/requests",
                json={
                    "requester": "elena",
                    "asset_id": "ast:scada-hmi",
                    "zone": "ot-scada",
                    "workflow_id": "wf-ot-4eyes",
                    "ticket_ref": "CHG-911",
                    "reason": "Emergency substation feeder trip recovery",
                },
            )
            assert res.status_code == 200
            events = client.app.state.airlock.audit_service.list_events()
            bypass_ev = [ev for ev in events if ev.action == "JIT_BREAK_GLASS_TICKET_BYPASS"]
            assert len(bypass_ev) == 1
            assert bypass_ev[0].event_category == "workflow"
            assert bypass_ev[0].zone == "ot-scada"
            assert bypass_ev[0].payload["bypass"] == "ot_emergency"


@pytest.mark.asyncio
async def test_p0_7_storage_service_avoids_startup_oom_preload(tmp_path: Path) -> None:
    """P0-7: StorageService.ensure_schema_and_load does NOT preload blob_b64 into _memory_blobs."""
    crypto = EnvelopeCrypto(generate_master_key())
    seed_storage = StorageService(root_dir=str(tmp_path), crypto=crypto)
    payload = b'{"event":"big-recording"}\n'
    meta = seed_storage.put_bytes(object_key="replays/ses-oom.cast.enc", data=payload)
    envelope = (tmp_path / "replays/ses-oom.cast.enc").read_text(encoding="utf-8")
    blob_b64 = base64.b64encode(envelope.encode("utf-8")).decode("ascii")

    row = {
        "id": meta.id,
        "object_key": "replays/ses-oom.cast.enc",
        "storage_uri": "airlock-enc://replays/ses-oom.cast.enc",
        "content_type": "application/x-asciicast",
        "size_bytes": len(payload),
        "sha256": hashlib.sha256(payload).hexdigest(),
        "encrypted": True,
        "storage_backend": "local",
        "blob_b64": blob_b64,
        "created_at": dt.datetime.now(dt.UTC),
    }

    async def handler(op: str, sql: str, args: tuple):
        if op == "fetch" and "FROM stored_files" in sql:
            # Ensure metadata query does not select blob_b64 across all rows
            assert "blob_b64" not in sql
            return [row]
        if (
            op == "fetchrow"
            and "FROM stored_files" in sql
            and args == ("replays/ses-oom.cast.enc",)
        ):
            return row
        return None

    # Boot into a clean directory so only PG18 has the blob
    empty_dir = tmp_path / "cold-boot"
    empty_dir.mkdir()
    cold_storage = StorageService(root_dir=str(empty_dir), crypto=crypto)
    cold_storage.attach_pool(_FakePool(_FakeConn(handler)))
    await cold_storage.ensure_schema_and_load()

    assert len(cold_storage.list_files()) == 1
    assert cold_storage._memory_blobs == {}

    # On-demand fetch decrypts from PG18 without caching unboundedly in _memory_blobs
    restored = await cold_storage.get_bytes_async("replays/ses-oom.cast.enc")
    assert restored == payload
    assert cold_storage._memory_blobs == {}


@pytest.mark.asyncio
async def test_p0_7_packs_mcp_and_totp_persistence() -> None:
    """P0-7: Sector pack runtime state, MCP OAuth clients, and TOTP consumed steps persist."""
    runtime_state: dict[str, str] = {}

    async def pack_handler(op: str, sql: str, args: tuple):
        if op == "execute" and "INSERT INTO pam_runtime_state" in sql:
            runtime_state["active_sector_pack"] = args[0]
        elif op == "fetchrow" and "FROM pam_runtime_state" in sql:
            if "active_sector_pack" in runtime_state:
                return {"value_json": runtime_state["active_sector_pack"]}
        return None

    pack_pool = _FakePool(_FakeConn(pack_handler))
    with _make_client() as client:
        client.app.state.airlock.board_store.attach_pool(pack_pool)
        res = client.post("/api/v1/packs/activate", json={"pack_id": "electric_coop"})
        assert res.status_code == 200

    assert await load_persisted_sector_pack(pack_pool) == "electric_coop"

    # MCP OAuth PG18 persistence
    mcp_rows: dict[str, dict] = {}

    async def mcp_handler(op: str, sql: str, args: tuple):
        if op == "execute" and "INSERT INTO pam_mcp_clients" in sql:
            mcp_rows[args[0]] = {
                "client_id": args[0],
                "name": args[1],
                "agent_type": args[2],
                "allowed_zones": json.loads(args[3]),
                "scopes": json.loads(args[4]),
                "require_pkce": args[5],
            }
        elif op == "fetch" and "FROM pam_mcp_clients" in sql:
            return list(mcp_rows.values())
        return None

    mcp_pool = _FakePool(_FakeConn(mcp_handler))
    mcp1 = MCPOAuthManager(master_key_b64=generate_master_key())
    mcp1.attach_pool(mcp_pool)
    await mcp1.ensure_schema_and_load()
    await mcp1.upsert_client(
        MCPAgentClient(
            client_id="mcp-custom-sre",
            name="Custom SRE Bot",
            agent_type="custom",
            allowed_zones=["ot-scada"],
        )
    )

    mcp2 = MCPOAuthManager(master_key_b64=generate_master_key())
    mcp2.attach_pool(mcp_pool)
    await mcp2.ensure_schema_and_load()
    assert any(c.client_id == "mcp-custom-sre" for c in mcp2.list_clients())

    # TOTP replay guard persisted across fresh instances via PG18 and Redis SETNX
    consumed_pg: set[tuple[str, int]] = set()

    async def totp_handler(op: str, sql: str, args: tuple):
        if op == "fetchrow" and "INSERT INTO pam_totp_consumed_steps" in sql:
            key = (args[0], int(args[1]))
            if key in consumed_pg:
                return None
            consumed_pg.add(key)
            return {"time_step": int(args[1])}
        return None

    totp_pool = _FakePool(_FakeConn(totp_handler))
    crypto = EnvelopeCrypto(generate_master_key())
    t1 = ReplayGuardedTOTP()
    t1.attach_pool(totp_pool)
    bundle = t1.enroll(username="elena", crypto=crypto)
    secret = crypto.decrypt_secret(bundle.encrypted_secret, aad="onepam:totp:elena")
    now = 1_760_000_010
    code = pyotp.TOTP(secret).at(now)

    assert await t1.verify_with_replay_guard_async(
        username="elena",
        encrypted_secret=bundle.encrypted_secret,
        code=code,
        crypto=crypto,
        now_ts=now,
    )
    # Fresh instance (simulating restart/replica) must reject same code via PG18
    t2 = ReplayGuardedTOTP()
    t2.attach_pool(totp_pool)
    assert not await t2.verify_with_replay_guard_async(
        username="elena",
        encrypted_secret=bundle.encrypted_secret,
        code=code,
        crypto=crypto,
        now_ts=now,
    )

    # Redis SETNX TTL 90s check
    redis_keys: dict[str, int] = {}

    class _FakeRedis:
        async def set(self, key: str, value: str, *, ex: int | None = None, nx: bool = False):
            if nx and key in redis_keys:
                return False
            redis_keys[key] = ex or 0
            return True

        async def aclose(self) -> None:
            return None

    t3 = ReplayGuardedTOTP()
    t3.attach_redis("redis://localhost:6379/0")
    t4 = ReplayGuardedTOTP()
    t4.attach_redis("redis://localhost:6379/0")
    with patch("onepam.auth.totp.aioredis.from_url", return_value=_FakeRedis()):
        assert await t3.verify_with_replay_guard_async(
            username="elena",
            encrypted_secret=bundle.encrypted_secret,
            code=code,
            crypto=crypto,
            now_ts=now,
        )
        assert any(ttl == 90 for ttl in redis_keys.values())
        assert not await t4.verify_with_replay_guard_async(
            username="elena",
            encrypted_secret=bundle.encrypted_secret,
            code=code,
            crypto=crypto,
            now_ts=now,
        )


def test_p0_7_alembic_0009_migration_exists_and_executes_ddl() -> None:
    """P0-7: Alembic 0009 migration extends pam_auth_providers and adds P0-7 state tables."""
    mig_path = (
        Path(__file__).resolve().parents[1]
        / "alembic"
        / "versions"
        / "0009_v2_1_1_p0_security_closure.py"
    )
    assert mig_path.exists()
    spec = importlib.util.spec_from_file_location("mig_0009", mig_path)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    assert mod.down_revision == "0008_v2_1_0_production_cutover"

    executed_sql: list[str] = []
    with patch.object(mod.op, "execute", side_effect=lambda sql: executed_sql.append(str(sql))):
        mod.upgrade()

    joined = "\n".join(executed_sql)
    for required in (
        "pam_auth_providers",
        "idp_x509_cert_pem",
        "token_endpoint",
        "jwks_uri",
        "issuer",
        "radius_shared_secret",
        "pam_password_history",
        "pam_runtime_state",
        "pam_totp_consumed_steps",
    ):
        assert required in joined


def test_vuln_01_17_sector_pack_path_traversal_blocked() -> None:
    """VULN-01/17: Reject pack_file via API and path-traversal pack_id in API & loader."""
    with _make_client() as client:
        bad_file = client.post(
            "/api/v1/packs/activate",
            json={"pack_id": "electric_coop", "pack_file": "/etc/passwd"},
        )
        assert bad_file.status_code == 400

        bad_id = client.post(
            "/api/v1/packs/activate",
            json={"pack_id": "../../etc/passwd"},
        )
        assert bad_id.status_code == 400

    with pytest.raises(ValueError, match="Invalid sector pack"):
        load_sector_pack("../../etc/passwd")


@pytest.mark.asyncio
async def test_vuln_02_05_16_idp_gates_disabled_oidc_state_and_ldap_empty_pw() -> None:
    """VULN-02/05/16: Disabled IdP 403, rate-limit 429, LoginACL 403, OIDC state, empty LDAP pw."""
    cfg_ldap = AuthProviderConfig(
        id="idp-corp-ldap",
        name="Corp AD",
        kind="ldap",
        endpoint="ldaps://dc01.corp.eigenia.internal:636",
    )
    ldap_client = LiveLDAPAuthenticator(cfg_ldap)
    with patch("onepam.auth.ldap_client.Connection") as mock_conn:
        empty_res = await ldap_client.authenticate("jdoe", "   ")
        assert empty_res.authenticated is False
        mock_conn.assert_not_called()

    with _make_client(login_max_attempts=2) as client:
        # Disabled IdP returns 403 across endpoints
        dis = client.post(
            "/api/v1/auth/providers",
            json={
                "id": "idp-corp-ldap",
                "name": "Corp AD",
                "kind": "ldap",
                "enabled": False,
                "endpoint": "ldaps://dc01.corp.eigenia.internal:636",
            },
        )
        assert dis.status_code == 200
        assert (
            client.post(
                "/api/v1/auth/ldap/login",
                json={"username": "jdoe", "password": "ValidPassword!2026"},
            ).status_code
            == 403
        )

        # Re-enable LDAP and verify repeated failures trip 429
        client.post(
            "/api/v1/auth/providers",
            json={
                "id": "idp-corp-ldap",
                "name": "Corp AD",
                "kind": "ldap",
                "enabled": True,
                "endpoint": "ldaps://dc01.corp.eigenia.internal:636",
            },
        )
        with patch(
            "onepam.routes.auth.LiveLDAPAuthenticator.authenticate",
            new=AsyncMock(
                return_value=SimpleNamespace(
                    authenticated=False,
                    username="jdoe",
                    role="ReadOnly",
                    groups=[],
                    error="bad credentials",
                )
            ),
        ):
            for _ in range(2):
                r = client.post(
                    "/api/v1/auth/ldap/login",
                    json={"username": "jdoe", "password": "wrong-password"},
                )
                assert r.status_code == 401
            locked = client.post(
                "/api/v1/auth/ldap/login",
                json={"username": "jdoe", "password": "wrong-password"},
            )
            assert locked.status_code == 429

        # LoginACL denies blocked IP on /ldap/login
        client.post(
            "/api/v1/policies/login-acls",
            json={
                "id": "deny-loopback",
                "name": "Deny Loopback",
                "allow_cidrs": ["10.0.0.0/8"],
                "deny_cidrs": ["127.0.0.0/8"],
            },
        )
        with patch(
            "onepam.policies.store.PolicyStore.evaluate_login_ip",
            return_value=(False, "Denied"),
        ):
            blocked_ip = client.post(
                "/api/v1/auth/ldap/login",
                json={"username": "other", "password": "ValidPassword!2026"},
            )
            assert blocked_ip.status_code == 403

    # OIDC state CSRF verification (single-use + reject forged/replayed state)
    with _make_client() as client:
        pkce = client.post("/api/v1/auth/oidc/pkce")
        assert pkce.status_code == 200
        oidc_state = pkce.json()["state"]
        assert len(oidc_state) >= 16

        client.post(
            "/api/v1/auth/providers",
            json={
                "id": "idp-entra-oidc",
                "name": "Entra",
                "kind": "oidc",
                "endpoint": "https://login.microsoftonline.com/eigenia-tenant/v2.0",
                "client_id": "eigenia-airlock-sp",
                "token_endpoint": "https://idp.eigenia.eu/token",
                "jwks_uri": "https://idp.eigenia.eu/jwks",
                "issuer": "https://idp.eigenia.eu",
            },
        )
        with patch(
            "onepam.routes.auth.LiveOIDCAuthenticator.exchange_and_verify",
            new=AsyncMock(
                return_value=SimpleNamespace(
                    username="alice@eigenia.eu",
                    role="Operator",
                    email="alice@eigenia.eu",
                    groups=[],
                )
            ),
        ):
            forged_state = client.post(
                "/api/v1/auth/oidc/callback",
                json={"code": "c1", "code_verifier": "v" * 44, "state": "forged-state"},
            )
            assert forged_state.status_code == 400

            ok_state = client.post(
                "/api/v1/auth/oidc/callback",
                json={"code": "c1", "code_verifier": "v" * 44, "state": oidc_state},
            )
            assert ok_state.status_code == 200

            replay_state = client.post(
                "/api/v1/auth/oidc/callback",
                json={"code": "c1", "code_verifier": "v" * 44, "state": oidc_state},
            )
            assert replay_state.status_code == 400


def test_vuln_03_15_jit_identity_self_approval_and_single_use_zone_binding() -> None:
    """VULN-03/15: Enforce JIT requester/approver binding, no self-approve, and single-use zone."""
    master_key = generate_master_key()
    with _make_client(auth_enforced=True, master_key=master_key) as client:
        op_tok = issue_token(
            subject="marco",
            role="Operator",
            zones=["eu-prod"],
            master_key_b64=master_key,
        )
        op_eu = {"Authorization": f"Bearer {op_tok}"}
        app_tok = issue_token(
            subject="elena",
            role="Approver",
            zones=["*"],
            master_key_b64=master_key,
        )
        approver_headers = {"Authorization": f"Bearer {app_tok}"}

        # VULN-03: Operator cannot spoof requester
        spoof_req = client.post(
            "/api/v1/jit/requests",
            headers=op_eu,
            json={
                "requester": "admin",
                "asset_id": "ast:pg-core",
                "zone": "eu-prod",
                "workflow_id": "wf-prod-jit-2h",
                "reason": "Inspect lock wait",
            },
        )
        assert spoof_req.status_code == 403

        # Valid JIT request as marco
        real_req = client.post(
            "/api/v1/jit/requests",
            headers=op_eu,
            json={
                "requester": "marco",
                "asset_id": "ast:pg-core",
                "zone": "eu-prod",
                "workflow_id": "wf-prod-jit-2h",
                "reason": "Inspect lock wait",
            },
        )
        assert real_req.status_code == 200
        req_id = real_req.json()["id"]

        # VULN-03: Approver cannot spoof another approver name
        spoof_app = client.post(
            f"/api/v1/jit/requests/{req_id}/decide",
            headers=approver_headers,
            json={"approver": "ciso-other", "decision": "approve"},
        )
        assert spoof_app.status_code == 403

        # VULN-03: Approver cannot self-approve their own JIT request
        elena_op_tok = issue_token(
            subject="elena",
            role="Operator",
            zones=["*"],
            master_key_b64=master_key,
        )
        elena_req = client.post(
            "/api/v1/jit/requests",
            headers={"Authorization": f"Bearer {elena_op_tok}"},
            json={
                "requester": "elena",
                "asset_id": "ast:pg-core",
                "zone": "eu-prod",
                "workflow_id": "wf-prod-jit-2h",
                "reason": "Self request test",
            },
        )
        assert elena_req.status_code == 200
        self_app = client.post(
            f"/api/v1/jit/requests/{elena_req.json()['id']}/decide",
            headers=approver_headers,
            json={"approver": "elena", "decision": "approve"},
        )
        assert self_app.status_code == 403

        # VULN-15: eu-prod Operator cannot issue single-use access for ot-scada or another user
        bad_user_su = client.post(
            "/api/v1/single-use/issue",
            headers=op_eu,
            json={
                "username": "admin",
                "asset_id": "ast:pg-core",
                "account_id": "ast:pg-core:pg_sre_jit",
                "mode": "connection_token",
            },
        )
        assert bad_user_su.status_code == 403

        bad_zone_su = client.post(
            "/api/v1/single-use/issue",
            headers=op_eu,
            json={
                "username": "marco",
                "asset_id": "ast:scada-hmi",
                "account_id": "ast:scada-hmi:scada-breakglass",
                "mode": "break_glass_rotate",
            },
        )
        assert bad_zone_su.status_code == 403

        bad_share = client.post(
            "/api/v1/single-use/shares",
            headers=op_eu,
            json={
                "session_id": "ses-1",
                "host_username": "admin",
                "vendor_email": "vendor@example.eu",
            },
        )
        assert bad_share.status_code == 403


def test_vuln_04_storage_path_traversal_raises_value_error(tmp_path: Path) -> None:
    """VULN-04: StorageService rejects traversal object_key values in put_bytes and get_bytes."""
    crypto = EnvelopeCrypto(generate_master_key())
    storage = StorageService(root_dir=str(tmp_path), crypto=crypto)
    with pytest.raises(ValueError, match="traversal"):
        storage.put_bytes(object_key="../escape.txt", data=b"secret")

    storage._index["../escape.txt"] = storage.put_bytes(
        object_key="valid/file.txt", data=b"ok"
    ).model_copy(update={"object_key": "../escape.txt"})
    with pytest.raises(ValueError, match="traversal"):
        storage.get_bytes("../escape.txt")
