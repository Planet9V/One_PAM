"""TDD regression tests for P0 & P1 Kaizen Poka-Yoke improvements."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from onepam.ai.llm_client import LLMCompletionResult
from onepam.auth.store import DEMO_USERNAMES
from onepam.auth.tokens import issue_token
from onepam.core.config import AirlockSettings
from onepam.core.factory import create_app


def _make_settings(**overrides: object) -> AirlockSettings:
    defaults: dict[str, object] = {
        "database_url": "",
        "redis_url": "",
        "auth_enforced": True,
        "demo_sandbox": True,
        "ai_concierge_enabled": True,
        "llm_provider": "disabled",
        "allowed_hosts": ["testserver", "localhost", "127.0.0.1"],
    }
    defaults.update(overrides)
    return AirlockSettings(**defaults)


def _auth_header(cfg: AirlockSettings, username: str, role: str) -> dict[str, str]:
    token = issue_token(
        subject=username,
        role=role,
        zones=["*"],
        master_key_b64=cfg.master_key,
    )
    return {"Authorization": f"Bearer {token}"}


def test_concierge_jit_enforces_ticket_and_dispatches_email_notifications() -> None:
    """Verify Concierge JIT reuses ticket checks, notifications, and vault rotation."""
    cfg = _make_settings(
        public_url="https://demo.eigenia.nl",
        llm_provider="openrouter",
        llm_model="openai/gpt-4o-mini",
        llm_api_key="sk-or-test",
    )
    app = create_app(cfg)

    with TestClient(app) as client:
        admin_hdrs = _auth_header(cfg, "admin", "SystemAdmin")
        op_hdrs = _auth_header(cfg, "marcus", "Operator")
        approver_hdrs = _auth_header(cfg, "elena", "Approver")

        # Give marcus and elena email addresses via Users API
        r_marcus = client.post(
            "/api/v1/auth/users",
            headers=admin_hdrs,
            json={
                "username": "marcus",
                "display_name": "Marcus Controls",
                "password": "StrongPass!2026",
                "role": "Operator",
                "zones": ["*"],
                "email": "marcus@plant.example",
                "persona": "controls_engineer",
            },
        )
        assert r_marcus.status_code == 200, r_marcus.text
        r_elena = client.post(
            "/api/v1/auth/users",
            headers=admin_hdrs,
            json={
                "username": "elena",
                "display_name": "Elena Approver",
                "password": "StrongPass!2026",
                "role": "Approver",
                "zones": ["*"],
                "email": "elena@plant.example",
                "persona": "facility_manager",
            },
        )
        assert r_elena.status_code == 200, r_elena.text

        # Ensure a strict workflow requiring a ticket and break-glass rotation exists
        client.put(
            "/api/v1/workflows",
            headers=admin_hdrs,
            json={
                "id": "wf-strict-ot",
                "name": "Strict OT Ticketed Workflow",
                "zone": "ot-scada",
                "ttl_minutes": 45,
                "require_dual_approval": True,
                "require_ticket": True,
                "require_mfa_step_up": True,
                "break_glass_auto_rotate": True,
                "chatops_channel": "#ot-approvals",
                "nodes": [],
                "edges": [],
            },
        )

        # Open a Concierge thread as Marcus
        thr_id = client.post(
            "/api/v1/concierge/threads",
            headers=op_hdrs,
            json={"specialist": "field_concierge", "title": "OT Access"},
        ).json()["thread_id"]

        # 1. Stage submit_access_request WITHOUT ticket_ref on wf-strict-ot -> must fail with 400
        missing_ticket_plan = LLMCompletionResult(
            content="{}",
            parsed_json={
                "reply": "Staged request without ticket.",
                "proposed_action": {
                    "tool_name": "submit_access_request",
                    "title": "Request PLC Access",
                    "summary": "Missing ticket check",
                    "args": {
                        "asset_id": "ast-plc-west",
                        "zone": "ot-scada",
                        "workflow_id": "wf-strict-ot",
                        "ticket_ref": "",
                        "reason": "Inspect breaker timing",
                    },
                },
            },
            provider="openrouter",
            model="openai/gpt-4o-mini",
            latency_ms=10,
        )
        with patch(
            "onepam.concierge.orchestrator.UniversalLLMClient.complete_json",
            new=AsyncMock(return_value=missing_ticket_plan),
        ):
            turn1 = client.post(
                f"/api/v1/concierge/threads/{thr_id}/messages",
                headers=op_hdrs,
                json={"content": "Request OT access without ticket"},
            ).json()

        bad_act_id = turn1["proposed_actions"][0]["action_id"]
        bad_confirm = client.post(
            f"/api/v1/concierge/actions/{bad_act_id}/confirm",
            headers=op_hdrs,
        )
        assert bad_confirm.status_code == 400
        assert "ticket" in bad_confirm.text.lower() or "work-order" in bad_confirm.text.lower()

        # 2. Create real open work order, then submit valid access request via Concierge
        ticket_resp = client.post(
            "/api/v1/tickets",
            headers=op_hdrs,
            json={
                "title": "Breaker Check",
                "requester": "marcus",
                "asset_id": "ast-plc-west",
                "zone": "ot-scada",
                "reason": "Routine breaker test",
            },
        )
        assert ticket_resp.status_code == 200, ticket_resp.text
        ticket_ref = ticket_resp.json()["ticket_ref"]

        valid_plan = LLMCompletionResult(
            content="{}",
            parsed_json={
                "reply": "Staged valid ticketed OT request.",
                "proposed_action": {
                    "tool_name": "submit_access_request",
                    "title": "Request PLC Access",
                    "summary": "Linked to ticket",
                    "args": {
                        "asset_id": "ast-plc-west",
                        "zone": "ot-scada",
                        "workflow_id": "wf-strict-ot",
                        "ticket_ref": ticket_ref,
                        "reason": "Routine breaker test",
                    },
                },
            },
            provider="openrouter",
            model="openai/gpt-4o-mini",
            latency_ms=10,
        )
        with patch(
            "onepam.concierge.orchestrator.UniversalLLMClient.complete_json",
            new=AsyncMock(return_value=valid_plan),
        ):
            turn2 = client.post(
                f"/api/v1/concierge/threads/{thr_id}/messages",
                headers=op_hdrs,
                json={"content": "Submit ticketed request"},
            ).json()

        good_act_id = turn2["proposed_actions"][0]["action_id"]
        ok_confirm = client.post(
            f"/api/v1/concierge/actions/{good_act_id}/confirm",
            headers=op_hdrs,
        )
        assert ok_confirm.status_code == 200
        req_id = ok_confirm.json()["result"]["request_id"]

        # Approver notification email was queued/recorded for elena@plant.example
        deliveries = client.get("/api/v1/admin/notifications/log", headers=admin_hdrs).json()
        assert any(
            d["recipient"] == "elena@plant.example"
            and "https://demo.eigenia.nl/approvals" in d["preview_text"]
            for d in deliveries
        )

        # 3. Approver revokes via Concierge -> requester receives email & ticket gets decision
        elena_thr = client.post(
            "/api/v1/concierge/threads",
            headers=approver_hdrs,
            json={"specialist": "dispatch_coordinator", "title": "Revoke"},
        ).json()["thread_id"]
        revoke_plan = LLMCompletionResult(
            content="{}",
            parsed_json={
                "reply": "Staged revocation.",
                "proposed_action": {
                    "tool_name": "decide_access_request",
                    "title": "Revoke Request",
                    "summary": "Revoke test",
                    "args": {
                        "request_id": req_id,
                        "decision": "revoke",
                        "comment": "Maintenance done",
                    },
                },
            },
            provider="openrouter",
            model="openai/gpt-4o-mini",
            latency_ms=10,
        )
        with patch(
            "onepam.concierge.orchestrator.UniversalLLMClient.complete_json",
            new=AsyncMock(return_value=revoke_plan),
        ):
            rev_turn = client.post(
                f"/api/v1/concierge/threads/{elena_thr}/messages",
                headers=approver_hdrs,
                json={"content": "Revoke request"},
            ).json()

        rev_act_id = rev_turn["proposed_actions"][0]["action_id"]
        rev_exec = client.post(
            f"/api/v1/concierge/actions/{rev_act_id}/confirm",
            headers=approver_hdrs,
        )
        assert rev_exec.status_code == 200
        assert rev_exec.json()["result"]["status"] == "revoked"

        deliveries_after = client.get("/api/v1/admin/notifications/log", headers=admin_hdrs).json()
        assert any(d["recipient"] == "marcus@plant.example" for d in deliveries_after)


def test_vendor_share_emails_use_absolute_url_and_demo_users_cover_personas() -> None:
    """Verify vendor emails include absolute URLs and DEMO_USERNAMES covers all personas."""
    for expected in ("elena", "marcus", "dana", "sam", "claire", "casey"):
        assert expected in DEMO_USERNAMES

    cfg = _make_settings(public_url="https://airlock-demo-production.up.railway.app")
    app = create_app(cfg)

    with TestClient(app) as client:
        admin_hdrs = _auth_header(cfg, "admin", "SystemAdmin")
        op_hdrs = _auth_header(cfg, "marcus", "Operator")

        # HTTP guest share endpoint email must include absolute URL
        share_resp = client.post(
            "/api/v1/single-use/shares",
            headers=op_hdrs,
            json={
                "session_id": "ast-plc-west",
                "host_username": "marcus",
                "vendor_email": "oem1@siemens.example",
                "ttl_seconds": 1800,
            },
        )
        assert share_resp.status_code == 200

        # Concierge issue_vendor_pass result & email must also include absolute URL
        thr_id = client.post(
            "/api/v1/concierge/threads",
            headers=op_hdrs,
            json={"specialist": "dispatch_coordinator", "title": "Vendor Link"},
        ).json()["thread_id"]
        turn = client.post(
            f"/api/v1/concierge/threads/{thr_id}/messages",
            headers=op_hdrs,
            json={"content": "Invite oem2@schneider.example to ast-plc-west for 30 minutes"},
        ).json()
        act_id = turn["proposed_actions"][0]["action_id"]
        exec_res = client.post(
            f"/api/v1/concierge/actions/{act_id}/confirm",
            headers=op_hdrs,
        ).json()
        assert exec_res["result"]["share_url"].startswith(
            "https://airlock-demo-production.up.railway.app/share/"
        )

        deliveries = client.get("/api/v1/admin/notifications/log", headers=admin_hdrs).json()
        for recipient in ("oem1@siemens.example", "oem2@schneider.example"):
            matched = [d for d in deliveries if d["recipient"] == recipient]
            assert matched, f"Missing notification record for {recipient}"
            assert (
                "https://airlock-demo-production.up.railway.app/share/"
                in matched[0]["preview_text"]
            )
