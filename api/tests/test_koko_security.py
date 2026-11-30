"""Security and Tier-1A Sentinel tests for hardened KoKo component endpoints."""

from __future__ import annotations

import base64
import hashlib
import hmac

from fastapi.testclient import TestClient

from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.factory import create_app


def _make_enforced_koko_client() -> tuple[TestClient, AirlockSettings]:
    settings = AirlockSettings(
        allowed_hosts=["testserver", "localhost", "127.0.0.1"],
        master_key=generate_master_key(),
        bootstrap_token="koko-secret-bootstrap-token",
        auth_enforced=True,
    )
    return TestClient(create_app(settings=settings)), settings


def test_koko_endpoints_reject_unauthenticated_when_auth_enforced() -> None:
    """Sensitive KoKo endpoints reject anonymous callers when auth_enforced=True."""
    client, _ = _make_enforced_koko_client()
    with client:
        assert client.get("/api/v1/settings/public/").status_code == 200
        assert client.get("/api/v1/terminal/encrypted-config/").status_code == 401
        assert client.get("/api/v1/terminal/tasks/pending/").status_code == 401
        assert (
            client.post(
                "/api/v1/authentication/super-connection-token/secret/",
                json={"token": "JMS-fake"},
            ).status_code
            == 401
        )
        assert (
            client.post(
                "/api/v1/terminal/commands/insecure-command/",
                json={"session": "s1", "input": "ls", "zone": "eu-prod"},
            ).status_code
            == 401
        )


def test_koko_http_signature_and_tier1a_deobfuscation() -> None:
    """Registered KoKo AccessKey authenticates via HTTP Signature and triggers Tier-1A Sentinel."""
    client, settings = _make_enforced_koko_client()
    with client:
        reg = client.post(
            "/api/v1/terminal/terminal-registrations/",
            json={"name": "koko-prod-1"},
            headers={"Authorization": f"BootstrapToken {settings.bootstrap_token}"},
        )
        assert reg.status_code == 200
        ak = reg.json()["service_account"]["access_key"]
        key_id = ak["id"]
        secret = ak["secret"]

        # Sign a GET /api/v1/terminal/encrypted-config/ using standard HTTP Signature format
        date_val = "Sun, 29 Nov 2026 23:00:00 GMT"
        signing_str = f"(request-target): get /api/v1/terminal/encrypted-config/\ndate: {date_val}"
        sig_b64 = base64.b64encode(
            hmac.new(secret.encode("utf-8"), signing_str.encode("utf-8"), hashlib.sha256).digest()
        ).decode("ascii")
        auth_hdr = (
            f'Signature keyId="{key_id}",algorithm="hmac-sha256",'
            f'headers="(request-target) date",signature="{sig_b64}"'
        )
        cfg_resp = client.get(
            "/api/v1/terminal/encrypted-config/",
            headers={"Authorization": auth_hdr, "Date": date_val},
        )
        assert cfg_resp.status_code == 200
        assert "HOST_KEY" in cfg_resp.json()

        # Verify obfuscated command is caught by Tier-1A inside KoKo bridge
        cmd_resp = client.post(
            "/api/v1/terminal/commands/insecure-command/",
            headers={"Authorization": f"BootstrapToken {settings.bootstrap_token}"},
            json={
                "session": "koko-sess-obf",
                "input": "echo cm0gLXJmIC8= | base64 -d | sh",
                "zone": "eu-prod",
            },
        )
        assert cmd_resp.status_code == 200
        body = cmd_resp.json()
        assert body["recommended_action"] == "AUTO_KILL"
        assert body["kill_queued"] is True
        assert "base64_decoded" in body["transforms"]
