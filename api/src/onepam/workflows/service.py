"""Shared JIT workflow enforcement, absolute URL resolution, and multi-channel dispatch."""

from __future__ import annotations

import ipaddress
import re
import socket
from datetime import UTC, datetime
from typing import Any
from urllib.parse import urlparse

import httpx
from fastapi import Request

from onepam.auth.rbac import Principal, has_permission
from onepam.core.logging import get_logger
from onepam.core.state import AirlockState
from onepam.graph.onboarding_wizard import TestAccessPathIn, test_access_path
from onepam.graph.sync import publish_graph_invalidation
from onepam.workflows.chatops import ChatOpsDispatcher
from onepam.workflows.compiler import compile_workflow_graph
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
    principal: Principal | None = None,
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
    compiled = compile_workflow_graph(wf_obj) if wf_obj is not None else None
    is_break_glass_flow = bool(compiled and compiled.intake.break_glass)

    if (
        compiled is not None
        and compiled.intake.require_mfa
        and state.settings.auth_enforced
        and principal is not None
        and principal.authenticated
        and not principal.mfa_verified
    ):
        raise PermissionError(
            f"Workflow '{wf_obj.name if wf_obj else payload.workflow_id}' requires MFA step-up verification."
        )

    if (
        wf_obj is not None
        and getattr(wf_obj, "require_ticket", False)
        and not payload.ticket_ref.strip()
        and not is_break_glass_flow
        and not (ticket_ver is not None and ticket_ver.break_glass_bypass)
    ):
        raise ValueError(
            f"Workflow '{wf_obj.name}' requires a valid work-order / ticket reference."
        )

    # Resolve target asset criticality for condition_criticality evaluation
    asset_crit: int | None = None
    asset_store = getattr(state, "asset_store", None)
    if asset_store is not None:
        lookup_ids = [
            payload.asset_id,
            *payload.asset_ids,
            *(t.asset_id for t in (compiled.targets if compiled else [])),
        ]
        crits: list[int] = []
        for aid in lookup_ids:
            if not aid:
                continue
            item = asset_store.get_asset(aid) if hasattr(asset_store, "get_asset") else None
            if item is not None and getattr(item, "criticality", None) is not None:
                crits.append(int(item.criticality))
        if crits:
            asset_crit = max(crits)

    req = await state.workflow_store.submit_request_async(payload, asset_criticality=asset_crit)

    if compiled is not None and compiled.intake.require_mfa and not state.settings.auth_enforced:
        events = [
            *req.step_events,
            {
                "node_id": compiled.intake.node_id,
                "category": "initiation",
                "status": "completed",
                "summary": "MFA step-up check passed (demo_bypass: auth_enforced=false)",
                "actor": payload.requester,
                "timestamp": req.created_at,
            },
        ]
        req = req.model_copy(update={"step_events": events})
        state.workflow_store._requests[req.id] = req
        await state.workflow_store.persist_request(req)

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
    caller_approval_groups: list[str] | None = None,
    caller_mfa_verified: bool = True,
) -> JITRequestOut:
    """Apply a JIT approval/denial/revocation decision with full side effects.

    Handles 4-eyes self-approval guards, approval-group routing, ticket decision logging,
    break-glass credential rotation, graph re-materialization, and requester email notices.
    """
    if not payload.approver and caller_username:
        payload = payload.model_copy(update={"approver": caller_username})

    existing = next(
        (r for r in state.workflow_store.list_requests() if r.id == request_id),
        None,
    )
    if existing is not None and payload.decision == "approve":
        wf_obj = state.workflow_store._workflows.get(existing.workflow_id)
        if wf_obj is not None and state.settings.auth_enforced and not caller_mfa_verified:
            compiled = compile_workflow_graph(wf_obj)
            if compiled.intake.require_mfa:
                raise PermissionError("MFA step-up verification required to approve this workflow.")

    if authenticated_non_admin:
        if payload.approver != caller_username:
            raise PermissionError(
                f"Authenticated user '{caller_username}' cannot spoof approver '{payload.approver}'"
            )
        if payload.decision == "approve":
            if existing is not None and existing.requester == caller_username:
                raise PermissionError("Requesters cannot approve their own JIT elevation request")

    updated = await state.workflow_store.decide_request_async(
        request_id,
        payload,
        approver_groups=caller_approval_groups,
    )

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


