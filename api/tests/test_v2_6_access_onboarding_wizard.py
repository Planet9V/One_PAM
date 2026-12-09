"""Tests for v2.6 Right-Click Access Onboarding Wizard, 6-Gate Verifier & Guacamole hardening."""

from __future__ import annotations

from fastapi.testclient import TestClient

from onepam.auth.tokens import issue_token
from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.factory import create_app
from onepam.gateways.guac_inspector import GuacPolicyEnforcer


def _make_settings() -> AirlockSettings:
    return AirlockSettings(
        allowed_hosts=["testserver", "localhost", "127.0.0.1"],
        master_key=generate_master_key(),
        auth_enforced=True,
        embed_base_url="",
        llm_base_url="",
        openbao_url="",
    )


def _headers(
    settings: AirlockSettings, role: str = "SystemAdmin", subject: str = "admin"
) -> dict[str, str]:
    tok = issue_token(
        subject=subject,
        role=role,
        zones=["*"],
        master_key_b64=settings.master_key,
    )
    return {"Authorization": f"Bearer {tok}"}


def test_onboarding_wizard_recommend_provision_test_and_blueprints() -> None:
    """Verify recommend -> real provision -> 6-gate test -> blueprint reuse & deletion."""
    settings = _make_settings()
    app = create_app(settings=settings)
    admin_hdrs = _headers(settings, role="SystemAdmin", subject="admin")
    readonly_hdrs = _headers(settings, role="ReadOnly", subject="viewer")

    with TestClient(app) as client:
        # 1. Recommend posture & model for SCADA HMI node
        rec_resp = client.post(
            "/api/v1/graph/onboarding/recommend",
            headers=admin_hdrs,
            json={"node_id": "ast:scada-hmi", "preset": "electric_coop_cip", "use_ai": False},
        )
        assert rec_resp.status_code == 200
        rec = rec_resp.json()
        assert rec["asset_id"]
        assert len(rec["gaps"]) >= 5
        assert len(rec["presets"]) == 4

        # 2. ReadOnly user cannot provision (fail-closed)
        deny_resp = client.post(
            "/api/v1/graph/onboarding/provision",
            headers=readonly_hdrs,
            json=rec["draft"],
        )
        assert deny_resp.status_code == 403

        # 3. Customize draft with Vault secret + repeatable blueprint and provision
        draft = rec["draft"]
        draft["asset_id"] = "ast:substation-hmi-test"
        draft["asset_name"] = "OT Substation HMI North"
        draft["zone"] = "ot-substation"
        draft["vault_username"] = "airlock-ops"
        draft["create_vault_secret"] = "Substation!Secret2026"
        draft["blocked_command_patterns"] = ["breaker_trip", "rtac_reset"]
        draft["blueprint_name"] = "Substation HMI Standard"
        draft["allow_cidrs"] = ["10.10.0.0/16"]

        prov_resp = client.post(
            "/api/v1/graph/onboarding/provision",
            headers=admin_hdrs,
            json=draft,
        )
        assert prov_resp.status_code == 200
        prov = prov_resp.json()
        assert prov["provisioned"] is True
        assert prov["vault_account_id"] == "ast:substation-hmi-test:airlock-ops"
        assert prov["blueprint_id"] is not None
        assert len(prov["audit_event_ids"]) == 1

        # 4. Run 6-Gate Live Readiness Check
        test_resp = client.post(
            "/api/v1/graph/onboarding/test",
            headers=admin_hdrs,
            json={
                "asset_id": "ast:substation-hmi-test",
                "zone": "ot-substation",
                "test_subject": "Operator",
                "test_source_ip": "10.10.1.50",
                "test_command": "breaker_trip",
            },
        )
        assert test_resp.status_code == 200
        report = test_resp.json()
        assert report["overall_ready"] is True
        assert report["audit_chain_verified"] is True
        assert report["total_count"] == 6
        assert report["certificate_id"].startswith("AIRLOCK-READY-")

        by_gate = {g["gate_id"]: g for g in report["gates"]}
        assert by_gate["policy_rbac"]["passed"] is True
        assert by_gate["workflow_email"]["passed"] is True
        assert by_gate["vault_integrity"]["passed"] is True
        assert by_gate["sentinel_soft_exit"]["passed"] is True
        assert by_gate["sentinel_soft_exit"]["evidence"]["allow_hard_kill"] is False
        assert by_gate["audit_ledger"]["passed"] is True

        # 5. Repeatable blueprint listing & cleanup
        bps = client.get("/api/v1/graph/onboarding/blueprints", headers=admin_hdrs)
        assert bps.status_code == 200
        assert any(b["id"] == prov["blueprint_id"] for b in bps.json())

        del_bp = client.delete(
            f"/api/v1/graph/onboarding/blueprints/{prov['blueprint_id']}",
            headers=admin_hdrs,
        )
        assert del_bp.status_code == 200
        assert del_bp.json()["deleted"] is True


def test_guac_policy_enforcer_drops_blocked_stream_blob_and_end_frames() -> None:
    """Verify blocked clipboard/file headers suppress their orphan blob/end stream frames."""
    enforcer = GuacPolicyEnforcer(
        allow_copy=False,
        allow_paste=False,
        allow_upload=False,
        allow_download=False,
    )
    # Client attempts blocked clipboard paste (stream 7) followed by blob, end, and safe mouse frame
    client_stream = (
        "9.clipboard,1.7,10.text/plain;4.blob,1.7,8.c2VjcmV0;3.end,1.7;5.mouse,3.100,3.200,1.1;"
    )
    out_client, blocked_c = enforcer.filter_client_chunk(client_stream)
    assert blocked_c == ["clipboard_paste"]
    assert out_client == "5.mouse,3.100,3.200,1.1;"

    # Server attempts blocked file download (stream 12) + blob + end + safe sync frame
    server_stream = (
        "4.file,2.12,10.text/plain,9.relay.cid;4.blob,2.12,4.ZGF0;3.end,2.12;4.sync,4.9001;"
    )
    out_server, blocked_s = enforcer.filter_server_chunk(server_stream)
    assert blocked_s == ["file_download"]
    assert out_server == "4.sync,4.9001;"


def test_ot_proxy_no_trailing_slash_redirect_and_blueprint_migration() -> None:
    """Verify OT HTTPS proxy route accepts bare asset_id without 307 loop + Alembic 0017."""
    import importlib.util
    from pathlib import Path

    settings = _make_settings()
    app = create_app(settings=settings)
    admin_hdrs = _headers(settings, role="SystemAdmin", subject="admin")

    with TestClient(app) as client:
        resp = client.get(
            "/api/v1/proxy/ot/ast:scada-hmi",
            headers=admin_hdrs,
            follow_redirects=False,
        )
        assert resp.status_code not in {307, 308}

    mig_path = (
        Path(__file__).resolve().parents[1]
        / "alembic"
        / "versions"
        / "0017_v2_6_1_onboarding_blueprints.py"
    )
    spec = importlib.util.spec_from_file_location("mig_0017", mig_path)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    assert mod.revision == "0017_v2_6_1_onboarding_blueprints"
    assert mod.down_revision == "0016_v2_6_0_tickets_email_concierge"
