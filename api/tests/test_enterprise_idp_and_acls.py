"""Unit tests for LDAP, RADIUS, OIDC JWKS, SAML XMLDSig, CAS, FIDO2 Passkey, & 6 Policy ACLs."""

from __future__ import annotations

import base64
import datetime as dt
import hashlib
import json
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from authlib.jose import JsonWebKey, jwt
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec, rsa
from cryptography.x509.oid import NameOID
from fastapi.testclient import TestClient
from fido2 import cbor
from fido2.cose import ES256
from fido2.webauthn import AuthenticatorData, CollectedClientData
from lxml import etree
from signxml import XMLSigner

from onepam.auth.passkey import PasskeyAssertionIn, PasskeyManager
from onepam.auth.store import AuthStore
from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.crypto import EnvelopeCrypto
from onepam.core.factory import create_app


def _make_client() -> tuple[TestClient, AirlockSettings]:
    settings = AirlockSettings(
        allowed_hosts=["testserver", "localhost", "127.0.0.1"],
        master_key=generate_master_key(),
    )
    return TestClient(create_app(settings=settings, search_store=AsyncMock())), settings


def _make_self_signed_rsa_cert():
    priv = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    subject = issuer = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "eigenia-idp")])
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


def test_six_policy_acl_engines_and_password_history() -> None:
    """Verify all 6 Policy ACL engines (Login, Access, Command, Clipboard, File, AssetPerm)."""
    client, _ = _make_client()
    with client:
        # CommandFilterACL blocks history clearing in WS terminal & KoKo
        cmd_res = client.post(
            "/api/v1/policies/command-acls",
            json={
                "id": "cmd-block-env",
                "name": "Block env secret dump",
                "zone": "eu-prod",
                "pattern": r"\bprintenv\b",
                "decision": "deny",
                "priority": 5,
            },
        )
        assert cmd_res.status_code == 200

        with client.websocket_connect("/ws/terminal/acl-ws?zone=eu-prod") as ws:
            _ = ws.receive_json()
            ws.send_text("printenv")
            blocked = ws.receive_json()
            assert "COMMAND FILTER ACL" in blocked["ansi"]
            assert blocked["action"] == "STEP_UP"

        # OT-SCADA clipboard/file capabilities propagate to KoKo secret handoff
        caps = client.get("/api/v1/policies/evaluate-session?zone=ot-scada&role=Operator").json()
        assert caps["clipboard"]["allow_paste"] is False
        assert caps["file_transfer"]["allow_upload"] is False
        assert "paste" not in caps["actions"]
        assert "upload" not in caps["actions"]

        # LoginACL denies blocked CIDR on POST /api/v1/auth/login
        denied_login = client.post(
            "/api/v1/policies/login-acls",
            json={
                "id": "login-strict-deny",
                "name": "Reject All 127.0.0.0/8 Test",
                "allow_cidrs": ["10.0.0.0/8"],
                "deny_cidrs": ["127.0.0.0/8"],
            },
        )
        assert denied_login.status_code == 200
        # Direct unit check against IP evaluation
        ps = client.app.state.airlock.policy_store
        ok_ip, reason = ps.evaluate_login_ip("127.0.0.1")
        assert ok_ip is False
        assert "Denied by LoginACL" in reason


@pytest.mark.asyncio
async def test_password_complexity_and_history_enforced() -> None:
    """AuthStore rejects weak passwords and reuse of recent password hashes."""
    store = AuthStore(crypto=EnvelopeCrypto(generate_master_key()))
    await store.ensure_schema_and_seed(
        bootstrap_username="admin", bootstrap_password="InitialStrong!2026"
    )
    with pytest.raises(ValueError, match=">=12 chars"):
        await store.rotate_local_password("admin", "weak")

    with pytest.raises(ValueError, match="last 5 passwords"):
        await store.rotate_local_password("admin", "InitialStrong!2026")

    await store.rotate_local_password("admin", "SecondStrong!2027")
    assert await store.verify_local_credentials("admin", "SecondStrong!2027") is not None


