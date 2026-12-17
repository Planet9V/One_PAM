"""Tests for v2.8 ITIL OT Access Process Builder, Compiler, Approval Groups, Bundled Shares & Watch Live."""

from __future__ import annotations

import pytest

from onepam.workflows.compiler import (
    compile_workflow_graph,
    sync_workflow_legacy_fields,
    validate_workflow_graph,
)
from onepam.workflows.models import WorkflowDefinition


def _build_full_itil_workflow() -> WorkflowDefinition:
    return WorkflowDefinition(
        id="wf-itil-plc-2stage",
        name="PLC Vendor Maintenance (Full ITIL 2-Stage)",
        zone="ot-energy-ems",
        ttl_minutes=45,
        nodes=[
            {
                "id": "n-intake",
                "type": "itilNode",
                "position": {"x": 0, "y": 0},
                "data": {
                    "category": "initiation",
                    "blockType": "intake_work_order",
                    "label": "Work Order Intake",
                    "config": {
                        "channel": "work_order",
                        "require_ticket": True,
                        "require_mfa": True,
                        "break_glass": False,
                    },
                },
            },
            {
                "id": "n-stage1",
                "type": "itilNode",
                "position": {"x": 360, "y": 0},
                "data": {
                    "category": "approval",
                    "blockType": "approval_group_gate",
                    "label": "Stage 1: OT Lead",
                    "config": {
                        "approval_groups": ["ot-lead"],
                        "quorum": 1,
                        "stage_order": 1,
                        "escalation_minutes": 10,
                        "escalation_group": "ot-security",
                    },
                },
            },
            {
                "id": "n-cond",
                "type": "itilNode",
                "position": {"x": 720, "y": 0},
                "data": {
                    "category": "approval",
                    "blockType": "condition_criticality",
                    "label": "Criticality >= 80",
                    "config": {
                        "min_criticality": 80,
                    },
                },
            },
            {
                "id": "n-stage2",
                "type": "itilNode",
                "position": {"x": 1080, "y": 0},
                "data": {
                    "category": "approval",
                    "blockType": "approval_group_gate",
                    "label": "Stage 2: Facility Manager",
                    "config": {
                        "approval_groups": ["facility-manager"],
                        "quorum": 1,
                        "stage_order": 2,
                    },
                },
            },
            {
                "id": "n-window",
                "type": "itilNode",
                "position": {"x": 1440, "y": 0},
                "data": {
                    "category": "window",
                    "blockType": "window_selectable_ttl",
                    "label": "45m Selectable Window",
                    "config": {
                        "default_ttl_minutes": 45,
                        "max_ttl_minutes": 90,
                        "allow_requester_choice": True,
                        "soft_freeze_on_anomaly": True,
                    },
                },
            },
            {
                "id": "n-delivery",
                "type": "itilNode",
                "position": {"x": 1800, "y": 0},
                "data": {
                    "category": "delivery",
                    "blockType": "delivery_email_pin",
                    "label": "Email + SMS + PIN",
                    "config": {
                        "channels": ["email", "sms", "portal_link"],
                        "require_pin": True,
                        "embed_pin_in_email": False,
                        "recipient_source": "vendor_email",
                    },
                },
            },
            {
                "id": "n-targets",
                "type": "itilNode",
                "position": {"x": 2160, "y": 0},
                "data": {
                    "category": "target",
                    "blockType": "target_asset_group",
                    "label": "Substation Maintenance Bundle",
                    "config": {
                        "targets": [
                            {
                                "asset_id": "ast:energy-ems-hmi",
                                "asset_name": "Energy Substation EMS HMI",
                                "zone": "ot-energy-ems",
                                "protocol": "HTTPS",
                                "access_mode": "read_only",
                            },
                            {
                                "asset_id": "ast:energy-feeder-plc",
                                "asset_name": "Substation Feeder PLC",
                                "zone": "ot-energy-ems",
                                "protocol": "Modbus/TCP",
                                "access_mode": "guarded_l7",
                            },
                        ]
                    },
                },
            },
            {
                "id": "n-prov",
                "type": "itilNode",
                "position": {"x": 2520, "y": 0},
                "data": {
                    "category": "provisioning",
                    "blockType": "prov_6gate_check",
                    "label": "6-Gate + Sentinel Block",
                    "config": {
                        "run_6gate_precheck": True,
                        "fail_closed_on_gate_error": True,
                        "sentinel_mode": "block",
                        "require_live_monitor": True,
                    },
                },
            },
            {
                "id": "n-notify-deny",
                "type": "itilNode",
                "position": {"x": 360, "y": 240},
                "data": {
                    "category": "notification",
                    "blockType": "notify_siem_malcolm",
                    "label": "Deny Alert to SIEM",
                    "config": {
                        "channel": "siem_syslog",
                        "target": "#ot-security",
                        "events": ["denied", "escalated"],
                    },
                },
            },
            {
                "id": "n-closeout",
                "type": "itilNode",
                "position": {"x": 2880, "y": 0},
                "data": {
                    "category": "closeout",
                    "blockType": "closeout_rotate_creds",
                    "label": "Rotate, Close Ticket & Seal",
                    "config": {
                        "terminate_on_expiry": True,
                        "rotate_credentials": True,
                        "auto_close_ticket": True,
                        "seal_merkle_audit": True,
                    },
                },
            },
        ],
        edges=[
            {"id": "e1", "source": "n-intake", "target": "n-stage1"},
            {"id": "e2", "source": "n-stage1", "target": "n-cond"},
            {"id": "e3", "source": "n-cond", "target": "n-stage2"},
            {"id": "e4", "source": "n-stage2", "target": "n-window"},
            {"id": "e5", "source": "n-window", "target": "n-delivery"},
            {"id": "e6", "source": "n-delivery", "target": "n-targets"},
            {"id": "e7", "source": "n-targets", "target": "n-prov"},
            {"id": "e8", "source": "n-prov", "target": "n-closeout"},
            {
                "id": "e-deny",
                "source": "n-stage1",
                "target": "n-notify-deny",
                "sourceHandle": "deny",
                "label": "On Deny",
            },
        ],
    )


