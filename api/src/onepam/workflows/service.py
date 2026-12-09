"""Shared JIT workflow enforcement, absolute URL resolution, and multi-channel dispatch."""

from __future__ import annotations

from fastapi import Request

from onepam.auth.rbac import has_permission
from onepam.core.logging import get_logger
from onepam.core.state import AirlockState
from onepam.graph.sync import publish_graph_invalidation
from onepam.workflows.chatops import ChatOpsDispatcher
from onepam.workflows.models import JITDecisionIn, JITRequestIn, JITRequestOut
from onepam.workflows.ticketing import verify_with_ot_break_glass

_logger = get_logger(__name__)


def resolve_public_base_url(state: AirlockState, request: Request | None = None) -> str:
    """Resolve the external HTTPS/HTTP base URL for clickable email and portal links.

    Prefers an explicitly configured non-localhost ``state.settings.public_url``,
    otherwise inspects ``Origin`` or forwarded host headers on ``request`` before
    falling back to ``state.settings.public_url``.
    """
    configured = (state.settings.public_url or "").strip().rstrip("/")
    if configured and configured not in {"http://localhost:4600", "http://127.0.0.1:4600"}:
        return configured

    if request is not None:
        origin = request.headers.get("origin", "").strip().rstrip("/")
        if origin.startswith(("http://", "https://")) and "testserver" not in origin:
            return origin
        fwd_host = request.headers.get("x-forwarded-host", "").split(",")[0].strip()
        fwd_proto = request.headers.get("x-forwarded-proto", "https").split(",")[0].strip()
        if fwd_host and "testserver" not in fwd_host:
            return f"{fwd_proto}://{fwd_host}".rstrip("/")

    return configured


async def submit_jit_request_with_enforcement(
    state: AirlockState,
    payload: JITRequestIn,
    *,
    public_base_url: str = "",
) -> JITRequestOut:
    """Validate ticketing/zone policy, persist JIT request, and notify approvers.

    Args:
        state: Shared ``AirlockState`` container.
        payload: Incoming JIT elevation request.
        public_base_url: Public web UI base URL for deep links inside notifications.

    Returns:
        JITRequestOut: Newly created and enriched elevation request record.

    Raises:
        ValueError: When ticket verification fails or workflow constraints are violated.
        KeyError: When referenced workflow ID does not exist.
    """
    ticket_ver = None
    if state.ticket_provider is not None:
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

    wf_obj = state.workflow_store._workflows.get(payload.workflow_id)
    if (
        wf_obj is not None
        and getattr(wf_obj, "require_ticket", False)
        and not payload.ticket_ref.strip()
        and not (ticket_ver is not None and ticket_ver.break_glass_bypass)
    ):
        raise ValueError(
            f"Workflow '{wf_obj.name}' requires a valid work-order / ticket reference."
        )

    req = await state.workflow_store.submit_request_async(payload)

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
                base = public_base_url.rstrip("/") or resolve_public_base_url(state)
                await state.notification_service.notify_approval_requested(
                    approver_emails=approver_emails,
                    requester=req.requester,
                    asset_id=req.asset_id,
                    zone=req.zone,
                    ticket_ref=req.ticket_ref,
                    reason=req.reason,
                    review_url=f"{base}/approvals" if base else "/approvals",
                )
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-email] Approval notification skipped: {exc}")

    return req


async def decide_jit_request_with_effects(
    state: AirlockState,
    request_id: str,
    payload: JITDecisionIn,
    *,
    authenticated_non_admin: bool = False,
    caller_username: str = "",
    public_base_url: str = "",
) -> JITRequestOut:
    """Apply a JIT approval/denial/revocation decision with full side effects.

    Handles 4-eyes self-approval guards, ticket decision logging, break-glass
    credential rotation, graph re-materialization, and requester email notices.
    """
    if not payload.approver and caller_username:
        payload = payload.model_copy(update={"approver": caller_username})

    if authenticated_non_admin:
        if payload.approver != caller_username:
            raise PermissionError(
                f"Authenticated user '{caller_username}' cannot spoof approver '{payload.approver}'"
            )
        if payload.decision == "approve":
            existing = next(
                (r for r in state.workflow_store.list_requests() if r.id == request_id),
                None,
            )
            if existing is not None and existing.requester == caller_username:
                raise PermissionError("Requesters cannot approve their own JIT elevation request")

    updated = await state.workflow_store.decide_request_async(request_id, payload)

    if state.ticket_provider is not None and updated.ticket_ref:
        try:
            await state.ticket_provider.append_decision(
                updated.ticket_ref,
                decision=updated.status,
                approver=payload.approver or caller_username,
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

    if state.notification_service is not None:
        try:
            requester_user = await state.auth_store.get_user(updated.requester)
            if requester_user is not None and getattr(requester_user, "email", ""):
                base = public_base_url.rstrip("/") or resolve_public_base_url(state)
                ws_link = f"{base}/workspace" if base else "/workspace"
                await state.notification_service.send_email(
                    to_email=requester_user.email,
                    subject=(
                        f"Eigenia Airlock Access Request {updated.status.title()}: "
                        f"{updated.asset_id}"
                    ),
                    body_text=(
                        f"Your access request for {updated.asset_id} ({updated.zone}) "
                        f"is now {updated.status}.\n"
                        f"Decided by: {payload.approver or caller_username}\n"
                        f"Workspace: {ws_link}\n"
                    ),
                )
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-email] Requester decision notification skipped: {exc}")

    _ = has_permission  # keep exported guard context clean
    return updated
