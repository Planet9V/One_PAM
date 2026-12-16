"""Visual approval workflow builder, JIT requests, and ChatOps webhook endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request

from pydantic import BaseModel, Field

from onepam.auth.rbac import PrincipalDep, has_permission, require_permission
from onepam.core.state import StateDep
from onepam.workflows.chatops import ChatOpsDispatcher
from onepam.workflows.compiler import WorkflowValidationResult, validate_workflow_graph
from onepam.workflows.models import JITDecisionIn, JITRequestIn, JITRequestOut, WorkflowDefinition
from onepam.workflows.run_state import WorkflowRunStateOut, build_workflow_run_state

__all__ = ["ChatOpsDispatcher", "router"]
from onepam.workflows.service import (
    closeout_jit_request,
    decide_jit_request_with_effects,
    provision_approved_request,
    redact_request_for_principal,
    resolve_public_base_url,
    submit_jit_request_with_enforcement,
)
from onepam.workflows.ticketing import (
    TicketCloseIn,
    TicketCreateIn,
    TicketRecord,
    TicketVerificationResult,
    verify_with_ot_break_glass,
)

router = APIRouter(prefix="/api/v1", tags=["workflows-jit"])


@router.get(
    "/workflows",
    response_model=list[WorkflowDefinition],
    dependencies=[Depends(require_permission("workflows:read"))],
)
async def list_workflows(state: StateDep) -> list[WorkflowDefinition]:
    """List visual approval workflows."""
    return state.workflow_store.list_workflows()


@router.put(
    "/workflows",
    response_model=WorkflowDefinition,
    dependencies=[Depends(require_permission("workflows:write"))],
)
async def upsert_workflow(
    payload: WorkflowDefinition,
    state: StateDep,
) -> WorkflowDefinition:
    """Create or save an edited visual React Flow approval workflow."""
    validation = validate_workflow_graph(payload)
    if not validation.valid:
        raise HTTPException(
            status_code=422,
            detail="; ".join(validation.errors) or "Invalid workflow graph",
        )
    return await state.workflow_store.upsert_workflow(payload)


@router.post(
    "/workflows/validate",
    response_model=WorkflowValidationResult,
    dependencies=[Depends(require_permission("workflows:read"))],
)
async def validate_workflow(payload: WorkflowDefinition) -> WorkflowValidationResult:
    """Validate an ITIL visual workflow graph and return its compiled execution spec."""
    return validate_workflow_graph(payload)


@router.get(
    "/jit/requests",
    response_model=list[JITRequestOut],
    dependencies=[Depends(require_permission("workflows:read"))],
)
async def list_jit_requests(state: StateDep, principal: PrincipalDep) -> list[JITRequestOut]:
    """List pending, approved, denied, revoked, and expired JIT requests (PIN-redacted by role)."""
    state.workflow_store.expire_stale_requests()
    return [
        redact_request_for_principal(r, principal)
        for r in state.workflow_store.list_requests()
    ]


@router.post(
    "/jit/requests",
    response_model=JITRequestOut,
    dependencies=[Depends(require_permission("jit:request"))],
)
async def create_jit_request(
    payload: JITRequestIn,
    request: Request,
    state: StateDep,
    principal: PrincipalDep,
) -> JITRequestOut:
    """Submit a time-boxed privileged elevation request and dispatch ChatOps card."""
    if (
        principal.authenticated
        and not has_permission(principal.role, "*")
        and payload.requester != principal.username
    ):
        raise HTTPException(
            status_code=403,
            detail=(
                f"Authenticated user '{principal.username}' cannot spoof requester "
                f"'{payload.requester}'"
            ),
        )
    try:
        return await submit_jit_request_with_enforcement(
            state,
            payload,
            public_base_url=resolve_public_base_url(state, request),
            principal=principal,
        )
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post(
    "/jit/requests/{request_id}/decide",
    response_model=JITRequestOut,
    dependencies=[Depends(require_permission("jit:decide"))],
)
async def decide_jit_request(
    request_id: str,
    payload: JITDecisionIn,
    request: Request,
    state: StateDep,
    principal: PrincipalDep,
) -> JITRequestOut:
    """Apply an approval (handling dual-control 4-eyes), denial, or instant revocation."""
    try:
        updated = await decide_jit_request_with_effects(
            state,
            request_id,
            payload,
            authenticated_non_admin=(
                principal.authenticated and not has_permission(principal.role, "*")
            ),
            caller_username=principal.username,
            public_base_url=resolve_public_base_url(state, request),
            caller_approval_groups=(
                ["*"] if has_permission(principal.role, "*") else list(principal.approval_groups)
            ),
            caller_mfa_verified=principal.mfa_verified,
        )
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    if updated.status == "approved" and updated.provisioning_status == "not_started":
        updated = await provision_approved_request(
            state,
            updated,
            host_username=principal.username,
            public_base_url=resolve_public_base_url(state, request),
        )

    return redact_request_for_principal(updated, principal)


class CloseoutRequestIn(BaseModel):
    """Optional closing summary for explicit ITIL workflow close-out."""

    summary: str = Field(default="Maintenance access closed cleanly", max_length=500)


@router.get(
    "/workflows/{workflow_id}/runs/{request_id}",
    response_model=WorkflowRunStateOut,
    dependencies=[Depends(require_permission("workflows:read"))],
)
async def get_workflow_run_state(
    workflow_id: str,
    request_id: str,
    state: StateDep,
    principal: PrincipalDep,
) -> WorkflowRunStateOut:
    """Return live node-by-node execution state for the Watch Live canvas."""
    wf = state.workflow_store._workflows.get(workflow_id)
    if wf is None:
        raise HTTPException(status_code=404, detail=f"Workflow '{workflow_id}' not found")
    req = state.workflow_store._requests.get(request_id)
    if req is None or req.workflow_id != workflow_id:
        raise HTTPException(
            status_code=404,
            detail=f"JIT request '{request_id}' not found for workflow '{workflow_id}'",
        )
    redacted = redact_request_for_principal(req, principal)
    return build_workflow_run_state(
        state,
        wf,
        req,
        principal=principal,
        redacted_request=redacted,
    )


@router.post(
    "/workflows/runs/{request_id}/retry-provisioning",
    response_model=JITRequestOut,
    dependencies=[Depends(require_permission("jit:decide"))],
)
async def retry_workflow_provisioning(
    request_id: str,
    request: Request,
    state: StateDep,
    principal: PrincipalDep,
) -> JITRequestOut:
    """Retry 6-gate provisioning and pass issuance for an approved, blocked run."""
    req = state.workflow_store._requests.get(request_id)
    if req is None:
        raise HTTPException(
            status_code=404,
            detail=f"JIT request '{request_id}' not found",
        )
    if req.status != "approved":
        raise HTTPException(status_code=400, detail="Only approved requests can retry provisioning")
    updated = await provision_approved_request(
        state,
        req,
        host_username=principal.username,
        public_base_url=resolve_public_base_url(state, request),
    )
    return redact_request_for_principal(updated, principal)


@router.post(
    "/workflows/runs/{request_id}/closeout",
    response_model=JITRequestOut,
    dependencies=[Depends(require_permission("workflows:read"))],
)
async def closeout_workflow_run(
    request_id: str,
    payload: CloseoutRequestIn,
    state: StateDep,
    principal: PrincipalDep,
) -> JITRequestOut:
    """Close out an active ITIL run: kill session, rotate creds, close ticket, seal Merkle audit."""
    req = state.workflow_store._requests.get(request_id)
    if req is None:
        raise HTTPException(status_code=404, detail=f"JIT request '{request_id}' not found")
    can_admin_or_approve = has_permission(principal.role, "jit:decide") or has_permission(
        principal.role, "*"
    )
    if not can_admin_or_approve:
        if not has_permission(principal.role, "sessions:connect") or req.requester != principal.username:
            raise HTTPException(status_code=403, detail="Insufficient permissions to close out run")
    if req.status in {"pending", "denied"}:
        raise HTTPException(
            status_code=409,
            detail=f"Cannot close out a request in '{req.status}' status.",
        )
    try:
        updated = await closeout_jit_request(
            state,
            request_id,
            actor=principal.username,
            summary=payload.summary,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return redact_request_for_principal(updated, principal)


@router.get(
    "/tickets",
    response_model=list[TicketRecord],
    dependencies=[Depends(require_permission("workflows:read"))],
)
async def list_itsm_tickets(
    state: StateDep,
    status: str = "all",
    query: str = "",
) -> list[TicketRecord]:
    """List built-in Airlock work-order tickets and recent tracked ticket references."""
    if state.ticket_provider is None:
        return []
    list_fn = getattr(state.ticket_provider, "list_tickets", None)
    if callable(list_fn):
        try:
            return list_fn(status=status, query=query)
        except TypeError:
            return list_fn()
    return []


@router.get(
    "/tickets/{ticket_ref}/verify",
    response_model=TicketVerificationResult,
    dependencies=[Depends(require_permission("workflows:read"))],
)
async def verify_itsm_ticket(
    ticket_ref: str,
    state: StateDep,
    asset_id: str = "",
    zone: str = "ot-scada",
    reason: str = "",
) -> TicketVerificationResult:
    """Verify an external or built-in ITSM ticket reference before JIT submission."""
    if state.ticket_provider is None:
        return TicketVerificationResult(
            valid=False,
            ticket_ref=ticket_ref,
            provider="none",
            status="unconfigured",
        )
    return await verify_with_ot_break_glass(
        state.ticket_provider,
        ticket_ref=ticket_ref,
        asset_id=asset_id,
        zone=zone,
        reason=reason,
        enforce=False,
        extra_ot_zones=tuple(state.settings.ot_zones),
    )


@router.post(
    "/tickets",
    response_model=TicketRecord,
    dependencies=[Depends(require_permission("jit:request"))],
)
async def create_itsm_ticket(payload: TicketCreateIn, state: StateDep) -> TicketRecord:
    """Create a linked ITSM ticket via the configured ticketing provider."""
    if state.ticket_provider is None:
        raise HTTPException(status_code=503, detail="Ticketing provider is not initialized.")
    try:
        create_fn = state.ticket_provider.create_ticket
        try:
            return await create_fn(
                title=payload.title,
                requester=payload.requester,
                asset_id=payload.asset_id,
                zone=payload.zone,
                reason=payload.reason,
                description=payload.description,
                priority=payload.priority,
            )
        except TypeError:
            return await create_fn(
                title=payload.title,
                requester=payload.requester,
                asset_id=payload.asset_id,
                zone=payload.zone,
                reason=payload.reason,
            )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post(
    "/tickets/{ticket_ref}/close",
    response_model=TicketRecord,
    dependencies=[Depends(require_permission("jit:decide"))],
)
async def close_itsm_ticket(
    ticket_ref: str,
    payload: TicketCloseIn,
    state: StateDep,
    principal: PrincipalDep,
) -> TicketRecord:
    """Close an open work-order ticket cleanly and record session closure provenance."""
    if state.ticket_provider is None:
        raise HTTPException(status_code=503, detail="Ticketing provider is not initialized.")
    close_fn = getattr(state.ticket_provider, "close_ticket", None)
    if not callable(close_fn):
        ok = await state.ticket_provider.append_decision(
            ticket_ref,
            decision="closed",
            approver=principal.username,
            comment=payload.comment or payload.session_summary,
        )
        return TicketRecord(
            ticket_ref=ticket_ref,
            provider=state.ticket_provider.name,
            title=f"External ticket {ticket_ref}",
            requester=principal.username,
            asset_id="",
            zone="ot-scada",
            status="closed" if ok else "unknown",
        )
    try:
        return await close_fn(
            ticket_ref,
            actor=principal.username,
            comment=payload.comment,
            session_summary=payload.session_summary,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post(
    "/admin/itsm/test",
    dependencies=[Depends(require_permission("auth:manage"))],
)
async def test_itsm_provider(state: StateDep) -> dict[str, object]:
    """Verify configured ITSM ticketing provider connectivity cleanly."""
    if state.ticket_provider is None:
        return {"ok": False, "provider": "none", "detail": "Ticket provider not initialized"}
    provider = state.ticket_provider
    if provider.name == "builtin":
        count = len(getattr(provider, "_tickets", {}))
        return {
            "ok": True,
            "provider": "builtin",
            "detail": f"Built-in persistent ticketing active ({count} work orders).",
        }
    try:
        res = await provider.verify_ticket(
            "INC-2026-4401", asset_id="", zone="ot-scada", reason="ITSM probe"
        )
        return {
            "ok": True,
            "provider": provider.name,
            "status": res.status,
            "detail": res.summary or f"Connected to {provider.name}",
        }
    except Exception as exc:  # noqa: BLE001
        return {"ok": False, "provider": provider.name, "detail": str(exc)}


@router.post(
    "/jit/reap",
    dependencies=[Depends(require_permission("jit:decide"))],
)
async def reap_expired_jit(state: StateDep) -> dict[str, object]:
    """Immediately reap expired JIT grants and queue KoKo ``kill-session`` tasks."""
    return await state.workflow_store.reap_expired_grants(
        koko_active_sessions=state.koko_active_sessions,
        koko_kill_queue=state.koko_kill_queue,
    )