def test_compile_legacy_workflow_preserves_4eyes_and_ttl() -> None:
    wf = WorkflowDefinition(
        id="wf-ot-4eyes",
        name="Legacy 4-Eyes",
        zone="ot-scada",
        ttl_minutes=30,
        require_dual_approval=True,
        require_ticket=True,
        break_glass_auto_rotate=True,
        nodes=[],
        edges=[],
    )
    spec = compile_workflow_graph(wf)
    assert len(spec.approval_stages) == 1
    assert spec.approval_stages[0].quorum == 2
    assert spec.intake.require_ticket is True
    assert spec.window.default_ttl_minutes == 30
    assert spec.closeout.rotate_credentials is True


def test_compile_itil_2stage_multi_asset_and_criticality() -> None:
    wf = _build_full_itil_workflow()
    spec = compile_workflow_graph(wf)
    assert len(spec.approval_stages) == 2
    assert spec.approval_stages[0].approval_groups == ["ot-lead"]
    assert spec.approval_stages[0].escalation_minutes == 10
    assert spec.approval_stages[0].escalation_group == "ot-security"
    assert spec.approval_stages[1].approval_groups == ["facility-manager"]
    assert spec.approval_stages[1].min_criticality == 80
    assert len(spec.targets) == 2
    assert spec.targets[0].asset_id == "ast:energy-ems-hmi"
    assert spec.targets[0].access_mode == "read_only"
    assert spec.targets[1].asset_id == "ast:energy-feeder-plc"
    assert spec.targets[1].access_mode == "guarded_l7"
    assert set(spec.delivery.channels) == {"email", "sms", "portal_link"}
    assert spec.provisioning.run_6gate_precheck is True
    assert spec.provisioning.fail_closed_on_gate_error is True
    assert spec.provisioning.sentinel_mode == "block"
    assert "n-notify-deny" in spec.on_deny_notification_nodes
    assert spec.closeout.rotate_credentials is True
    assert spec.closeout.auto_close_ticket is True

    synced = sync_workflow_legacy_fields(wf)
    assert synced.require_dual_approval is True
    assert synced.require_ticket is True
    assert synced.ttl_minutes == 45
    assert synced.break_glass_auto_rotate is True


def test_validate_detects_cycle_and_disconnected_node() -> None:
    wf = WorkflowDefinition(
        id="wf-bad",
        name="Cyclic Workflow",
        zone="ot-scada",
        nodes=[
            {"id": "a", "type": "itilNode", "data": {"category": "initiation", "label": "A"}},
            {"id": "b", "type": "itilNode", "data": {"category": "approval", "label": "B"}},
            {"id": "c", "type": "itilNode", "data": {"category": "closeout", "label": "Orphan"}},
        ],
        edges=[
            {"id": "e1", "source": "a", "target": "b"},
            {"id": "e2", "source": "b", "target": "a"},
        ],
    )
    res = validate_workflow_graph(wf)
    assert res.valid is False
    assert any("cycle" in e.lower() for e in res.errors)
    assert any("c" in w or "disconnect" in w.lower() for w in res.warnings)