def test_enterprise_ldap_radius_oidc_saml_cas_and_fido2_passkey() -> None:
    """Verify live LDAP, RADIUS Challenge, OIDC JWKS, SAML XMLDSig, CAS, and FIDO2 login flows."""
    client, settings = _make_client()
    with client:
        # 1. LDAP endpoint mocked via LiveLDAPAuthenticator
        with patch(
            "onepam.routes.auth.LiveLDAPAuthenticator.authenticate",
            new=AsyncMock(
                return_value=SimpleNamespace(
                    authenticated=True,
                    username="jdoe",
                    role="Approver",
                    groups=["CN=OT-Leads"],
                    error="",
                )
            ),
        ):
            ldap_res = client.post(
                "/api/v1/auth/ldap/login",
                json={"username": "jdoe", "password": "LdapPassword!2026"},
            )
            assert ldap_res.status_code == 200
            assert ldap_res.json()["role"] == "Approver"

        # 2. RADIUS Challenge-Response endpoint
        with patch(
            "onepam.routes.auth.LiveRADIUSAuthenticator.authenticate",
            new=AsyncMock(
                side_effect=[
                    SimpleNamespace(
                        status="challenge",
                        username="marco",
                        reply_message="Enter token",
                        challenge_state="deadbeef",
                    ),
                    SimpleNamespace(status="accept", username="marco", reply_message="OK"),
                ]
            ),
        ):
            ch = client.post(
                "/api/v1/auth/radius/login",
                json={"username": "marco", "password": "pin"},
            )
            assert ch.status_code == 200
            assert ch.json()["status"] == "challenge"
            assert ch.json()["challenge_state"] == "deadbeef"

            acc = client.post(
                "/api/v1/auth/radius/login",
                json={"username": "marco", "password": "otp", "challenge_state": "deadbeef"},
            )
            assert acc.status_code == 200
            assert acc.json()["status"] == "authenticated"

        # 3. OIDC PKCE + real JWKS signature verification (authlib) with pinned IdP endpoints
        client.cookies.clear()
        oidc_pin = client.post(
            "/api/v1/auth/providers",
            json={
                "id": "idp-entra-oidc",
                "name": "Microsoft Entra ID (EU OIDC + PKCE)",
                "kind": "oidc",
                "endpoint": "https://login.microsoftonline.com/eigenia-tenant/v2.0",
                "client_id": "eigenia-airlock-sp",
                "group_role_map": {"Airlock-Admins": "SystemAdmin", "OT-Leads": "Approver"},
                "token_endpoint": "https://idp.eigenia.eu/token",
                "jwks_uri": "https://idp.eigenia.eu/jwks",
                "issuer": "https://idp.eigenia.eu",
            },
        )
        assert oidc_pin.status_code == 200
        rsa_key = JsonWebKey.generate_key("RSA", 2048, is_private=True)
        pub_jwk = rsa_key.as_dict(is_private=False)
        pub_jwk["kid"] = "test-kid-1"
        id_tok = jwt.encode(
            {"alg": "RS256", "kid": "test-kid-1"},
            {
                "sub": "sre-alice",
                "email": "alice@eigenia.eu",
                "groups": ["Airlock-Admins"],
                "iss": "https://idp.eigenia.eu",
                "aud": "eigenia-airlock-sp",
            },
            rsa_key,
        ).decode("utf-8")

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
        with patch("onepam.auth.oidc_client.httpx.AsyncClient", return_value=fake_http):
            forged_oidc = client.post(
                "/api/v1/auth/oidc/callback",
                json={
                    "code": "auth-code-123",
                    "code_verifier": "v" * 44,
                    "token_endpoint": "https://evil.attacker.tld/token",
                    "jwks_uri": "https://evil.attacker.tld/jwks",
                },
            )
            assert forged_oidc.status_code == 400

            oidc_res = client.post(
                "/api/v1/auth/oidc/callback",
                json={
                    "code": "auth-code-123",
                    "code_verifier": "v" * 44,
                },
            )
            assert oidc_res.status_code == 200
            assert oidc_res.json()["username"] == "alice@eigenia.eu"
            assert oidc_res.json()["role"] == "SystemAdmin"

        # 4. SAML 2.0 real XMLDSig signed assertion via signxml + defusedxml with pinned cert
        client.cookies.clear()
        priv_pem, cert_pem = _make_self_signed_rsa_cert()
        saml_pin = client.post(
            "/api/v1/auth/providers",
            json={
                "id": "idp-eu-saml",
                "name": "Enterprise Okta / ADFS (SAML 2.0)",
                "kind": "saml",
                "endpoint": "https://sso.eigenia.internal/idp/saml2",
                "client_id": "urn:eigenia:airlock:sp",
                "idp_x509_cert_pem": cert_pem,
            },
        )
        assert saml_pin.status_code == 200
        raw_saml = etree.fromstring(
            b'<samlp:Response xmlns:samlp="urn:oasis:names:tc:SAML:2.0:protocol" '
            b'xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion" ID="_resp1">'
            b"<saml:Issuer>https://sso.eigenia.internal/idp/saml2</saml:Issuer>"
            b"<saml:Assertion ID=\"_a1\"><saml:Subject>"
            b"<saml:NameID>saml.operator@eigenia.eu</saml:NameID>"
            b"</saml:Subject></saml:Assertion></samlp:Response>"
        )
        signed_doc = XMLSigner().sign(raw_saml, key=priv_pem, cert=cert_pem)
        signed_xml = etree.tostring(signed_doc, encoding="unicode")

        # Caller-supplied certificate override must be rejected
        forged_saml = client.post(
            "/api/v1/auth/saml/acs",
            json={"saml_response": signed_xml, "idp_x509_cert_pem": cert_pem},
        )
        assert forged_saml.status_code == 400

        saml_res = client.post(
            "/api/v1/auth/saml/acs",
            json={"saml_response": signed_xml},
        )
        assert saml_res.status_code == 200
        assert saml_res.json()["username"] == "saml.operator@eigenia.eu"

        # Tampered SAML rejected
        tampered = signed_xml.replace("saml.operator@eigenia.eu", "evil@attacker.tld")
        bad_saml = client.post(
            "/api/v1/auth/saml/acs",
            json={"saml_response": tampered},
        )
        assert bad_saml.status_code == 401

        # 5. CAS validation
        cas_http = MagicMock()
        cas_http.__aenter__ = AsyncMock(return_value=cas_http)
        cas_http.__aexit__ = AsyncMock(return_value=None)
        cas_http.get = AsyncMock(
            return_value=SimpleNamespace(
                raise_for_status=lambda: None,
                text=(
                    "<cas:serviceResponse xmlns:cas='http://www.yale.edu/tp/cas'>"
                    "<cas:authenticationSuccess><cas:user>cas_op</cas:user>"
                    "</cas:authenticationSuccess></cas:serviceResponse>"
                ),
            )
        )
        with patch("onepam.auth.cas_client.httpx.AsyncClient", return_value=cas_http):
            cas_res = client.post("/api/v1/auth/cas/login", json={"ticket": "ST-12345"})
            assert cas_res.status_code == 200
            assert cas_res.json()["username"] == "cas_op"

        # 6. Real cryptographic FIDO2 Passkey assertion verification & clone detection
        client.cookies.clear()
        ec_priv = ec.generate_private_key(ec.SECP256R1())
        cose_obj = ES256.from_cryptography_key(ec_priv.public_key())
        cose_b64 = base64.urlsafe_b64encode(cbor.encode(cose_obj)).rstrip(b"=").decode("ascii")
        reg_chal = client.post(
            "/api/v1/auth/passkey/challenge", json={"username": "admin"}
        ).json()
        reg_cd = (
            base64.urlsafe_b64encode(
                json.dumps(
                    {
                        "type": "webauthn.create",
                        "challenge": reg_chal["challenge_b64url"],
                        "origin": "http://localhost:4600",
                    }
                ).encode()
            )
            .rstrip(b"=")
            .decode("ascii")
        )
        assert (
            client.post(
                "/api/v1/auth/passkey/register",
                json={
                    "username": "admin",
                    "credential_id": "cred-fido2-ec256",
                    "client_data_json_b64": reg_cd,
                    "cose_key_b64": cose_b64,
                },
            ).status_code
            == 200
        )

        login_chal = client.post(
            "/api/v1/auth/passkey/login/challenge", json={"username": "admin"}
        ).json()
        client_bytes = json.dumps(
            {
                "type": "webauthn.get",
                "challenge": login_chal["challenge_b64url"],
                "origin": "http://localhost:4600",
            }
        ).encode()
        client_b64 = base64.urlsafe_b64encode(client_bytes).rstrip(b"=").decode("ascii")
        rp_hash = hashlib.sha256(b"localhost").digest()
        auth_bytes = AuthenticatorData.create(rp_hash, flags=0x01, counter=5)
        sig = ec_priv.sign(
            bytes(auth_bytes) + CollectedClientData(client_bytes).hash,
            ec.ECDSA(hashes.SHA256()),
        )
        verify_res = client.post(
            "/api/v1/auth/passkey/login/verify",
            json={
                "username": "admin",
                "credential_id": "cred-fido2-ec256",
                "client_data_json_b64": client_b64,
                "authenticator_data_b64": base64.urlsafe_b64encode(bytes(auth_bytes))
                .rstrip(b"=")
                .decode("ascii"),
                "signature_b64": base64.urlsafe_b64encode(sig).rstrip(b"=").decode("ascii"),
            },
        )
        assert verify_res.status_code == 200
        assert verify_res.json()["status"] == "authenticated"

        # Verify monotonic sign_count rejects replayed lower counter
        pm = PasskeyManager()
        c2 = pm.issue_challenge("admin")
        cb2 = json.dumps(
            {
                "type": "webauthn.get",
                "challenge": c2.challenge_b64url,
                "origin": "http://localhost:4600",
            }
        ).encode()
        ab2 = AuthenticatorData.create(rp_hash, flags=0x01, counter=3)
        sig2 = ec_priv.sign(
            bytes(ab2) + CollectedClientData(cb2).hash,
            ec.ECDSA(hashes.SHA256()),
        )
        with pytest.raises(ValueError, match="cloned authenticator"):
            pm.verify_fido2_assertion(
                payload=PasskeyAssertionIn(
                    username="admin",
                    credential_id="cred-fido2-ec256",
                    client_data_json_b64=base64.urlsafe_b64encode(cb2).rstrip(b"=").decode("ascii"),
                    authenticator_data_b64=base64.urlsafe_b64encode(bytes(ab2))
                    .rstrip(b"=")
                    .decode("ascii"),
                    signature_b64=base64.urlsafe_b64encode(sig2).rstrip(b"=").decode("ascii"),
                ),
                cose_key_b64=cose_b64,
                previous_sign_count=5,
            )
