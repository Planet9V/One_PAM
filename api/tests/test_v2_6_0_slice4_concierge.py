"""Slice 4 TDD verification for toggleable Option D: Airlock Concierge Crew."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from onepam.ai.llm_client import LLMCompletionResult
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


def _auth_header(
    cfg: AirlockSettings,
    username: str,
    role: str,
    zones: list[str] | None = None,
) -> dict[str, str]:
    token = issue_token(
        subject=username,
        role=role,
        zones=zones or ["*"],
        master_key_b64=cfg.master_key,
    )
    return {"Authorization": f"Bearer {token}"}


def test_concierge_multi_thread_and_confirmed_mutation_with_offline_fallback() -> None:
    """Verify multi-thread creation, read tools, confirmation cards, and mutation execution."""
    cfg = _make_settings(ai_concierge_enabled=True, llm_provider="disabled")
    app = create_app(cfg)

    with TestClient(app) as client:
        op_headers = _auth_header(cfg, "marcus_controls", "Operator")
        auditor_headers = _auth_header(cfg, "casey_auditor", "SecurityAuditor")

        # 1. Check status reflects enabled concierge and 4 specialists
        status_resp = client.get("/api/v1/concierge/status", headers=op_headers)
        assert status_resp.status_code == 200
        status_body = status_resp.json()
        assert status_body["enabled"] is True
        assert len(status_body["specialists"]) == 4

        # 2. Create thread for Field Concierge
        thread_resp = client.post(
            "/api/v1/concierge/threads",
            headers=op_headers,
            json={"specialist": "field_concierge", "title": "Turbine Check"},
        )
        assert thread_resp.status_code == 200
        thread_id = thread_resp.json()["thread_id"]

        # 3. Post message asking to open a ticket -> proposes action WITHOUT auto-creating
        turn_resp = client.post(
            f"/api/v1/concierge/threads/{thread_id}/messages",
            headers=op_headers,
            json={"content": "Create a work order for Pump 4 valve calibration"},
        )
        assert turn_resp.status_code == 200
        turn = turn_resp.json()
        assert len(turn["proposed_actions"]) == 1
        action = turn["proposed_actions"][0]
        assert action["tool_name"] == "create_ticket"
        assert action["status"] == "pending_confirmation"

        # 4. SecurityAuditor cannot confirm write mutations (403)
        forbidden = client.post(
            f"/api/v1/concierge/actions/{action['action_id']}/confirm",
            headers=auditor_headers,
        )
        assert forbidden.status_code == 403

        # 5. Operator confirms -> ticket is actually created in persistent store
        confirm_resp = client.post(
            f"/api/v1/concierge/actions/{action['action_id']}/confirm",
            headers=op_headers,
        )
        assert confirm_resp.status_code == 200
        confirmed = confirm_resp.json()
        assert confirmed["status"] == "executed"
        created_ref = confirmed["result"]["ticket_ref"]
        assert created_ref.startswith(("AIR-", "WO-"))

        tickets = client.get("/api/v1/tickets", headers=op_headers).json()
        assert any(t["ticket_ref"] == created_ref for t in tickets)


def test_concierge_uses_openrouter_or_ollama_llm_when_configured_and_honors_toggle() -> None:
    """Verify LLM client orchestration for OpenRouter/Ollama and agentic mode toggle gating."""
    cfg = _make_settings(
        ai_concierge_enabled=True,
        llm_provider="openrouter",
        llm_model="openai/gpt-4o-mini",
        llm_api_key="sk-or-test-key",
    )
    app = create_app(cfg)

    mock_llm_result = LLMCompletionResult(
        content='{"reply": "I prepared a 45-minute Vendor Airlock pass for Siemens Controls."}',
        parsed_json={
            "reply": "I prepared a 45-minute Vendor Airlock pass for Siemens Controls.",
            "proposed_action": {
                "tool_name": "issue_vendor_pass",
                "title": "Issue 45m Vendor Pass for Siemens Controls",
                "summary": "Time-boxed SCADA HMI escort window with email invite.",
                "args": {
                    "asset_id": "ast-plc-west",
                    "vendor_name": "Siemens Controls",
                    "vendor_email": "field@siemens.example",
                    "ttl_minutes": 45,
                },
            },
        },
        provider="openrouter",
        model="openai/gpt-4o-mini",
        latency_ms=42,
    )

    with TestClient(app) as client:
        admin_headers = _auth_header(cfg, "admin", "SystemAdmin")
        op_headers = _auth_header(cfg, "marcus_controls", "Operator")

        thread_id = client.post(
            "/api/v1/concierge/threads",
            headers=op_headers,
            json={"specialist": "dispatch_coordinator", "title": "Vendor Dispatch"},
        ).json()["thread_id"]

        with patch(
            "onepam.concierge.orchestrator.UniversalLLMClient.complete_json",
            new=AsyncMock(return_value=mock_llm_result),
        ):
            turn = client.post(
                f"/api/v1/concierge/threads/{thread_id}/messages",
                headers=op_headers,
                json={"content": "Invite Siemens to ast-plc-west for 45 minutes"},
            )
            assert turn.status_code == 200
            body = turn.json()
            assert body["proposed_actions"][0]["tool_name"] == "issue_vendor_pass"
            action_id = body["proposed_actions"][0]["action_id"]

        # Confirm Vendor Pass -> issues guest share and records email delivery
        exec_resp = client.post(
            f"/api/v1/concierge/actions/{action_id}/confirm",
            headers=op_headers,
        )
        assert exec_resp.status_code == 200
        exec_body = exec_resp.json()
        assert exec_body["status"] == "executed"
        assert exec_body["result"]["share_id"]
        assert "verification_code" in exec_body["result"]

        # Reject path test on another proposed action
        turn2 = client.post(
            f"/api/v1/concierge/threads/{thread_id}/messages",
            headers=op_headers,
            json={"content": "Create a work order for PLC firmware review"},
        ).json()
        act2_id = turn2["proposed_actions"][0]["action_id"]
        rej = client.post(f"/api/v1/concierge/actions/{act2_id}/reject", headers=op_headers)
        assert rej.status_code == 200
        assert rej.json()["status"] == "rejected"

        # Admin disables Concierge toggle -> turns return 503 while status reflects enabled=False
        off_resp = client.put(
            "/api/v1/admin/settings",
            headers=admin_headers,
            json={"settings": {"ai_concierge_enabled": False}},
        )
        assert off_resp.status_code == 200

        status_off = client.get("/api/v1/concierge/status", headers=op_headers)
        assert status_off.status_code == 200
        assert status_off.json()["enabled"] is False

        blocked_turn = client.post(
            f"/api/v1/concierge/threads/{thread_id}/messages",
            headers=op_headers,
            json={"content": "List open tickets"},
        )
        assert blocked_turn.status_code == 503