async def test_two_stage_approval_group_routing_and_no_double_approve() -> None:
    from onepam.workflows.models import JITDecisionIn, JITRequestIn
    from onepam.workflows.store import WorkflowStore

    store = WorkflowStore()
    wf = _build_full_itil_workflow()
    await store.upsert_workflow(wf)

    req = await store.submit_request_async(
        JITRequestIn(
            requester="marcus",
            asset_id="ast:energy-ems-hmi",
            zone="ot-energy-ems",
            workflow_id=wf.id,
            ticket_ref="WO-1001",
            reason="Calibrate feeder relay",
            vendor_email="vendor@partner.eu",
        ),
        asset_criticality=90,
    )
    assert req.status == "pending"
    assert req.current_stage_index == 0
    assert len(req.stage_approvals) == 2

    # Elena only has facility-manager, NOT ot-lead -> rejected on Stage 1
    with pytest.raises(PermissionError):
        await store.decide_request_async(
            req.id,
            JITDecisionIn(approver="elena", decision="approve"),
            approver_groups=["facility-manager"],
        )

    # Priya has ot-lead -> completes Stage 1, advances to Stage 2
    after_s1 = await store.decide_request_async(
        req.id,
        JITDecisionIn(approver="priya", decision="approve"),
        approver_groups=["ot-lead"],
    )
    assert after_s1.status == "pending"
    assert after_s1.current_stage_index == 1
    assert after_s1.approvers == ["priya"]

    # Priya even if also tagged facility-manager cannot double-approve across stages
    with pytest.raises(ValueError):
        await store.decide_request_async(
            req.id,
            JITDecisionIn(approver="priya", decision="approve"),
            approver_groups=["ot-lead", "facility-manager"],
        )

    # Elena satisfies Stage 2 -> approved
    after_s2 = await store.decide_request_async(
        req.id,
        JITDecisionIn(approver="elena", decision="approve"),
        approver_groups=["facility-manager"],
    )
    assert after_s2.status == "approved"
    assert after_s2.approvers == ["priya", "elena"]


async def test_criticality_condition_skips_stage2_for_low_criticality_asset() -> None:
    from onepam.workflows.models import JITDecisionIn, JITRequestIn
    from onepam.workflows.store import WorkflowStore

    store = WorkflowStore()
    wf = _build_full_itil_workflow()
    await store.upsert_workflow(wf)

    req = await store.submit_request_async(
        JITRequestIn(
            requester="marcus",
            asset_id="ast:energy-ems-hmi",
            zone="ot-energy-ems",
            workflow_id=wf.id,
            ticket_ref="WO-1002",
            reason="Low-criticality sensor check",
        ),
        asset_criticality=50,
    )
    assert len(req.stage_approvals) == 1
    approved = await store.decide_request_async(
        req.id,
        JITDecisionIn(approver="priya", decision="approve"),
        approver_groups=["ot-lead"],
    )
    assert approved.status == "approved"


async def test_pending_approval_escalation_unlocks_escalation_group() -> None:
    import time
    from onepam.workflows.models import JITDecisionIn, JITRequestIn
    from onepam.workflows.store import WorkflowStore

    store = WorkflowStore()
    wf = _build_full_itil_workflow()
    await store.upsert_workflow(wf)

    req = await store.submit_request_async(
        JITRequestIn(
            requester="marcus",
            asset_id="ast:energy-ems-hmi",
            zone="ot-energy-ems",
            workflow_id=wf.id,
            ticket_ref="WO-1003",
            reason="Escalation test",
        ),
        asset_criticality=50,
    )
    # 15 minutes later -> Stage 1 (escalation_minutes=10) escalates to ot-security
    escalated = await store.escalate_overdue_requests(now_ts=time.time() + 15 * 60)
    assert len(escalated) == 1
    assert escalated[0].escalated_at is not None
    assert any(ev.get("status") == "escalated" for ev in escalated[0].step_events)

    # Now an approver in ot-security (escalation_group) can approve Stage 1
    approved = await store.decide_request_async(
        req.id,
        JITDecisionIn(approver="elena", decision="approve"),
        approver_groups=["ot-security"],
    )
    assert approved.status == "approved"


async def test_auth_store_seeds_priya_and_elena_approval_groups() -> None:
    import base64, os
    from onepam.auth.store import AuthStore
    from onepam.core.crypto import EnvelopeCrypto

    crypto = EnvelopeCrypto(base64.urlsafe_b64encode(os.urandom(32)).decode())
    auth = AuthStore(crypto=crypto)
    await auth.ensure_schema_and_seed(
        bootstrap_username="admin",
        bootstrap_password="AdminPassword!2026",
        seed_demo_users=True,
        demo_user_password="OTLead!2026",
    )
    elena = await auth.get_user("elena")
    priya = await auth.get_user("priya")
    assert elena is not None
    assert "facility-manager" in elena.approval_groups
    assert priya is not None
    assert priya.role == "Approver"
    assert "ot-lead" in priya.approval_groups


