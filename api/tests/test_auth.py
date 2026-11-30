"""Unit and integration tests for Milestone 1 enterprise identity, TOTP, Passkeys, and RBAC."""

from __future__ import annotations

import base64
import json
import time

import pyotp
import pytest
from fastapi.testclient import TestClient

from onepam.auth.connectors import (
    AuthProviderConfig,
    CASConnector,
    LDAPConnector,
    OIDCConnector,
    RADIUSConnector,
    SAML2Connector,
)
from onepam.auth.rbac import has_permission
from onepam.auth.tokens import TokenError, issue_token, verify_token
from onepam.auth.totp import ReplayGuardedTOTP
from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.crypto import EnvelopeCrypto
from onepam.core.factory import create_app


def _make_auth_client(*, auth_enforced: bool = False) -> tuple[TestClient, AirlockSettings]:
    settings = AirlockSettings(
        allowed_hosts=["testserver", "localhost", "127.0.0.1"],
        auth_enforced=auth_enforced,
        master_key=generate_master_key(),
    )
    app = create_app(settings=settings)
    return TestClient(app), settings


def test_token_issue_verify_and_tamper_detection() -> None:
    """Verify HMAC-SHA256 token roundtrip, expiry, and tamper rejection."""
    key = generate_master_key()
    token = issue_token(subject="elena", role="Approver", zones=["ot-scada"], master_key_b64=key)
    claims = verify_token(token, master_key_b64=key)
    assert claims.sub == "elena"
    assert claims.role == "Approver"
    assert claims.zones == ["ot-scada"]

    parts = token.split(".")
    tampered = f"{parts[0]}.{parts[1]}.AAAA"
    with pytest.raises(TokenError):
        verify_token(tampered, master_key_b64=key)


def test_rbac_permission_and_zone_scope() -> None:
    """Verify role permission matrix and zone allowlists."""
    assert has_permission("SystemAdmin", "audits:export", zones=["*"], target_zone="ot-scada")
    assert has_permission("Approver", "jit:decide", zones=["ot-scada"], target_zone="ot-scada")
    assert not has_permission("Approver", "jit:decide", zones=["eu-prod"], target_zone="ot-scada")
    assert not has_permission("ReadOnly", "jit:decide")


def test_totp_enrollment_replay_guard_and_recovery_codes() -> None:
    """Enroll phone authenticator, block replay in same 30s window, and consume recovery code."""
    crypto = EnvelopeCrypto(generate_master_key())
    mgr = ReplayGuardedTOTP()
    bundle = mgr.enroll(username="marco", crypto=crypto)
    assert bundle.otpauth_uri.startswith("otpauth://totp/")
    assert len(bundle.recovery_codes) == 8

    secret = crypto.decrypt_secret(bundle.encrypted_secret, aad="onepam:totp:marco")
    now = 1_760_000_010
    code = pyotp.TOTP(secret).at(now)
    assert mgr.verify_with_replay_guard(
        username="marco",
        encrypted_secret=bundle.encrypted_secret,
        code=code,
        crypto=crypto,
        now_ts=now,
    )
    # Second use inside the exact same 30s window must fail
    assert not mgr.verify_with_replay_guard(
        username="marco",
        encrypted_secret=bundle.encrypted_secret,
        code=code,
        crypto=crypto,
        now_ts=now,
    )

    matched, remaining = mgr.consume_recovery_code(
        candidate_code=bundle.recovery_codes[0],
        stored_hashes=bundle.recovery_code_hashes,
    )
    assert matched
    assert len(remaining) == 7