def _is_blocked_ip(ip_obj: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    if isinstance(ip_obj, ipaddress.IPv6Address) and ip_obj.ipv4_mapped is not None:
        ip_obj = ip_obj.ipv4_mapped
    return bool(
        ip_obj.is_private
        or ip_obj.is_loopback
        or ip_obj.is_link_local
        or ip_obj.is_reserved
        or ip_obj.is_multicast
        or ip_obj.is_unspecified
    )


def validate_webhook_url_for_ssrf(url: str, *, production_mode: bool) -> str:
    """Validate custom per-card webhook URLs against SSRF / non-HTTPS in production."""
    cleaned = (url or "").strip()
    if not cleaned:
        return ""
    parsed = urlparse(cleaned)
    scheme = (parsed.scheme or "").lower()
    host = (parsed.hostname or "").strip().lower()
    if scheme not in {"http", "https"} or not host:
        raise ValueError(f"Invalid webhook URL '{cleaned}'")
    if parsed.username or parsed.password:
        raise ValueError("Webhook URL must not embed username/password credentials.")
    if production_mode:
        if scheme != "https":
            raise ValueError("Custom webhook URLs must use HTTPS in production mode.")
        if host in {"localhost", "127.0.0.1", "::1"} or host.endswith((".local", ".internal")):
            raise ValueError("Webhook URL host cannot target loopback or local addresses.")
        try:
            ip = ipaddress.ip_address(host)
            if _is_blocked_ip(ip):
                raise ValueError("Webhook URL cannot target private, loopback, or metadata IPs.")
        except ValueError as exc:
            if "Webhook URL" in str(exc):
                raise
            try:
                infos = socket.getaddrinfo(host, parsed.port or 443, type=socket.SOCK_STREAM)
            except OSError as dns_exc:
                raise ValueError(f"Webhook host '{host}' could not be resolved safely.") from dns_exc
            if not infos:
                raise ValueError(f"Webhook host '{host}' resolved to no addresses.")
            for info in infos:
                addr_str = str(info[4][0])
                resolved_ip = ipaddress.ip_address(addr_str)
                if _is_blocked_ip(resolved_ip):
                    raise ValueError(
                        f"Webhook host '{host}' resolved to disallowed IP '{addr_str}'."
                    )
    return cleaned


def _can_view_sensitive_pin(req: JITRequestOut, principal: Principal | None) -> bool:
    if principal is None:
        return True
    if not principal.authenticated:
        return True
    if has_permission(principal.role, "*") or principal.role == "Approver":
        return True
    return principal.username == req.requester


_PIN_PREVIEW_RE = re.compile(r"(PIN[:\s]+)\d{6}\b", re.IGNORECASE)


def redact_request_for_principal(
    req: JITRequestOut,
    principal: Principal | None,
) -> JITRequestOut:
    """Mask 6-digit verification PINs for roles outside SystemAdmin / Approver / requester."""
    if _can_view_sensitive_pin(req, principal):
        return req
    raw_pin = req.issued_verification_code
    masked_receipts: list[dict[str, Any]] = []
    for rcpt in req.delivery_receipts:
        copy = dict(rcpt)
        preview = str(copy.get("preview") or "")
        if raw_pin and raw_pin in preview:
            preview = preview.replace(raw_pin, "***")
        preview = _PIN_PREVIEW_RE.sub(r"\1***", preview)
        copy["preview"] = preview
        if copy.get("verification_code"):
            copy["verification_code"] = "***"
        masked_receipts.append(copy)
    masked_targets: list[dict[str, Any]] = []
    for tgt in req.target_assets:
        tcopy = dict(tgt)
        if tcopy.get("verification_code"):
            tcopy["verification_code"] = "***"
        masked_targets.append(tcopy)
    return req.model_copy(
        update={
            "issued_verification_code": "***" if raw_pin else "",
            "delivery_receipts": masked_receipts,
            "target_assets": masked_targets,
        }
    )


async def provision_approved_request(
    state: AirlockState,
    req: JITRequestOut,
    *,
    host_username: str,
    public_base_url: str = "",
) -> JITRequestOut:
    """Execute 6-gate precheck, bundled multi-asset pass issuance, and Delivery Outbox dispatch."""
    if req.status != "approved":
        return req

    wf = state.workflow_store._workflows.get(req.workflow_id)
    compiled = compile_workflow_graph(wf) if wf is not None else None
    now_iso = datetime.now(UTC).isoformat()
    events = list(req.step_events)

    # 1. Optional 6-Gate readiness precheck
    provisioning_report: dict[str, Any] | None = req.provisioning_report
    if compiled is not None and compiled.provisioning.run_6gate_precheck:
        primary_aid = (
            req.target_assets[0]["asset_id"] if req.target_assets else req.asset_id
        )
        try:
            report = await test_access_path(
                state,
                TestAccessPathIn(asset_id=primary_aid, zone=req.zone),
                actor=host_username or req.requester,
            )
            passed_all = report.passed_count >= report.total_count
            provisioning_report = {
                "certificate_id": report.certificate_id,
                "passed_count": report.passed_count,
                "total_count": report.total_count,
                "all_passed": passed_all,
                "summary": (
                    f"{report.passed_count}/{report.total_count} gates passed"
                    + (f" ({report.certificate_id})" if report.certificate_id else "")
                ),
                "checked_at": now_iso,
            }
            if compiled.provisioning.fail_closed_on_gate_error and not passed_all:
                events.append(
                    {
                        "node_id": compiled.provisioning.node_id,
                        "category": "provisioning",
                        "status": "blocked",
                        "summary": f"Provisioning held closed: {provisioning_report['summary']}",
                        "actor": "system",
                        "timestamp": now_iso,
                    }
                )
                blocked_req = req.model_copy(
                    update={
                        "provisioning_status": "blocked",
                        "provisioning_report": provisioning_report,
                        "step_events": events,
                    }
                )
                state.workflow_store._requests[blocked_req.id] = blocked_req
                await state.workflow_store.persist_request(blocked_req)
                return blocked_req
            events.append(
                {
                    "node_id": compiled.provisioning.node_id,
                    "category": "provisioning",
                    "status": "completed",
                    "summary": provisioning_report["summary"],
                    "actor": "system",
                    "timestamp": now_iso,
                }
            )
        except Exception as exc:  # noqa: BLE001
            provisioning_report = {
                "certificate_id": "",
                "passed_count": 0,
                "total_count": 6,
                "all_passed": False,
                "summary": f"6-Gate check error: {exc}",
                "checked_at": now_iso,
            }
            if compiled.provisioning.fail_closed_on_gate_error:
                events.append(
                    {
                        "node_id": compiled.provisioning.node_id,
                        "category": "provisioning",
                        "status": "blocked",
                        "summary": f"Provisioning held closed: {provisioning_report['summary']}",
                        "actor": "system",
                        "timestamp": now_iso,
                    }
                )
                blocked_req = req.model_copy(
                    update={
                        "provisioning_status": "blocked",
                        "provisioning_report": provisioning_report,
                        "step_events": events,
                    }
                )
                state.workflow_store._requests[blocked_req.id] = blocked_req
                await state.workflow_store.persist_request(blocked_req)
                return blocked_req

    # 2. Mint bundled single-use pass if vendor_email present OR ITIL delivery card configured
    should_mint = bool(req.vendor_email.strip()) or (
        compiled is not None
        and any(
            n.get("type") == "itilNode" or isinstance((n.get("data") or {}).get("category"), str)
            for n in (wf.nodes if wf is not None else [])
        )
    )
    share_id = req.issued_share_id
    verification_code = req.issued_verification_code
    updated_targets = [dict(t) for t in req.target_assets]

    if should_mint and not share_id:
        wf_ttl = wf.ttl_minutes if wf is not None else 60
        ttl_seconds = int((req.ttl_minutes or wf_ttl) * 60)
        recipient_email = req.vendor_email.strip() or f"{req.requester}@airlock.local"
        primary_aid = updated_targets[0]["asset_id"] if updated_targets else req.asset_id
        sentinel_mode = (
            compiled.provisioning.sentinel_mode if compiled is not None else "soft_freeze"
        )
        share = await state.single_use.issue_guest_share_async(
            session_id=primary_aid,
            host_username=host_username or req.requester,
            vendor_email=recipient_email,
            ttl_seconds=ttl_seconds,
            ticket_ref=req.ticket_ref,
            bundled_assets=updated_targets,
            sentinel_mode=sentinel_mode,
        )
        share_id = share.share_id
        verification_code = share.verification_code
        for tgt in updated_targets:
            tgt["share_id"] = share_id
            tgt["verification_code"] = verification_code

    # 3. Dispatch configured delivery channels + capture Delivery Outbox receipts
    receipts = list(req.delivery_receipts)
    channels = (
        list(compiled.delivery.channels)
        if compiled is not None and compiled.delivery.channels
        else (["portal_link"] if share_id else [])
    )
    base = public_base_url.rstrip("/") or resolve_public_base_url(state)
    portal_url = f"{base}/share/{share_id}" if (base and share_id) else (f"/share/{share_id}" if share_id else "")

    for ch in channels:
        if any(r.get("channel") == ch for r in receipts):
            continue
        if ch == "email":
            recipient = req.vendor_email.strip() or f"{req.requester}@airlock.local"
            include_pin = bool(
                compiled
                and compiled.delivery.embed_pin_in_email
                and not state.settings.production_mode
            )
            status_str = "outbox_captured"
            if state.notification_service is not None and share_id:
                try:
                    sent = await state.notification_service.notify_vendor_pass_issued(
                        vendor_email=recipient,
                        host_username=host_username or req.requester,
                        target_system=req.asset_id,
                        share_url=portal_url,
                        verification_code=verification_code,
                        ttl_seconds=int((req.ttl_minutes or 45) * 60),
                        include_pin=include_pin,
                    )
                    if getattr(sent, "status", "") == "sent" or getattr(sent, "delivered", False):
                        status_str = "delivered"
                except Exception as exc:  # noqa: BLE001
                    _logger.warning(f"[onepam-delivery] Email delivery captured in outbox: {exc}")
            receipts.append(
                {
                    "channel": "email",
                    "recipient": recipient,
                    "status": status_str,
                    "summary": f"Vendor portal invite {'sent' if status_str == 'delivered' else 'captured in Outbox'}",
                    "preview": (
                        f"Link: {portal_url}"
                        + (f" · PIN: {verification_code}" if include_pin else " · PIN held out-of-band")
                    ),
                    "sent_at": now_iso,
                }
            )
        elif ch == "sms":
            phone = req.vendor_phone.strip() or req.vendor_email.strip() or req.requester
            sms_url = (compiled.delivery.sms_webhook_url if compiled is not None else "").strip()
            status_str = "outbox_captured"
            if sms_url:
                try:
                    safe_url = validate_webhook_url_for_ssrf(
                        sms_url, production_mode=state.settings.production_mode
                    )
                    async with httpx.AsyncClient(
                        timeout=5.0, verify=state.settings.verify_ssl
                    ) as client:
                        resp = await client.post(
                            safe_url,
                            json={
                                "to": phone,
                                "message": f"Airlock PIN {verification_code} for {portal_url}",
                                "ticket_ref": req.ticket_ref,
                            },
                        )
                        if resp.status_code < 400:
                            status_str = "delivered"
                except Exception as exc:  # noqa: BLE001
                    _logger.warning(f"[onepam-delivery] SMS webhook captured in outbox: {exc}")
            receipts.append(
                {
                    "channel": "sms",
                    "recipient": phone,
                    "status": status_str,
                    "summary": f"SMS verification code {'sent' if status_str == 'delivered' else 'captured in Outbox'}",
                    "preview": f"Airlock 6-digit PIN: {verification_code} · {portal_url}",
                    "sent_at": now_iso,
                }
            )
        elif ch == "chatops":
            target_ch = wf.chatops_channel if wf is not None else "#ot-approvals"
            receipts.append(
                {
                    "channel": "chatops",
                    "recipient": target_ch,
                    "status": "outbox_captured",
                    "summary": f"ChatOps pass card ready for {target_ch}",
                    "preview": f"Approved {req.asset_id} · {portal_url}",
                    "sent_at": now_iso,
                }
            )
        elif ch in {"portal_link", "ephemeral_token"}:
            receipts.append(
                {
                    "channel": ch,
                    "recipient": req.vendor_email.strip() or req.requester,
                    "status": "delivered",
                    "summary": f"Bundled pass minted ({len(updated_targets) or 1} asset(s))",
                    "preview": f"{portal_url} · PIN: {verification_code}",
                    "sent_at": now_iso,
                }
            )

    if share_id or receipts:
        events.append(
            {
                "node_id": compiled.delivery.node_id if compiled is not None else "",
                "category": "delivery",
                "status": "completed",
                "summary": f"Issued bundled pass /share/{share_id} via {', '.join(channels)}",
                "actor": host_username or "system",
                "timestamp": now_iso,
            }
        )

    final_req = req.model_copy(
        update={
            "issued_share_id": share_id,
            "issued_verification_code": verification_code,
            "target_assets": updated_targets,
            "provisioning_status": "passed",
            "provisioning_report": provisioning_report,
            "delivery_receipts": receipts,
            "step_events": events,
        }
    )
    state.workflow_store._requests[final_req.id] = final_req
    await state.workflow_store.persist_request(final_req)
    return final_req


async def closeout_jit_request(
    state: AirlockState,
    request_id: str,
    *,
    actor: str,
    summary: str = "Maintenance access closed cleanly",
) -> JITRequestOut:
    """Execute full ITIL close-out: kill live session, rotate creds, close ticket, seal Merkle audit."""
    req = state.workflow_store._requests.get(request_id)
    if req is None:
        raise KeyError(f"JIT request '{request_id}' not found")
    wf = state.workflow_store._workflows.get(req.workflow_id)
    compiled = compile_workflow_graph(wf) if wf is not None else None
    now_iso = datetime.now(UTC).isoformat()

    # 1. Terminate active vendor session guard & revoke share
    sessions_closed = 0
    if req.issued_share_id:
        guard_sid = f"vendor-{req.issued_share_id}"
        guard = state.active_session_guards.pop(guard_sid, None)
        if guard is not None:
            guard.authorizer_emergency_stop(
                confirm_ot_kill=True,
                reason=summary or "Maintenance access closed cleanly",
            )
            sessions_closed += 1
        state.koko_kill_queue.add(guard_sid)
        state.koko_active_sessions.pop(guard_sid, None)
        try:
            await state.single_use.revoke_guest_share_async(req.issued_share_id)
        except Exception:  # noqa: BLE001
            pass

    # 2. Mark vaulted accounts rotation_pending and drain real rotation jobs when configured
    rotation_jobs: list[str] = []
    if (compiled is not None and compiled.closeout.rotate_credentials) or req.break_glass_auto_rotate:
        vault = getattr(state, "vault_store", None)
        rotator = getattr(state, "rotator", None)
        asset_ids = [t["asset_id"] for t in req.target_assets if t.get("asset_id")] or [req.asset_id]
        if vault is not None and hasattr(vault, "list_accounts"):
            marked_ids: list[str] = []
            for acc in vault.list_accounts():
                if acc.asset_id in asset_ids:
                    try:
                        if hasattr(vault, "update_account"):
                            await vault.update_account(acc.id, rotation_pending=True)
                        else:
                            acc.rotation_pending = True
                        marked_ids.append(acc.id)
                    except Exception as exc:  # noqa: BLE001
                        _logger.warning(f"[onepam-closeout] Rotation mark skipped for {acc.id}: {exc}")
            if marked_ids and rotator is not None and hasattr(rotator, "drain_pending"):
                try:
                    jobs = await rotator.drain_pending()
                    rotation_jobs = [str(getattr(j, "job_id", j)) for j in jobs] or marked_ids
                except Exception as exc:  # noqa: BLE001
                    _logger.warning(f"[onepam-closeout] Rotation drain deferred: {exc}")
                    rotation_jobs = marked_ids
            else:
                rotation_jobs = marked_ids

    # 3. Auto-close linked work ticket when configured
    ticket_closed = False
    if (
        compiled is not None
        and compiled.closeout.auto_close_ticket
        and req.ticket_ref
        and state.ticket_provider is not None
        and hasattr(state.ticket_provider, "close_ticket")
    ):
        try:
            await state.ticket_provider.close_ticket(
                req.ticket_ref,
                actor=actor,
                comment=summary,
                session_summary=f"Auto-closed by ITIL workflow '{req.workflow_id}' ({actor})",
            )
            ticket_closed = True
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-closeout] Ticket auto-close skipped: {exc}")

    # 4. Append signed Merkle audit event
    audit_hash = ""
    try:
        ev = await state.audit_service.record_event(
            event_category="workflow",
            actor=actor,
            zone=req.zone,
            action="ITIL_WORKFLOW_CLOSEOUT_SEALED",
            target=req.asset_id,
            payload={
                "request_id": req.id,
                "workflow_id": req.workflow_id,
                "ticket_ref": req.ticket_ref,
                "ticket_closed": ticket_closed,
                "sessions_closed": sessions_closed,
                "rotation_jobs": rotation_jobs,
                "summary": summary,
            },
        )
        audit_hash = str(getattr(ev, "event_hash", "") or "")
    except Exception as exc:  # noqa: BLE001
        _logger.warning(f"[onepam-closeout] Audit seal error: {exc}")

    closeout_report = {
        "closed_at": now_iso,
        "actor": actor,
        "summary": summary,
        "sessions_closed": sessions_closed,
        "rotation_jobs": rotation_jobs,
        "ticket_closed": ticket_closed,
        "audit_event_hash": audit_hash,
    }
    events = [
        *req.step_events,
        {
            "node_id": compiled.closeout.node_id if compiled is not None else "",
            "category": "closeout",
            "status": "completed",
            "summary": f"Closed out by {actor} (ticket_closed={ticket_closed})",
            "actor": actor,
            "timestamp": now_iso,
        },
    ]
    updated = req.model_copy(
        update={
            "status": "revoked" if req.status == "approved" else req.status,
            "closeout_report": closeout_report,
            "step_events": events,
        }
    )
    state.workflow_store._requests[updated.id] = updated
    await state.workflow_store.persist_request(updated)
    return updated