async def test_bundled_multi_asset_share_single_cookie_and_acl() -> None:
    from fastapi.testclient import TestClient
    from onepam.core.config import AirlockSettings
    from onepam.core.factory import create_app

    app = create_app(
        AirlockSettings(
            auth_enforced=False,
            production_mode=False,
            seed_demo_users=True,
            demo_user_password="OTLead!2026",
        )
    )
    with TestClient(app, base_url="http://localhost") as client:
        state = app.state.airlock
        share = await state.single_use.issue_guest_share_async(
            session_id="ast:energy-ems-hmi",
            host_username="elena",
            vendor_email="vendor@siemens-field.example",
            ttl_seconds=1800,
            ticket_ref="WO-BUNDLE-1",
            bundled_assets=[
                {
                    "asset_id": "ast:energy-ems-hmi",
                    "asset_name": "Energy Substation EMS HMI",
                    "zone": "ot-energy-ems",
                    "protocol": "HTTPS",
                    "access_mode": "read_only",
                },
                {
                    "asset_id": "ast:water-scada-hmi",
                    "asset_name": "Municipal Water SCADA HMI",
                    "zone": "ot-water-wtp",
                    "protocol": "HTTPS",
                    "access_mode": "interactive",
                },
            ],
            sentinel_mode="soft_freeze",
        )
        join_res = client.post(
            "/api/v1/single-use/shares/join",
            json={"share_id": share.share_id, "verification_code": share.verification_code},
        )
        assert join_res.status_code == 200

        # Session endpoint exposes both bundled assets under the single vendor cookie
        sess_res = client.get(f"/api/v1/single-use/shares/{share.share_id}/session")
        assert sess_res.status_code == 200
        body = sess_res.json()
        bundled_ids = [b["asset_id"] for b in body["bundled_assets"]]
        assert bundled_ids == ["ast:energy-ems-hmi", "ast:water-scada-hmi"]

        # Unbundled third asset is rejected with 403
        unbundled = client.get("/api/v1/proxy/ot/ast:scada-hmi?vendor_scope=1")
        assert unbundled.status_code == 403

        # Asset A is read_only -> POST mutation blocked with 403
        ro_post = client.post("/api/v1/proxy/ot/ast:energy-ems-hmi?vendor_scope=1", json={"x": 1})
        assert ro_post.status_code == 403

        # Guard knows Asset A is read-only and Asset B is interactive
        guard = state.active_session_guards[f"vendor-{share.share_id}"]
        assert guard.is_asset_read_only("ast:energy-ems-hmi") is True
        assert guard.is_asset_read_only("ast:water-scada-hmi") is False


def test_sentinel_mode_observe_vs_block() -> None:
    from onepam.sentinel.session_guard import SessionGuardStateMachine

    obs = SessionGuardStateMachine(
        session_id="s-obs",
        zone="ot-scada",
        operator="vendor",
        sentinel_mode="observe",
    )
    t_obs = obs.evaluate_command(95, "AUTO_KILL", "High risk test")
    assert t_obs.phase == "OBSERVE"
    assert t_obs.input_locked is False

    blk = SessionGuardStateMachine(
        session_id="s-blk",
        zone="ot-scada",
        operator="vendor",
        sentinel_mode="block",
    )
    t_blk = blk.evaluate_command(95, "AUTO_KILL", "High risk test")
    assert t_blk.phase == "EMERGENCY_STOP"
    assert t_blk.input_locked is True


