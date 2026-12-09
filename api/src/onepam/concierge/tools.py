"""Role-scoped read-only and confirmation-gated mutation tools for Airlock Concierge."""

from __future__ import annotations

import inspect
import uuid
from typing import Any

from onepam.auth.rbac import Principal, has_permission
from onepam.concierge.models import ConciergeActionOut, SpecialistId
from onepam.core.state import AirlockState
from onepam.policies.models import CommandFilterACL
from onepam.workflows.models import JITDecisionIn, JITRequestIn, WorkflowDefinition
from onepam.workflows.service import (
    decide_jit_request_with_effects,
    resolve_public_base_url,
    submit_jit_request_with_enforcement,
)

TOOL_PERMISSIONS: dict[str, str] = {
    "create_ticket": "tickets:write",
    "submit_access_request": "jit:request",
    "decide_access_request": "jit:decide",
    "issue_vendor_pass": "single_use:issue",
    "save_workflow_draft": "workflows:write",
    "create_command_guardrail": "assets:write",
    "extend_session_window": "jit:decide",
}


async def collect_readonly_context(
    state: AirlockState,
    principal: Principal,
    specialist: SpecialistId,
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Gather permission-filtered live context from Airlock stores for the active specialist.

    Args:
        state: Shared Airlock application state.
        principal: Authenticated caller principal.
        specialist: Active specialist persona ID.

    Returns:
        tuple[dict[str, Any], list[dict[str, Any]]]: Live context dictionary and summary tool calls.
    """
    context: dict[str, Any] = {
        "caller": {"username": principal.username, "role": principal.role},
        "specialist": specialist,
    }
    tool_calls: list[dict[str, Any]] = []

    if has_permission(principal.role, "assets:read", zones=principal.zones):
        assets = [
            {"id": a.id, "name": a.name, "zone": a.zone, "protocols": a.protocols}
            for a in state.asset_store.list_assets()[:12]
        ]
        context["assets"] = assets
        tool_calls.append({"tool": "list_assets", "count": len(assets), "status": "ok"})

    if (
        has_permission(principal.role, "tickets:read", zones=principal.zones)
        or has_permission(principal.role, "workflows:read", zones=principal.zones)
    ) and state.ticket_provider is not None:
        list_fn = getattr(state.ticket_provider, "list_tickets", None)
        tickets: list[dict[str, Any]] = []
        if callable(list_fn):
            raw_tickets = list_fn(status="open")
            if inspect.isawaitable(raw_tickets):
                raw_tickets = await raw_tickets
            tickets = [
                {
                    "ticket_ref": t.ticket_ref,
                    "title": t.title,
                    "asset_id": t.asset_id,
                    "zone": t.zone,
                    "status": t.status,
                }
                for t in raw_tickets[:10]
            ]
        context["open_tickets"] = tickets
        tool_calls.append({"tool": "list_tickets", "count": len(tickets), "status": "ok"})

    if has_permission(principal.role, "workflows:read", zones=principal.zones):
        workflows = [
            {
                "id": w.id,
                "name": w.name,
                "zone": w.zone,
                "ttl_minutes": w.ttl_minutes,
                "require_dual_approval": w.require_dual_approval,
                "require_ticket": w.require_ticket,
            }
            for w in state.workflow_store.list_workflows()[:10]
        ]
        pending_requests = [
            {
                "id": r.id,
                "requester": r.requester,
                "asset_id": r.asset_id,
                "zone": r.zone,
                "ticket_ref": r.ticket_ref,
                "status": r.status,
            }
            for r in state.workflow_store.list_requests()
            if r.status == "pending"
        ][:10]
        context["workflows"] = workflows
        context["pending_requests"] = pending_requests
        tool_calls.append(
            {
                "tool": "list_workflows_and_requests",
                "count": len(workflows) + len(pending_requests),
                "status": "ok",
            }
        )

    if has_permission(principal.role, "sessions:read", zones=principal.zones):
        active_sessions = [
            {
                "session_id": sid,
                "asset_id": meta.get("asset_id", ""),
                "operator": meta.get("operator", ""),
                "zone": meta.get("zone", ""),
            }
            for sid, meta in list(state.koko_active_sessions.items())[:10]
        ]
        context["active_sessions"] = active_sessions
        tool_calls.append(
            {"tool": "list_active_sessions", "count": len(active_sessions), "status": "ok"}
        )

    if has_permission(principal.role, "audits:read", zones=principal.zones):
        chain = state.audit_service.verify_chain()
        context["audit_summary"] = {
            "total_events": chain.get("total_events", 0),
            "valid": chain.get("valid", True),
        }
        tool_calls.append(
            {
                "tool": "search_audits",
                "count": int(chain.get("total_events", 0)),
                "status": "ok",
            }
        )

    return context, tool_calls


def check_tool_permission(
    principal: Principal, tool_name: str, target_zone: str | None = None
) -> str:
    """Validate that the principal holds the exact permission required by a tool."""
    required = TOOL_PERMISSIONS.get(tool_name)
    if required is None:
        raise ValueError(f"Unsupported concierge tool '{tool_name}'")
    if not has_permission(
        principal.role,
        required,
        zones=principal.zones,
        target_zone=target_zone,
    ):
        raise PermissionError(
            f"Role '{principal.role}' lacks permission '{required}' to execute '{tool_name}'"
        )
    return required


async def execute_confirmed_action(
    state: AirlockState,
    principal: Principal,
    action: ConciergeActionOut,
    *,
    public_base_url: str = "",
) -> dict[str, Any]:
    """Execute a previously confirmed Concierge action under caller RBAC.

    Args:
        state: Shared Airlock state and stores.
        principal: Authenticated user confirming execution.
        action: Persisted action card metadata and arguments.

    Returns:
        dict[str, Any]: JSON-serializable execution result payload.

    Raises:
        PermissionError: When caller lacks the tool's required RBAC permission.
        ValueError: When referenced assets/requests/services are missing or invalid.
    """
    args = dict(action.args or {})
    tool = action.tool_name
    target_zone = str(args.get("zone") or "") or None
    check_tool_permission(principal, tool, target_zone)

    result: dict[str, Any] = {}

    if tool == "create_ticket":
        if state.ticket_provider is None:
            raise ValueError("Ticketing provider is not initialized")
        title = str(args.get("title") or action.title).strip()
        asset_id = str(args.get("asset_id") or "").strip()
        asset = state.asset_store.get_asset(asset_id) if asset_id else None
        zone = str(args.get("zone") or (asset.zone if asset else "ot-scada"))
        reason = str(args.get("reason") or title).strip()
        record = await state.ticket_provider.create_ticket(
            title=title,
            requester=principal.username,
            asset_id=asset_id,
            zone=zone,
            reason=reason,
        )
        result = {
            "ticket_ref": record.ticket_ref,
            "provider": record.provider,
            "status": record.status,
            "title": record.title,
        }
        assignee_email = str(args.get("assignee_email") or "").strip()
        if assignee_email and state.notification_service is not None:
            delivery = await state.notification_service.send_email(
                to_email=assignee_email,
                subject=f"Eigenia Airlock Work Order Created: {record.ticket_ref}",
                body_text=(
                    f"Work Order {record.ticket_ref}: {record.title}\n"
                    f"Reason: {reason}\nOpened by: {principal.username}"
                ),
            )
            result["email_status"] = delivery.status

    elif tool == "submit_access_request":
        asset_id = str(args.get("asset_id") or "ast-plc-west").strip()
        asset = state.asset_store.get_asset(asset_id)
        zone = str(args.get("zone") or (asset.zone if asset else "ot-scada"))
        workflow_id = str(args.get("workflow_id") or "wf-ot-4eyes").strip()
        ticket_ref = str(args.get("ticket_ref") or "").strip()
        reason = str(args.get("reason") or action.summary or action.title).strip()
        req = await submit_jit_request_with_enforcement(
            state,
            JITRequestIn(
                requester=principal.username,
                asset_id=asset_id,
                zone=zone,
                workflow_id=workflow_id,
                ticket_ref=ticket_ref,
                reason=reason if len(reason) >= 4 else f"Concierge request: {reason}",
            ),
            public_base_url=public_base_url or resolve_public_base_url(state),
        )
        result = {
            "request_id": req.id,
            "status": req.status,
            "asset_id": req.asset_id,
            "zone": req.zone,
            "workflow_id": req.workflow_id,
            "ticket_ref": req.ticket_ref,
        }

    elif tool == "decide_access_request":
        req_id = str(args.get("request_id") or "").strip()
        decision = str(args.get("decision") or "approve").strip().lower()
        comment = str(args.get("comment") or "Decided via Airlock Concierge Crew")
        if decision not in {"approve", "deny", "revoke"}:
            raise ValueError(f"Invalid decision '{decision}'")
        updated = await decide_jit_request_with_effects(
            state,
            req_id,
            JITDecisionIn(
                approver=principal.username,
                decision=decision,  # type: ignore[arg-type]
                comment=comment,
            ),
            authenticated_non_admin=(
                principal.authenticated and not has_permission(principal.role, "*")
            ),
            caller_username=principal.username,
            public_base_url=public_base_url or resolve_public_base_url(state),
        )
        result = {
            "request_id": updated.id,
            "status": updated.status,
            "approvers": updated.approvers,
        }

    elif tool == "issue_vendor_pass":
        asset_id = str(args.get("asset_id") or "ast-plc-west").strip()
        asset = state.asset_store.get_asset(asset_id)
        zone = str(args.get("zone") or (asset.zone if asset else "ot-scada"))
        ttl_minutes = max(5, min(480, int(args.get("ttl_minutes") or 30)))
        vendor_email = str(args.get("vendor_email") or "vendor@external.example").strip()
        session_id = str(args.get("session_id") or f"vs-{uuid.uuid4().hex[:8]}")
        if session_id not in state.koko_active_sessions:
            state.koko_active_sessions[session_id] = {
                "asset_id": asset_id,
                "operator": principal.username,
                "zone": zone,
                "protocol": asset.protocols[0] if (asset and asset.protocols) else "ssh",
            }
        share = await state.single_use.issue_guest_share_async(
            session_id=session_id,
            host_username=principal.username,
            vendor_email=vendor_email,
            ttl_seconds=ttl_minutes * 60,
        )
        base = (public_base_url or resolve_public_base_url(state)).rstrip("/")
        abs_share_url = f"{base}/share/{share.share_id}" if base else f"/share/{share.share_id}"
        email_status = "not_configured"
        if state.notification_service is not None:
            delivery = await state.notification_service.notify_vendor_pass_issued(
                vendor_email=vendor_email,
                host_username=principal.username,
                target_system=asset.name if asset else asset_id,
                share_url=abs_share_url,
                verification_code=share.verification_code,
                ttl_seconds=ttl_minutes * 60,
                include_pin=False,
            )
            email_status = delivery.status
        result = {
            "share_id": share.share_id,
            "share_url": abs_share_url,
            "verification_code": share.verification_code,
            "vendor_email": share.vendor_email,
            "ttl_minutes": ttl_minutes,
            "email_status": email_status,
        }

    elif tool == "save_workflow_draft":
        wf_id = str(args.get("id") or f"wf-ai-{uuid.uuid4().hex[:6]}")
        wf = WorkflowDefinition(
            id=wf_id,
            name=str(args.get("name") or action.title),
            zone=str(args.get("zone") or "ot-scada"),
            ttl_minutes=max(5, min(1440, int(args.get("ttl_minutes") or 60))),
            require_dual_approval=bool(args.get("require_dual_approval", True)),
            require_ticket=bool(args.get("require_ticket", True)),
            require_mfa_step_up=bool(args.get("require_mfa_step_up", True)),
            break_glass_auto_rotate=bool(args.get("break_glass_auto_rotate", True)),
            chatops_channel=str(args.get("chatops_channel") or "#ot-approvals"),
            nodes=[],
            edges=[],
        )
        saved = await state.workflow_store.upsert_workflow(wf)
        result = {
            "workflow_id": saved.id,
            "name": saved.name,
            "zone": saved.zone,
            "ttl_minutes": saved.ttl_minutes,
        }

    elif tool == "create_command_guardrail":
        acl_id = str(args.get("id") or f"cmd-ai-{uuid.uuid4().hex[:6]}")
        decision_raw = str(args.get("decision") or "deny").strip().lower()
        if decision_raw not in {"deny", "require_approval", "allow"}:
            decision_raw = "deny"
        acl = CommandFilterACL(
            id=acl_id,
            name=str(args.get("name") or action.title),
            zone=str(args.get("zone") or "ot-scada"),
            pattern=str(args.get("pattern") or r"\b(reboot|shutdown)\b"),
            decision=decision_raw,  # type: ignore[arg-type]
            priority=int(args.get("priority") or 100),
            enabled=True,
        )
        saved_acl = await state.policy_store.upsert_command_acl(acl)
        result = {
            "acl_id": saved_acl.id,
            "name": saved_acl.name,
            "pattern": saved_acl.pattern,
            "decision": saved_acl.decision,
        }

    elif tool == "extend_session_window":
        session_id = str(args.get("session_id") or "").strip()
        extra_seconds = max(60, min(1800, int(args.get("seconds") or 300)))
        guard = state.active_session_guards.get(session_id)
        if guard is None:
            raise ValueError(f"Active session guard '{session_id}' not found")
        guard.pause(extra_seconds)
        result = {"session_id": session_id, "extended_seconds": extra_seconds}

    await state.audit_service.record_event(
        event_category="concierge",
        actor=principal.username,
        zone=str(args.get("zone") or "global"),
        action=f"CONCIERGE_ACTION_{tool.upper()}",
        target=action.action_id,
        payload={
            "specialist": action.specialist,
            "thread_id": action.thread_id,
            "result": result,
        },
    )
    return result
