"""Authoritative live node-state projection for ITIL Watch Live canvas observability."""

from __future__ import annotations

import time
from typing import Any, Literal

from pydantic import BaseModel, Field

from onepam.auth.rbac import Principal
from onepam.core.state import AirlockState
from onepam.workflows.compiler import CompiledWorkflowSpec, compile_workflow_graph
from onepam.workflows.models import JITRequestOut, WorkflowDefinition

NodeRunStatus = Literal[
    "pending",
    "waiting",
    "active",
    "completed",
    "escalated",
    "blocked",
    "denied",
    "skipped",
]


class NodeRunState(BaseModel):
    """Live runtime overlay state for one visual ITIL workflow card."""

    node_id: str
    category: str
    status: NodeRunStatus = "pending"
    badge: str = ""
    detail: str = ""
    timestamp: str | None = None
    metrics: dict[str, Any] = Field(default_factory=dict)
    available_actions: list[str] = Field(default_factory=list)


class WorkflowRunStateOut(BaseModel):
    """Complete live execution projection for the Watch Live canvas."""

    workflow_id: str
    request: JITRequestOut
    compiled_spec: CompiledWorkflowSpec
    node_states: dict[str, NodeRunState] = Field(default_factory=dict)
    active_sessions: list[dict[str, Any]] = Field(default_factory=list)
    delivery_receipts: list[dict[str, Any]] = Field(default_factory=list)