async def test_6gate_fail_closed_delivery_outbox_redaction_closeout_and_run_state() -> None:
    from fastapi.testclient import TestClient
    from onepam.auth.tokens import issue_token
    from onepam.core.config import AirlockSettings
    from onepam.core.factory import create_app
    from onepam.workflows.service import validate_webhook_url_for_ssrf

    # SSRF guard check in production_mode
    with pytest.raises(ValueError):
        validate_webhook_url_for_ssrf(
            "http://169.254.169.254/latest/meta-data",
            production_mode=True,
        )

    app = create_app(
        AirlockSettings(
            auth_enforced=False,
            production_mode=False,
            seed_demo_users=True,
            demo_user_password="OTLead!2026",
        )
    )
    with TestClient(app, base_url="http://localhost") as client:
        state = app.state.airlock
        # Save a full ITIL workflow (disable fail-closed on first test, then test fail-closed separately)
        wf = _build_full_itil_workflow()
        # First test: fail-closed 6-gate check blocks grant when primary asset is unreachable
        put_res = client.put("/api/v1/workflows", json=wf.model_dump(mode="json"))
        assert put_res.status_code == 200

        # Create a real built-in work ticket
        tk_res = client.post(
            "/api/v1/tickets",
            json={
                "title": "Substation Relay Calibration",
                "requester": "marcus",
                "asset_id": "ast:energy-ems-hmi",
                "zone": "ot-energy-ems",
                "priority": "high",
                "reason": "Scheduled maintenance",
            },
        )
        assert tk_res.status_code == 200
        ticket_ref = tk_res.json()["ticket_ref"]

        # Submit JIT request as marcus
        marcus_tok = issue_token(
            subject="marcus",
            role="Operator",
            zones=["*"],
            mfa_verified=True,
            master_key_b64=state.settings.master_key,
        )
        sub_res = client.post(
            "/api/v1/jit/requests",
            headers={"Authorization": f"Bearer {marcus_tok}"},
            json={
                "requester": "marcus",
                "asset_id": "ast:energy-ems-hmi",
                "zone": "ot-energy-ems",
                "workflow_id": wf.id,
                "ticket_ref": ticket_ref,
                "reason": "Calibrate relay settings",
                "vendor_email": "vendor@abb-service.example",
                "vendor_phone": "+15550199",
                "ttl_minutes": 45,
            },
        )
        assert sub_res.status_code == 200
        req_id = sub_res.json()["id"]

        # Approve Stage 1 as priya (ot-lead) and Stage 2 as elena (facility-manager)
        priya_tok = issue_token(
            subject="priya",
            role="Approver",
            zones=["*"],
            mfa_verified=True,
            master_key_b64=state.settings.master_key,
        )
        elena_tok = issue_token(
            subject="elena",
            role="Approver",
            zones=["*"],
            mfa_verified=True,
            master_key_b64=state.settings.master_key,
        )
        s1_res = client.post(
            f"/api/v1/jit/requests/{req_id}/decide",
            headers={"Authorization": f"Bearer {priya_tok}"},
            json={"approver": "priya", "decision": "approve"},
        )
        assert s1_res.status_code == 200
        assert s1_res.json()["status"] == "pending"

        # With fail_closed_on_gate_error=True and no running lab container in unit test -> blocked!
        s2_res = client.post(
            f"/api/v1/jit/requests/{req_id}/decide",
            headers={"Authorization": f"Bearer {elena_tok}"},
            json={"approver": "elena", "decision": "approve"},
        )
        assert s2_res.status_code == 200
        s2_body = s2_res.json()
        assert s2_body["status"] == "approved"
        assert s2_body["provisioning_status"] == "blocked"
        assert s2_body["issued_share_id"] == ""
        assert (
            state.workflow_store.has_active_approved_grant(
                requester="marcus", zone="ot-energy-ems", asset_id="ast:energy-ems-hmi"
            )
            is False
        )

        # Now toggle fail_closed_on_gate_error=False on workflow & call retry-provisioning
        for node in wf.nodes:
            if node["id"] == "n-prov":
                node["data"]["config"]["fail_closed_on_gate_error"] = False
        assert client.put("/api/v1/workflows", json=wf.model_dump(mode="json")).status_code == 200

        retry_res = client.post(
            f"/api/v1/workflows/runs/{req_id}/retry-provisioning",
            headers={"Authorization": f"Bearer {elena_tok}"},
        )
        assert retry_res.status_code == 200
        retry_body = retry_res.json()
        assert retry_body["provisioning_status"] == "passed"
        assert retry_body["issued_share_id"].startswith("shr_")
        assert len(retry_body["issued_verification_code"]) == 6
        assert len(retry_body["delivery_receipts"]) >= 2

        # PIN redaction check: SecurityAuditor sees "***" on /jit/requests and /workflows/.../runs/...
        auditor_tok = issue_token(
            subject="casey",
            role="SecurityAuditor",
            zones=["*"],
            mfa_verified=True,
            master_key_b64=state.settings.master_key,
        )
        aud_list = client.get(
            "/api/v1/jit/requests",
            headers={"Authorization": f"Bearer {auditor_tok}"},
        )
        assert aud_list.status_code == 200
        aud_req = next(r for r in aud_list.json() if r["id"] == req_id)
        assert aud_req["issued_verification_code"] == "***"

        run_aud = client.get(
            f"/api/v1/workflows/{wf.id}/runs/{req_id}",
            headers={"Authorization": f"Bearer {auditor_tok}"},
        )
        assert run_aud.status_code == 200
        assert run_aud.json()["request"]["issued_verification_code"] == "***"

        # Approver sees real PIN and live node_states on /workflows/{wf_id}/runs/{req_id}
        run_elena = client.get(
            f"/api/v1/workflows/{wf.id}/runs/{req_id}",
            headers={"Authorization": f"Bearer {elena_tok}"},
        )
        assert run_elena.status_code == 200
        run_data = run_elena.json()
        assert run_data["request"]["issued_verification_code"] == retry_body["issued_verification_code"]
        assert run_data["node_states"]["n-intake"]["status"] == "completed"
        assert run_data["node_states"]["n-stage1"]["status"] == "completed"
        assert run_data["node_states"]["n-stage2"]["status"] == "completed"
        assert run_data["node_states"]["n-delivery"]["status"] == "completed"

        # Attach an active OT SessionGuardStateMachine for the issued share so close-out exercises live stop
        from onepam.sentinel.session_guard import SessionGuardStateMachine

        live_guard = SessionGuardStateMachine(
            session_id=f"vendor-{retry_body['issued_share_id']}",
            zone="ot-energy-ems",
            operator="vendor@abb-service.example",
            ot_safe_mode=True,
        )
        state.active_session_guards[live_guard.session_id] = live_guard

        # Close-out kills active guard, rotates credentials, auto-closes work ticket, and seals Merkle audit hash
        co_res = client.post(
            f"/api/v1/workflows/runs/{req_id}/closeout",
            headers={"Authorization": f"Bearer {elena_tok}"},
            json={"summary": "Maintenance complete and verified"},
        )
        assert co_res.status_code == 200
        co_body = co_res.json()
        assert co_body["closeout_report"] is not None
        assert co_body["closeout_report"]["sessions_closed"] == 1
        assert live_guard.phase == "EMERGENCY_STOP"
        assert co_body["closeout_report"]["ticket_closed"] is True
        assert co_body["closeout_report"]["audit_event_hash"]


