"""Visual approval workflow builder, JIT requests, and ChatOps webhook endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException

from onepam.auth.rbac import PrincipalDep, has_permission, require_permission
from onepam.core.logging import get_logger
from onepam.core.state import StateDep
from onepam.graph.sync import publish_graph_invalidation
from onepam.workflows.chatops import ChatOpsDispatcher
from onepam.workflows.models import JITDecisionIn, JITRequestIn, JITRequestOut, WorkflowDefinition
from onepam.workflows.ticketing import (
    TicketCloseIn,
    TicketCreateIn,
    TicketRecord,
    TicketVerificationResult,
    verify_with_ot_break_glass,
)

_logger = get_logger(__name__)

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
    return await state.workflow_store.upsert_workflow(payload)


@router.get(
    "/jit/requests",
    response_model=list[JITRequestOut],
    dependencies=[Depends(require_permission("workflows:read"))],
)
async def list_jit_requests(state: StateDep) -> list[JITRequestOut]:
    """List pending, approved, denied, revoked, and expired JIT requests."""
    state.workflow_store.expire_stale_requests()
    return state.workflow_store.list_requests()


@router.post(
    "/jit/requests",
    response_model=JITRequestOut,
    dependencies=[Depends(require_permission("jit:request"))],
)
async def create_jit_request(
    payload: JITRequestIn,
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
    ticket_ver = None
    if state.ticket_provider is not None:
        try:
            ver = await verify_with_ot_break_glass(
                state.ticket_provider,
                ticket_ref=payload.ticket_ref,
                asset_id=payload.asset_id,
                zone=payload.zone,
                reason=payload.reason,
                enforce=state.settings.ticket_enforce_validation,
                extra_ot_zones=tuple(state.settings.ot_zones),
            )
            ticket_ver = ver
            if ver.break_glass_bypass:
                await state.audit_service.record_event(
                    event_category="workflow",
                    actor=payload.requester,
                    zone=payload.zone,
                    action="JIT_BREAK_GLASS_TICKET_BYPASS",
                    target=payload.asset_id,
                    payload={
                        "ticket_ref": payload.ticket_ref,
                        "reason": payload.reason,
                        "summary": ver.summary,
                        "bypass": "ot_emergency",
                    },
                )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    wf_obj = state.workflow_store._workflows.get(payload.workflow_id)
    if (
        wf_obj is not None
        and getattr(wf_obj, "require_ticket", False)
        and not payload.ticket_ref.strip()
        and not (ticket_ver is not None and ticket_ver.break_glass_bypass)
    ):
        raise HTTPException(
            status_code=400,
            detail=f"Workflow '{wf_obj.name}' requires a valid work-order / ticket reference.",
        )

    try:
        req = await state.workflow_store.submit_request_async(payload)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    if ticket_ver is not None:
        req = req.model_copy(
            update={
                "ticket_provider": ticket_ver.provider,
                "ticket_verified": bool(ticket_ver.valid),
                "ticket_external_url": ticket_ver.external_url,
            }
        )
        state.workflow_store._requests[req.id] = req

    if state.settings.chatops_webhook_url:
        try:
            dispatcher = ChatOpsDispatcher(
                signing_secret=state.settings.master_key,
                verify_ssl=state.settings.verify_ssl,
            )
            await dispatcher.dispatch_webhook(state.settings.chatops_webhook_url, req)
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-chatops] Webhook notification skipped: {exc}")
    if state.notification_service is not None:
        try:
            users = await state.auth_store.list_users()
            approver_emails = [
                u.email
                for u in users
                if getattr(u, "email", "") and u.role in {"SystemAdmin", "Approver"}
            ]
            if approver_emails:
                base_url = (state.settings.public_url or "").rstrip("/")
                await state.notification_service.notify_approval_requested(
                    approver_emails=approver_emails,
                    requester=req.requester,
                    asset_id=req.asset_id,
                    zone=req.zone,
                    ticket_ref=req.ticket_ref,
                    reason=req.reason,
                    review_url=f"{base_url}/approvals" if base_url else "/approvals",
                )
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-email] Approval notification skipped: {exc}")
    return req


@router.post(
    "/jit/requests/{request_id}/decide",
    response_model=JITRequestOut,
    dependencies=[Depends(require_permission("jit:decide"))],
)
async def decide_jit_request(
    request_id: str,
    payload: JITDecisionIn,
    state: StateDep,
    principal: PrincipalDep,
) -> JITRequestOut:
    """Apply an approval (handling dual-control 4-eyes), denial, or instant revocation."""
    if not payload.approver:
        payload = payload.model_copy(update={"approver": principal.username})
    if principal.authenticated and not has_permission(principal.role, "*"):
        if payload.approver != principal.username:
            raise HTTPException(
                status_code=403,
                detail=(
                    f"Authenticated user '{principal.username}' cannot spoof approver "
                    f"'{payload.approver}'"
                ),
            )
        if payload.decision == "approve":
            existing = next(
                (r for r in state.workflow_store.list_requests() if r.id == request_id),
                None,
            )
            if existing is not None and existing.requester == principal.username:
                raise HTTPException(
                    status_code=403,
                    detail="Requesters cannot approve their own JIT elevation request",
                )
    try:
        updated = await state.workflow_store.decide_request_async(request_id, payload)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    if state.ticket_provider is not None and updated.ticket_ref:
        try:
            await state.ticket_provider.append_decision(
                updated.ticket_ref,
                decision=updated.status,
                approver=payload.approver or principal.username,
                comment=payload.comment or "",
            )
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-ticket] Decision callback skipped: {exc}")

    if updated.break_glass_auto_rotate and updated.status == "revoked":
        for acc in state.vault_store.list_accounts(asset_id=updated.asset_id):
            if not acc.rotation_pending:
                await state.vault_store.update_account(acc.id, rotation_pending=True)

    state.graph_engine.materialize_from_stores(
        asset_store=state.asset_store,
        vault_store=state.vault_store,
        policy_store=state.policy_store,
        workflow_store=state.workflow_store,
    )
    await publish_graph_invalidation(
        state.settings.redis_url, reason=f"jit_decision:{updated.id}:{updated.status}"
    )
    return updated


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
