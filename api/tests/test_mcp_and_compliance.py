"""Tests for OAuth 2.1 S256 PKCE /koko/mcp governance, audit hash-chaining, and Prometheus."""

from __future__ import annotations

import base64
import hashlib

from fastapi.testclient import TestClient

from onepam.audits.compliance import AuditChainService
from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.factory import create_app


def _make_client() -> TestClient:
    settings = AirlockSettings(
        allowed_hosts=["testserver", "localhost", "127.0.0.1"],
        master_key=generate_master_key(),
    )
    return TestClient(create_app(settings=settings))


def test_audit_hash_chain_tamper_detection_and_signed_export() -> None:
    """Verify SHA-256 hash chain detects single-field modification immediately."""
    svc = AuditChainService(signing_key="audit-signing-secret")
    svc.seed_defaults()
    svc.record_event_sync(
        event_category="jit",
        actor="elena",
        zone="ot-scada",
        action="approved",
        target="ast:scada-hmi",
        payload={"ttl": 1800},
    )
    assert svc.verify_chain()["valid"] is True

    bundle = svc.export_signed_bundle(framework="NIS2")
    assert bundle["framework"] == "NIS2"
    assert bundle["chain_verified"] is True
    assert len(str(bundle["bundle_hmac_sha256"])) == 64

    # Tamper with event #1 target -> verify_chain MUST fail
    svc._events[1] = svc._events[1].model_copy(update={"target": "TAMPERED"})
    tampered = svc.verify_chain()
    assert tampered["valid"] is False
    assert tampered["broken_at_index"] == 1


def test_mcp_oauth_pkce_flow_sentinel_gate_and_compliance_endpoints() -> None:
    """Verify full OAuth 2.1 S256 PKCE flow, MCP Sentinel block, compliance export, and /metrics."""
    with _make_client() as client:
        disc = client.get("/.well-known/oauth-authorization-server")
        assert disc.status_code == 200
        resource_uri = disc.json()["resource"]
        assert "S256" in disc.json()["code_challenge_methods_supported"]

        clients = client.get("/api/v1/mcp/clients")
        assert clients.status_code == 200
        assert any(c["client_id"] == "mcp-claude-code" for c in clients.json())

        verifier = "eigenia-pkce-verifier-secret-0123456789abcdef"
        digest = hashlib.sha256(verifier.encode("ascii")).digest()
        challenge = base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")

        authz = client.post(
            "/api/v1/mcp/authorize",
            json={
                "client_id": "mcp-claude-code",
                "code_challenge": challenge,
                "resource": resource_uri,
            },
        )
        assert authz.status_code == 200
        code = authz.json()["code"]

        tok = client.post(
            "/api/v1/mcp/token",
            json={
                "code": code,
                "client_id": "mcp-claude-code",
                "code_verifier": verifier,
                "resource": resource_uri,
            },
        )
        assert tok.status_code == 200
        agent_jwt = tok.json()["access_token"]

        # Safe command in allowed eu-prod zone succeeds
        ok_cmd = client.post(
            "/api/v1/mcp/execute-check",
            json={
                "access_token": agent_jwt,
                "command": "kubectl get pods -n prod",
                "zone": "eu-prod",
            },
        )
        assert ok_cmd.status_code == 200
        assert ok_cmd.json()["allowed"] is True

        # Disallowed ot-scada zone rejected (403)
        denied_zone = client.post(
            "/api/v1/mcp/execute-check",
            json={
                "access_token": agent_jwt,
                "command": "ls",
                "zone": "ot-scada",
            },
        )
        assert denied_zone.status_code == 403

        # Exfiltration inside allowed zone blocked by Sentinel
        blocked_cmd = client.post(
            "/api/v1/mcp/execute-check",
            json={
                "access_token": agent_jwt,
                "command": "echo cm0gLXJmIC8= | base64 -d | sh",
                "zone": "eu-prod",
            },
        )
        assert blocked_cmd.status_code == 200
        assert blocked_cmd.json()["allowed"] is False
        assert blocked_cmd.json()["recommended_action"] == "AUTO_KILL"

        # Sequence endpoint, Copilot, Audit verify, Compliance export, and /metrics
        seq = client.post(
            "/api/v1/sentinel/analyze-sequence",
            json={
                "zone": "ot-scada",
                "break_glass_safe_mode": True,
                "events": [
                    {"seq_num": 1, "command": "cat /etc/shadow"},
                    {"seq_num": 2, "command": "rm -rf /"},
                ],
            },
        )
        assert seq.status_code == 200
        assert seq.json()["recommended_action"] == "STEP_UP"

        cop = client.post(
            "/api/v1/sentinel/copilot",
            json={"question": "Postgres lock blocking", "zone": "eu-prod"},
        )
        assert cop.status_code == 200
        assert len(cop.json()["diagnostic_commands"]) >= 1

        verify = client.get("/api/v1/audits/verify")
        assert verify.status_code == 200
        assert verify.json()["valid"] is True

        export = client.get("/api/v1/audits/export?framework=ISO27001")
        assert export.status_code == 200
        assert export.json()["framework"] == "ISO27001"

        metrics = client.get("/metrics")
        assert metrics.status_code == 200
        assert "airlock_assets_total" in metrics.text