async def test_review_fixes_redecide_guard_ssrf_stage_isolation_and_multinode_or() -> None:
    import time
    from onepam.workflows.models import JITDecisionIn, JITRequestIn
    from onepam.workflows.service import validate_webhook_url_for_ssrf
    from onepam.workflows.store import WorkflowStore

    # 1. Hardened SSRF blocks IPv4-mapped IPv6 and embedded userinfo in production_mode
    with pytest.raises(ValueError):
        validate_webhook_url_for_ssrf("https://[::ffff:169.254.169.254]/hook", production_mode=True)
    with pytest.raises(ValueError):
        validate_webhook_url_for_ssrf("https://user:pass@example.com/hook", production_mode=True)

    # 2. Multi-node provisioning + closeout OR-merge preserves earlier True flags
    wf = _build_full_itil_workflow()
    wf.nodes.append(
        {
            "id": "n-prov2",
            "type": "itilNode",
            "position": {"x": 2650, "y": 0},
            "data": {
                "category": "provisioning",
                "blockType": "prov_sentinel_guard",
                "label": "Second Guard",
                "config": {"run_6gate_precheck": False, "sentinel_mode": "soft_freeze"},
            },
        }
    )
    wf.nodes.append(
        {
            "id": "n-close2",
            "type": "itilNode",
            "position": {"x": 3000, "y": 0},
            "data": {
                "category": "closeout",
                "blockType": "closeout_auto_kill",
                "label": "Second Closeout",
                "config": {"rotate_credentials": False, "auto_close_ticket": False},
            },
        }
    )
    spec = compile_workflow_graph(wf)
    assert spec.provisioning.run_6gate_precheck is True
    assert spec.provisioning.fail_closed_on_gate_error is True
    assert spec.closeout.rotate_credentials is True
    assert spec.closeout.auto_close_ticket is True

    # 3. Stage 1 escalation does NOT leak into Stage 2, and re-approving non-pending raises ValueError
    store = WorkflowStore()
    wf2 = _build_full_itil_workflow()
    await store.upsert_workflow(wf2)
    req = await store.submit_request_async(
        JITRequestIn(
            requester="marcus",
            asset_id="ast:energy-ems-hmi",
            zone="ot-energy-ems",
            workflow_id=wf2.id,
            ticket_ref="WO-ISO-1",
            reason="Stage isolation check",
        ),
        asset_criticality=90,
    )
    # Escalate Stage 1
    await store.escalate_overdue_requests(now_ts=time.time() + 15 * 60)
    # Approve Stage 1 via escalation group (ot-security)
    after_s1 = await store.decide_request_async(
        req.id,
        JITDecisionIn(approver="sec-lead", decision="approve"),
        approver_groups=["ot-security"],
    )
    assert after_s1.current_stage_index == 1
    # Stage 2 requires facility-manager (NOT escalated yet!) -> ot-security alone must be rejected
    with pytest.raises(PermissionError):
        await store.decide_request_async(
            req.id,
            JITDecisionIn(approver="sec-lead-2", decision="approve"),
            approver_groups=["ot-security"],
        )
    # Deny then attempt post-hoc approve -> rejected with ValueError
    denied = await store.decide_request_async(
        req.id,
        JITDecisionIn(approver="elena", decision="deny"),
        approver_groups=["facility-manager"],
    )
    assert denied.status == "denied"
    with pytest.raises(ValueError):
        await store.decide_request_async(
            req.id,
            JITDecisionIn(approver="elena", decision="approve"),
            approver_groups=["facility-manager"],
        )