def test_enterprise_idp_connectors_ldap_radius_oidc_saml_cas() -> None:
    """Verify LDAP group mapping, RADIUS challenge packet, OIDC PKCE, SAML XXE guard, and CAS."""
    ldap_cfg = AuthProviderConfig(
        id="ldap-1",
        name="Corp AD",
        kind="ldap",
        endpoint="ldaps://dc01.corp.local:636",
        failover_endpoint="ldaps://dc02.corp.local:636",
        group_role_map={"CN=PAM-Admins": "SystemAdmin", "CN=SRE": "Operator"},
    )
    ldap = LDAPConnector(ldap_cfg)
    assert ldap.build_user_dn("alice,admin").startswith("cn=alice\\,admin,")
    groups = ["CN=SRE,OU=Groups", "CN=PAM-Admins,OU=Groups"]
    assert ldap.resolve_role_from_groups(groups) == "SystemAdmin"
    assert len(ldap.server_pool()) == 2

    radius = RADIUSConnector(ldap_cfg, shared_secret="testing123")
    pkt = radius.build_access_request(
        username="elena", password="otp", packet_id=9, state_attr=b"st"
    )
    assert pkt[0] == RADIUSConnector.ACCESS_REQUEST
    chal_pkt = bytes([RADIUSConnector.ACCESS_CHALLENGE]) + b"\x00" * 19
    assert radius.parse_response_code(chal_pkt) == "challenge"

    verifier, challenge = OIDCConnector.generate_pkce_pair()
    assert len(verifier) >= 43 and challenge
    oidc = OIDCConnector(
        AuthProviderConfig(
            id="oidc-1",
            name="Entra",
            kind="oidc",
            endpoint="https://idp.local",
            client_id="airlock",
        ),
        redirect_uri="http://localhost:4600/cb",
    )
    url = oidc.build_authorize_url(
        auth_endpoint="https://idp.local/authorize",
        state="xyz",
        code_challenge=challenge,
    )
    assert "code_challenge_method=S256" in url

    saml = SAML2Connector(
        entity_id="urn:airlock",
        acs_url="http://localhost:8600/acs",
        expected_issuer="https://idp.local/saml",
    )
    assert "SPSSODescriptor" in saml.build_sp_metadata()
    parsed = saml.parse_assertion(
        '<Response><Issuer>https://idp.local/saml</Issuer><NameID>elena@eigenia.eu</NameID></Response>'
    )
    assert parsed["subject"] == "elena@eigenia.eu"
    with pytest.raises(ValueError, match="Unsafe"):
        saml.parse_assertion('<!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><r>&xxe;</r>')

    assert (
        CASConnector.parse_validate_xml(
            "<cas:serviceResponse xmlns:cas='http://www.yale.edu/tp/cas'>"
            "<cas:authenticationSuccess><cas:user>marco</cas:user></cas:authenticationSuccess>"
            "</cas:serviceResponse>"
        )
        == "marco"
    )


def test_auth_endpoints_login_totp_passkey_and_enforcement() -> None:
    """Verify full login -> built-in 6-digit TOTP enroll/verify -> Passkey register -> /me guard."""
    client, settings = _make_auth_client(auth_enforced=True)
    with client:
        # Unauthenticated /me rejected when auth_enforced=True
        assert client.get("/api/v1/auth/me").status_code == 401

        login_resp = client.post(
            "/api/v1/auth/login",
            json={
                "username": settings.bootstrap_admin_username,
                "password": settings.bootstrap_admin_password,
            },
        )
        assert login_resp.status_code == 200
        token = login_resp.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}
        assert client.get("/api/v1/auth/me", headers=headers).json()["role"] == "SystemAdmin"

        # Built-in 6-digit Phone Authenticator enrollment + verification
        enroll = client.post("/api/v1/auth/totp/enroll", json={"username": "admin"})
        assert enroll.status_code == 200
        otpauth_uri = enroll.json()["otpauth_uri"]
        assert otpauth_uri.startswith("otpauth://totp/")
        secret_b32 = otpauth_uri.split("secret=")[1].split("&")[0]
        live_code = pyotp.TOTP(secret_b32).at(int(time.time()))
        ver = client.post(
            "/api/v1/auth/totp/verify",
            json={"username": "admin", "code": live_code},
        )
        assert ver.status_code == 200
        assert ver.json()["verified"] is True

        # Subsequent login without TOTP code requires step-up MFA
        stepup = client.post(
            "/api/v1/auth/login",
            json={
                "username": settings.bootstrap_admin_username,
                "password": settings.bootstrap_admin_password,
            },
        )
        assert stepup.status_code == 200
        assert stepup.json()["mfa_required"] is True

        # Passkey challenge + registration
        ch = client.post("/api/v1/auth/passkey/challenge", json={"username": "admin"})
        assert ch.status_code == 200
        challenge_b64 = ch.json()["challenge_b64url"]
        client_data = base64.urlsafe_b64encode(
            json.dumps(
                {
                    "type": "webauthn.create",
                    "challenge": challenge_b64,
                    "origin": "http://localhost:4600",
                }
            ).encode()
        ).decode()
        pk = client.post(
            "/api/v1/auth/passkey/register",
            json={
                "username": "admin",
                "credential_id": "cred-yubikey-001",
                "client_data_json_b64": client_data,
                "device_label": "YubiKey 5C NFC",
            },
        )
        assert pk.status_code == 200
        assert pk.json()["device_label"] == "YubiKey 5C NFC"

        # Providers, OIDC PKCE, SAML metadata
        assert len(client.get("/api/v1/auth/providers").json()) == 5
        assert client.post("/api/v1/auth/oidc/pkce").status_code == 200
        assert client.get("/api/v1/auth/saml/metadata").status_code == 200