def build_workflow_run_state(
    state: AirlockState,
    workflow: WorkflowDefinition,
    req: JITRequestOut,
    *,
    principal: Principal,
    redacted_request: JITRequestOut,
) -> WorkflowRunStateOut:
    """Project live workflow execution state onto every node in the workflow graph."""
    compiled = compile_workflow_graph(workflow)
    node_states: dict[str, NodeRunState] = {}

    # Inspect live vendor/operator session guards linked to this request
    active_sessions: list[dict[str, Any]] = []
    guard_sid = f"vendor-{req.issued_share_id}" if req.issued_share_id else ""
    linked_guard = state.active_session_guards.get(guard_sid) if guard_sid else None
    if linked_guard is not None and linked_guard.phase != "EMERGENCY_STOP":
        active_sessions.append(
            {
                "session_id": linked_guard.session_id,
                "asset_id": linked_guard.asset_id,
                "asset_name": linked_guard.asset_name,
                "operator": linked_guard.operator,
                "phase": linked_guard.phase,
                "remaining_seconds": linked_guard.remaining_seconds(),
                "read_only": linked_guard.read_only,
                "sentinel_mode": linked_guard.sentinel_mode,
                "latest_activity": linked_guard.activity_ticker[-3:]
                if linked_guard.activity_ticker
                else [],
            }
        )

    share = state.single_use.get_guest_share(req.issued_share_id) if req.issued_share_id else None
    share_opened = bool(share and share.consumed)
    is_closed = bool(req.closeout_report) or req.status in {"revoked", "expired"}

    # Build lookup for approval stage by node_id
    stage_by_node: dict[str, dict[str, Any]] = {}
    for st in req.stage_approvals:
        nid = str(st.get("node_id") or "")
        if nid:
            stage_by_node[nid] = st

    skipped_node_ids = {
        str(ev.get("node_id") or "")
        for ev in req.step_events
        if ev.get("status") == "skipped" and ev.get("node_id")
    }

    for node in workflow.nodes:
        nid = str(node.get("id") or "")
        if not nid:
            continue
        data = node.get("data") if isinstance(node.get("data"), dict) else {}
        raw_cat = str(data.get("category") or data.get("kind") or "").lower()
        if not raw_cat:
            legacy_stage = str(data.get("stage") or "").lower()
            raw_cat = {
                "trigger": "initiation",
                "approval": "approval",
                "mfa": "delivery",
                "enforce": "closeout",
            }.get(legacy_stage, "legacy")
        cat = raw_cat
        btype = str(data.get("blockType") or "").lower()

        if cat in {"initiation", "identity", "entry"}:
            node_states[nid] = NodeRunState(
                node_id=nid,
                category="initiation",
                status="completed",
                badge="Initiated",
                detail=(
                    f"Submitted by {req.requester}"
                    + (f" · Ticket {req.ticket_ref}" if req.ticket_ref else "")
                ),
                timestamp=req.created_at,
            )

        elif cat in {"approval", "approvals"}:
            if btype == "condition_criticality":
                node_states[nid] = NodeRunState(
                    node_id=nid,
                    category="approval",
                    status="completed",
                    badge="Evaluated",
                    detail="Asset criticality threshold evaluated at intake",
                    timestamp=req.created_at,
                )
            elif nid in stage_by_node:
                st = stage_by_node[nid]
                st_idx = int(st.get("stage_index", 0))
                quorum = max(1, int(st.get("quorum", 1)))
                st_approvers = list(st.get("approvers") or [])
                groups = list(st.get("approval_groups") or [])
                if st.get("completed_at"):
                    node_states[nid] = NodeRunState(
                        node_id=nid,
                        category="approval",
                        status="completed",
                        badge=f"Approved {len(st_approvers)}/{quorum}",
                        detail=f"Signed by {', '.join(st_approvers)}",
                        timestamp=str(st.get("completed_at")),
                    )
                elif req.status == "denied":
                    was_active = st_idx == req.current_stage_index
                    node_states[nid] = NodeRunState(
                        node_id=nid,
                        category="approval",
                        status="denied" if was_active else "skipped",
                        badge="Denied" if was_active else "Cancelled",
                        detail="Access request denied at this gate" if was_active else "Halted after denial",
                    )
                elif req.status == "pending" and st_idx == req.current_stage_index:
                    is_esc = bool(st.get("escalated"))
                    node_states[nid] = NodeRunState(
                        node_id=nid,
                        category="approval",
                        status="escalated" if is_esc else "waiting",
                        badge="Escalated" if is_esc else f"Waiting {len(st_approvers)}/{quorum}",
                        detail=(
                            f"Escalated to {st.get('escalation_group') or 'SystemAdmin'}"
                            if is_esc
                            else (
                                f"Awaiting {', '.join(groups)}"
                                if groups
                                else "Awaiting Approver sign-off"
                            )
                        ),
                        timestamp=str(st.get("escalated_at") or st.get("started_at") or req.created_at),
                        available_actions=["approve", "deny"],
                    )
                else:
                    node_states[nid] = NodeRunState(
                        node_id=nid,
                        category="approval",
                        status="pending",
                        badge="Queued",
                        detail=f"Pending Stage {st_idx + 1}",
                    )
            elif nid in skipped_node_ids:
                node_states[nid] = NodeRunState(
                    node_id=nid,
                    category="approval",
                    status="skipped",
                    badge="Skipped",
                    detail="Condition threshold not exceeded; stage bypassed",
                )
            else:
                node_states[nid] = NodeRunState(
                    node_id=nid,
                    category="approval",
                    status="completed" if req.status == "approved" else ("denied" if req.status == "denied" else "waiting"),
                    badge=req.status.title(),
                    detail=f"Approvals: {len(req.approvers)}/{req.approvals_required}",
                    available_actions=["approve", "deny"] if req.status == "pending" else [],
                )

        elif cat in {"window", "session"}:
            if req.status == "denied":
                st_status: NodeRunStatus = "skipped"
                badge = "Skipped"
                detail = "Request denied"
            elif is_closed:
                st_status = "completed"
                badge = "Closed"
                detail = f"Lease ended ({req.ttl_minutes or compiled.window.default_ttl_minutes}m max)"
            elif req.status == "approved" and req.provisioning_status != "blocked":
                rem = (
                    linked_guard.remaining_seconds()
                    if linked_guard is not None
                    else (max(0, req.expires_at - int(time.time())) if req.expires_at else 0)
                )
                st_status = "active"
                badge = f"{rem // 60}m {rem % 60:02d}s left" if rem > 0 else "Active"
                detail = (
                    f"TTL {req.ttl_minutes or compiled.window.default_ttl_minutes}m · "
                    f"Soft-Freeze {'ON' if compiled.window.soft_freeze_on_anomaly else 'OFF'}"
                )
            else:
                st_status = "pending"
                badge = f"{req.ttl_minutes or compiled.window.default_ttl_minutes}m"
                detail = "Starts when approved & provisioned"
            node_states[nid] = NodeRunState(
                node_id=nid,
                category="window",
                status=st_status,
                badge=badge,
                detail=detail,
            )

        elif cat == "delivery":
            if req.status == "denied":
                node_states[nid] = NodeRunState(
                    node_id=nid, category="delivery", status="skipped", badge="Skipped", detail="Denied"
                )
            elif redacted_request.delivery_receipts or redacted_request.issued_share_id:
                node_states[nid] = NodeRunState(
                    node_id=nid,
                    category="delivery",
                    status="completed",
                    badge=f"{len(redacted_request.delivery_receipts) or 1} Sent",
                    detail=(
                        f"Portal /share/{redacted_request.issued_share_id}"
                        if redacted_request.issued_share_id
                        else "Delivery captured in Outbox"
                    ),
                    metrics={
                        "share_id": redacted_request.issued_share_id,
                        "receipt_count": len(redacted_request.delivery_receipts),
                    },
                    available_actions=["open_portal", "copy_invite"] if redacted_request.issued_share_id else [],
                )
            elif req.provisioning_status == "blocked":
                node_states[nid] = NodeRunState(
                    node_id=nid,
                    category="delivery",
                    status="blocked",
                    badge="Held",
                    detail="Waiting for 6-Gate provisioning recovery",
                )
            else:
                node_states[nid] = NodeRunState(
                    node_id=nid,
                    category="delivery",
                    status="pending",
                    badge=", ".join(compiled.delivery.channels[:2]),
                    detail="Pending approval completion",
                )

        elif cat in {"target", "equipment"}:
            if req.status == "denied":
                t_status: NodeRunStatus = "skipped"
                badge = "Locked"
                detail = "Access never opened"
                actions: list[str] = []
            elif is_closed:
                t_status = "completed"
                badge = "Sealed"
                detail = f"{len(req.target_assets) or 1} target asset(s) closed cleanly"
                actions = []
            elif linked_guard is not None and linked_guard.phase != "EMERGENCY_STOP":
                t_status = "active"
                badge = "PAUSED" if linked_guard.phase == "STEP_UP_FREEZE" else "LIVE OPEN"
                detail = f"{len(req.target_assets) or 1} asset(s) live · {linked_guard.operator}"
                actions = ["pause", "close_now"]
            elif req.status == "approved" and req.provisioning_status == "passed":
                t_status = "waiting" if not share_opened else "active"
                badge = "Pass Ready" if not share_opened else "Active"
                detail = f"{len(req.target_assets) or 1} asset(s) ready for vendor unlock"
                actions = ["open_portal", "closeout"]
            elif req.provisioning_status == "blocked":
                t_status = "blocked"
                badge = "Blocked"
                detail = "Held closed by failed 6-Gate check"
                actions = []
            else:
                t_status = "pending"
                badge = f"{len(req.target_assets) or 1} Device(s)"
                detail = "Locked until approved"
                actions = []
            node_states[nid] = NodeRunState(
                node_id=nid,
                category="target",
                status=t_status,
                badge=badge,
                detail=detail,
                available_actions=actions,
            )

        elif cat in {"provisioning", "guardrail"}:
            if req.status == "denied":
                p_status: NodeRunStatus = "skipped"
                badge = "Skipped"
                detail = "Denied before provisioning"
                p_actions: list[str] = []
            elif req.provisioning_status == "blocked":
                p_status = "blocked"
                badge = "Blocked"
                rep = req.provisioning_report or {}
                detail = str(
                    rep.get("summary")
                    or f"6-Gate check failed ({rep.get('passed_count', 0)}/{rep.get('total_count', 6)})"
                )
                p_actions = ["retry_provisioning"]
            elif req.provisioning_status == "passed" or (req.status == "approved" and req.issued_share_id):
                p_status = "completed"
                rep = req.provisioning_report or {}
                badge = (
                    f"{rep.get('passed_count', 6)}/{rep.get('total_count', 6)} Gates"
                    if rep
                    else f"Sentinel: {compiled.provisioning.sentinel_mode}"
                )
                detail = str(rep.get("certificate_id") or "Provisioning verified")
                p_actions = []
            else:
                p_status = "pending"
                badge = "6-Gate" if compiled.provisioning.run_6gate_precheck else compiled.provisioning.sentinel_mode
                detail = "Runs automatically after final approval"
                p_actions = []
            node_states[nid] = NodeRunState(
                node_id=nid,
                category="provisioning",
                status=p_status,
                badge=badge,
                detail=detail,
                available_actions=p_actions,
            )

        elif cat == "notification":
            is_deny_node = nid in compiled.on_deny_notification_nodes
            if is_deny_node:
                fired = req.status == "denied"
                node_states[nid] = NodeRunState(
                    node_id=nid,
                    category="notification",
                    status="completed" if fired else "pending",
                    badge="Alert Sent" if fired else "On Deny",
                    detail="Denial alert dispatched" if fired else "Triggers only if denied",
                )
            else:
                fired = req.status in {"pending", "approved", "denied"} or is_closed
                node_states[nid] = NodeRunState(
                    node_id=nid,
                    category="notification",
                    status="completed" if fired else "pending",
                    badge="Notified" if fired else "Armed",
                    detail="Lifecycle notifications logged",
                )

        elif cat in {"closeout", "exit"}:
            if req.closeout_report:
                co = req.closeout_report
                node_states[nid] = NodeRunState(
                    node_id=nid,
                    category="closeout",
                    status="completed",
                    badge="Sealed",
                    detail=(
                        f"Ticket {'Closed' if co.get('ticket_closed') else 'Logged'} · "
                        f"Audit {str(co.get('audit_event_hash') or '')[:10]}"
                    ),
                    timestamp=str(co.get("closed_at") or ""),
                    metrics=co,
                )
            elif req.status == "approved" and req.provisioning_status == "passed":
                node_states[nid] = NodeRunState(
                    node_id=nid,
                    category="closeout",
                    status="waiting",
                    badge="Ready",
                    detail="Rotate creds, close ticket & seal audit on completion",
                    available_actions=["closeout"],
                )
            else:
                node_states[nid] = NodeRunState(
                    node_id=nid,
                    category="closeout",
                    status="skipped" if req.status == "denied" else "pending",
                    badge="Skipped" if req.status == "denied" else "Armed",
                    detail="Executes on session close or expiry",
                )

    return WorkflowRunStateOut(
        workflow_id=workflow.id,
        request=redacted_request,
        compiled_spec=compiled,
        node_states=node_states,
        active_sessions=active_sessions,
        delivery_receipts=list(redacted_request.delivery_receipts),
    )