def test_polish_cycle_rejection_on_put_and_min_heap_topo_order() -> None:
    """Verify PUT /api/v1/workflows rejects cycles (422) and min-heap tie-breaks by (x, y)."""
    from fastapi.testclient import TestClient
    from onepam.core.config import AirlockSettings
    from onepam.core.factory import create_app

    # 1. Min-heap topological sort orders newly unlocked left-side node ahead of right-side root
    wf_parallel = WorkflowDefinition(
        id="wf-heap-order",
        name="Heap Order Test",
        zone="*",
        nodes=[
            {
                "id": "n-root-left",
                "type": "itilNode",
                "position": {"x": 100, "y": 0},
                "data": {"category": "approval", "blockType": "approval_stage", "label": "Left Root", "config": {"quorum": 1}},
            },
            {
                "id": "n-child-mid",
                "type": "itilNode",
                "position": {"x": 200, "y": 0},
                "data": {"category": "approval", "blockType": "approval_stage", "label": "Mid Child", "config": {"quorum": 1}},
            },
            {
                "id": "n-root-right",
                "type": "itilNode",
                "position": {"x": 500, "y": 0},
                "data": {"category": "approval", "blockType": "approval_stage", "label": "Right Root", "config": {"quorum": 1}},
            },
        ],
        edges=[{"id": "e1", "source": "n-root-left", "target": "n-child-mid"}],
    )
    compiled = compile_workflow_graph(wf_parallel)
    assert [s.node_id for s in compiled.approval_stages] == [
        "n-root-left",
        "n-child-mid",
        "n-root-right",
    ]

    # 2. Save-time cycle rejection on PUT /api/v1/workflows returns HTTP 422
    app = create_app(
        AirlockSettings(
            auth_enforced=False,
            production_mode=False,
            seed_demo_users=True,
            demo_user_password="OTLead!2026",
        )
    )
    cyclic_wf = WorkflowDefinition(
        id="wf-cyclic-put",
        name="Cyclic Put Test",
        zone="*",
        nodes=[
            {"id": "a", "type": "itilNode", "position": {"x": 0, "y": 0}, "data": {"category": "initiation", "blockType": "initiation_operator", "label": "A", "config": {}}},
            {"id": "b", "type": "itilNode", "position": {"x": 200, "y": 0}, "data": {"category": "approval", "blockType": "approval_stage", "label": "B", "config": {}}},
        ],
        edges=[
            {"id": "e1", "source": "a", "target": "b"},
            {"id": "e2", "source": "b", "target": "a"},
        ],
    )
    with TestClient(app, base_url="http://localhost") as client:
        res = client.put("/api/v1/workflows", json=cyclic_wf.model_dump(mode="json"))
        assert res.status_code == 422
        assert "cycle" in res.json()["detail"].lower()

        cap = client.get("/api/v1/capabilities")
        assert cap.status_code == 200
        cap_body = cap.json()
        assert cap_body["license"] == "MPL-2.0"
        assert "itil_process_builder" in cap_body["capabilities"]
        assert "bundled_vendor_airlock" in cap_body["capabilities"]
        assert "gemini" in cap_body["capabilities"]["ai_and_concierge"]["supported_providers"]
        assert "deepseek" in cap_body["capabilities"]["ai_and_concierge"]["supported_providers"]
        assert "openrouter" in cap_body["capabilities"]["ai_and_concierge"]["supported_providers"]


async def test_email_delivered_outbox_and_closeout_koko_kill_queue() -> None:
    """Verify real sent emails mark Outbox 'delivered' and close-out enqueues koko_kill_queue."""
    from unittest.mock import AsyncMock
    from onepam.core.config import AirlockSettings
    from onepam.core.factory import create_app
    from onepam.notifications.service import DeliveryResult
    from onepam.workflows.models import JITDecisionIn, JITRequestIn
    from onepam.workflows.service import (
        closeout_jit_request,
        decide_jit_request_with_effects,
        provision_approved_request,
        submit_jit_request_with_enforcement,
    )

    app = create_app(
        AirlockSettings(
            auth_enforced=False,
            production_mode=False,
            seed_demo_users=True,
            demo_user_password="OTLead!2026",
        )
    )
    state = app.state.airlock
    wf = _build_full_itil_workflow()
    # Set fail_closed_on_gate_error=False on the precheck node in this isolated unit test (no live Docker lab)
    for node in wf.nodes:
        if node.get("data", {}).get("category") == "provisioning":
            node["data"]["config"]["fail_closed_on_gate_error"] = False
    await state.workflow_store.upsert_workflow(wf)

    # Simulate a configured SMTP/Resend provider returning DeliveryResult(status="sent")
    sent_result = DeliveryResult(
        provider="smtp",
        recipient="vendor@partner.eu",
        subject="Eigenia Airlock: Supervised Access Invitation",
        status="sent",
        detail="Sent via smtp.example.com:587",
    )
    assert sent_result.delivered is True
    state.notification_service.notify_vendor_pass_issued = AsyncMock(return_value=sent_result)  # type: ignore[method-assign]

    req = await submit_jit_request_with_enforcement(
        state,
        JITRequestIn(
            requester="marcus",
            asset_id="ast:scada-hmi",
            zone="ot-energy-ems",
            workflow_id=wf.id,
            ticket_ref="WO-9001",
            reason="Test real email delivery receipt & closeout kill queue",
            vendor_email="vendor@partner.eu",
        ),
        public_base_url="http://localhost:4600",
    )
    req = await decide_jit_request_with_effects(
        state,
        req.id,
        JITDecisionIn(approver="priya", decision="approve"),
        caller_approval_groups=["ot-lead"],
    )
    if req.status == "pending":
        req = await decide_jit_request_with_effects(
            state,
            req.id,
            JITDecisionIn(approver="elena", decision="approve"),
            caller_approval_groups=["facility-manager"],
        )
    req = await provision_approved_request(
        state,
        req,
        host_username="elena",
        public_base_url="http://localhost:4600",
    )

    assert req.provisioning_status == "passed"
    email_receipts = [r for r in req.delivery_receipts if r.get("channel") == "email"]
    assert len(email_receipts) == 1
    assert email_receipts[0]["status"] == "delivered"
    assert "sent" in email_receipts[0]["summary"].lower()

    # Close-out must enqueue vendor-{share_id} on koko_kill_queue for SSH bridge disconnects
    assert req.issued_share_id
    guard_sid = f"vendor-{req.issued_share_id}"
    closed = await closeout_jit_request(state, req.id, actor="elena", summary="Done")
    assert closed.status == "revoked"
    assert guard_sid in state.koko_kill_queue


async def test_runtime_settings_seeds_email_and_ai_defaults_in_pg_without_overwrite() -> None:
    """Verify Email & AI defaults seed into PG18 pam_settings on first boot and DB always wins."""
    import json
    from typing import Any
    from onepam.core.config import AirlockSettings, generate_master_key
    from onepam.core.crypto import EnvelopeCrypto
    from onepam.core.runtime_settings import RuntimeSettingsStore

    rows: dict[str, dict[str, Any]] = {}

    class _Conn:
        async def execute(self, sql: str, *args: Any) -> str:
            if "INSERT INTO pam_settings" in sql:
                key, category, val_json, secret_enc, updated_by = args
                if key not in rows or "ON CONFLICT (key) DO UPDATE" in sql:
                    rows[key] = {
                        "key": key,
                        "category": category,
                        "value_json": val_json,
                        "secret_encrypted": secret_enc,
                        "updated_by": updated_by,
                    }
            return "OK"

        async def fetch(self, sql: str, *_args: Any) -> list[dict[str, Any]]:
            if "FROM pam_settings" in sql:
                return list(rows.values())
            return []

        async def fetchrow(self, *_args: Any) -> dict[str, Any] | None:
            return {"value_json": json.dumps({"complete": True})}

    class _Acquire:
        async def __aenter__(self) -> _Conn:
            return _Conn()

        async def __aexit__(self, *_args: Any) -> None:
            return None

    class _Pool:
        def acquire(self) -> _Acquire:
            return _Acquire()

    master_key = generate_master_key()
    crypto = EnvelopeCrypto(master_key)
    rs = RuntimeSettingsStore(crypto=crypto)
    rs.attach_pool(_Pool())  # type: ignore[arg-type]

    cfg1 = AirlockSettings(master_key=master_key, email_provider="disabled", llm_provider="ollama")
    await rs.ensure_schema_and_load(cfg1)
    assert "email_provider" in rows
    assert "smtp_host" in rows
    assert "llm_provider" in rows
    assert "llm_api_key" in rows

    # Admin saves SMTP + Gemini API key into DB
    await rs.update_settings(
        {
            "email_provider": "smtp",
            "smtp_host": "smtp.plant.local",
            "llm_provider": "gemini",
            "llm_api_key": "AIza-test-db-secret-key",
        },
        settings=cfg1,
        updated_by="admin",
    )
    assert rows["llm_api_key"]["secret_encrypted"] != ""
    assert "AIza-test-db-secret-key" not in rows["llm_api_key"]["secret_encrypted"]

    # Next boot with fresh Docker defaults must hydrate DB values, NOT overwrite with Docker env
    cfg2 = AirlockSettings(master_key=master_key, email_provider="disabled", llm_provider="ollama")
    await rs.ensure_schema_and_load(cfg2)
    assert cfg2.email_provider == "smtp"
    assert cfg2.smtp_host == "smtp.plant.local"
    assert cfg2.llm_provider == "gemini"
    assert cfg2.llm_api_key == "AIza-test-db-secret-key"


async def test_self_hosted_ntfy_push_driver_and_soft_freeze_alert() -> None:
    """Verify self-hosted ntfy push sends Title/Priority/Tags/Actions and records delivery."""
    from unittest.mock import AsyncMock, MagicMock, patch
    from onepam.notifications.service import NotificationService

    svc = NotificationService(
        ntfy_enabled=True,
        ntfy_url="http://ntfy:80",
        ntfy_topic="airlock-ops",
        ntfy_token="tk_local_secret",
        ntfy_priority="high",
    )

    captured: dict[str, object] = {}

    class _MockResp:
        def raise_for_status(self) -> None:
            return None

    async def _fake_post(url: str, *, content: bytes, headers: dict[str, str]):
        captured["url"] = url
        captured["body"] = content.decode("utf-8")
        captured["headers"] = headers
        return _MockResp()

    mock_client = MagicMock()
    mock_client.__aenter__ = AsyncMock(return_value=mock_client)
    mock_client.__aexit__ = AsyncMock(return_value=None)
    mock_client.post = AsyncMock(side_effect=_fake_post)

    with patch("onepam.notifications.service.httpx.AsyncClient", return_value=mock_client):
        res = await svc.notify_soft_freeze_alert(
            session_id="vendor-shr_123",
            asset_name="Substation North 13.8 kV HMI",
            operator="vendor@siemens.example",
            reason="Blocked unsafe Modbus FC06 write",
            review_url="http://localhost:4600/approvals",
        )

    assert res is not None
    assert res.status == "sent"
    assert res.delivered is True
    assert res.channel == "ntfy"
    assert captured["url"] == "http://ntfy:80/airlock-ops"
    hdrs = captured["headers"]
    assert isinstance(hdrs, dict)
    assert hdrs["Priority"] == "urgent"
    assert hdrs["Authorization"] == "Bearer tk_local_secret"
    assert "rotating_light" in hdrs["Tags"]
    assert "Open Live Glass" in hdrs["Actions"]
