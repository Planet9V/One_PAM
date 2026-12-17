"""PAM session history listing, ingestion, and transcript detail endpoints."""

from __future__ import annotations

import time
import uuid
from datetime import UTC, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from onepam.auth.rbac import Principal, get_current_principal, has_permission, require_permission
from onepam.core.logging import get_logger
from onepam.core.state import AirlockState, StateDep
from onepam.search.models import SessionDetailOut, SessionIngestIn, SessionSummaryOut
from onepam.sentinel.session_guard import SessionGuardStateMachine

_logger = get_logger(__name__)

router = APIRouter(prefix="/api/v1/sessions", tags=["sessions"])
ApproveDep = Annotated[Principal, Depends(require_permission("jit:decide"))]
PrincipalDep = Annotated[Principal, Depends(get_current_principal)]


class EmergencyStopIn(BaseModel):
    """Authorizer confirmation payload for halting an active OT/IT session."""

    confirm_ot_kill: bool = False
    reason: str = Field(min_length=3, max_length=300)


class SoftFreezeIn(BaseModel):
    """Reason payload for safely pausing a live OT/IT session from Live Glass."""

    reason: str = Field(default="Paused safely by facility manager", min_length=2, max_length=240)


class ExtendWindowIn(BaseModel):
    """Minutes to extend an active maintenance window cleanly."""

    extra_minutes: int = Field(default=15, ge=5, le=120)


class LiveGlassSimulateIn(BaseModel):
    """Preset selector for starting a demo Airlock Live Glass session."""

    preset: Literal["water_clearwell", "substation_hmi", "metro_rail"] = "water_clearwell"


_LIVE_GLASS_PRESETS: dict[str, dict[str, object]] = {
    "water_clearwell": {
        "asset_id": "ast:water-wtp-hmi",
        "asset_name": "Water Plant Clearwell",
        "zone": "ot-water-wtp",
        "protocol": "HTTPS OT Proxy",
        "operator": "m.weber (Siemens)",
        "vendor_org": "Siemens Controls — M. Weber",
        "ticket_ref": "WO-4821",
        "ttl_seconds": 1122,
        "read_only": True,
        "activities": [
            ("Reading clearwell tank level (6,400 L) · Read-only", "Read-only"),
            ("Inspecting chlorine dosing setpoint (1.8 mg/L) · Safe", "Read-only"),
            ("Checking intake valve position (55%) · Supervised", "Supervised"),
        ],
    },
    "substation_hmi": {
        "asset_id": "ast-lab-hmi",
        "asset_name": "Substation North 13.8 kV HMI",
        "zone": "ot-l1-sis",
        "protocol": "IEC 61850 / HMI",
        "operator": "j.keller (SEL Field)",
        "vendor_org": "SEL Engineering — J. Keller",
        "ticket_ref": "WO-4834",
        "ttl_seconds": 1480,
        "read_only": True,
        "activities": [
            ("Inspecting Feeder 2 breaker 52A telemetry (13.82 kV) · Read-only", "Read-only"),
            ("Reviewing SEL-451 overcurrent relay event log · Safe", "Read-only"),
        ],
    },
    "metro_rail": {
        "asset_id": "ast:transit-metro-hmi",
        "asset_name": "Metro Rail Turnout SW-101 HMI",
        "zone": "ot-transit-rail",
        "protocol": "Metro SCADA + ATP",
        "operator": "a.silva (Alstom)",
        "vendor_org": "Alstom Signaling — A. Silva",
        "ticket_ref": "WO-4849",
        "ttl_seconds": 960,
        "read_only": False,
        "activities": [
            ("Monitoring Line A/B consist spacing (740 m clear) · Supervised", "Supervised"),
            ("Verifying ATP collision interlock state (Armed) · Safe", "Safe"),
        ],
    },
}


def _serialize_live_glass_session(
    sid: str,
    guard: SessionGuardStateMachine | None,
    koko: dict[str, str],
    state: AirlockState,
) -> dict[str, object]:
    """Build enriched Live Glass JSON representation for `/api/v1/sessions/active`."""
    asset_id = (guard.asset_id if guard is not None else "") or str(koko.get("asset_id", ""))
    asset_obj = state.asset_store.get_asset(asset_id) if asset_id else None
    resolved_name = (
        (guard.asset_name if guard is not None else "")
        or (asset_obj.name if asset_obj is not None else "")
        or asset_id
        or "Protected OT System"
    )
    zone = (guard.zone if guard is not None else "") or str(koko.get("zone", "ot-scada"))
    if guard is None:
        return {
            "session_id": sid,
            "operator": str(koko.get("operator", "")),
            "asset_id": asset_id,
            "asset_name": resolved_name,
            "zone": zone,
            "protocol": (
                asset_obj.protocols[0] if asset_obj and asset_obj.protocols else "OT Session"
            ),
            "vendor_org": str(koko.get("operator", "")),
            "ticket_ref": "",
            "read_only": bool(asset_obj.read_only) if asset_obj is not None else False,
            "ot_safe_mode": True,
            "state": str(koko.get("state", "OBSERVE")),
            "countdown_seconds": 0,
            "remaining_seconds": 1800,
            "expires_at": datetime.fromtimestamp(time.time() + 1800.0, tz=UTC).isoformat(),
            "window_extensions": 0,
            "frozen": False,
            "frozen_reason": "",
            "activity_ticker": [],
        }

    countdown = (
        guard.grace_seconds
        if guard.phase in ("DUAL_WARNING", "GRACEFUL_EXIT_COUNTDOWN")
        else 0
    )
    return {
        "session_id": sid,
        "operator": guard.operator or str(koko.get("operator", "")),
        "asset_id": asset_id,
        "asset_name": resolved_name,
        "zone": zone,
        "protocol": guard.protocol
        or (asset_obj.protocols[0] if asset_obj and asset_obj.protocols else "HTTPS OT Proxy"),
        "vendor_org": guard.vendor_org or guard.operator or "Supervised Session",
        "ticket_ref": guard.ticket_ref,
        "read_only": guard.read_only or (bool(asset_obj.read_only) if asset_obj else False),
        "ot_safe_mode": bool(guard.ot_safe_mode),
        "state": guard.phase,
        "countdown_seconds": countdown,
        "remaining_seconds": guard.remaining_seconds(),
        "expires_at": datetime.fromtimestamp(guard.expires_at_epoch, tz=UTC).isoformat(),
        "window_extensions": guard.window_extensions,
        "frozen": guard.phase == "STEP_UP_FREEZE",
        "frozen_reason": guard.frozen_reason,
        "activity_ticker": list(guard.activity_ticker[-8:]),
        "vendor_share_url": guard.vendor_share_url,
        "vendor_pin": guard.vendor_pin,
    }


@router.get(
    "",
    response_model=list[SessionSummaryOut],
    dependencies=[Depends(require_permission("sessions:read"))],
)
async def list_sessions(
    state: StateDep,
    zone: str | None = Query(default=None),
    protocol: str | None = Query(default=None),
    min_risk: int = Query(default=0, ge=0, le=100),
    limit: int = Query(default=25, ge=1, le=100),
) -> list[SessionSummaryOut]:
    """List stored PAM sessions ordered chronologically descending."""
    try:
        return await state.search_store.list_sessions(
            zone=zone,
            protocol=protocol,
            min_risk=min_risk,
            limit=limit,
        )
    except Exception as exc:  # noqa: BLE001
        _logger.warning(f"[onepam-api] Sessions query degraded (PG offline): {exc}")
        return []


@router.post(
    "/ingest",
    response_model=SessionDetailOut,
    dependencies=[Depends(require_permission("sessions:ingest"))],
)
async def ingest_session(
    payload: SessionIngestIn,
    state: StateDep,
) -> SessionDetailOut:
    """Score, embed with Qwen3, and persist a full PAM session transcript."""
    return await state.search_store.ingest_session(payload)


@router.get(
    "/active",
    dependencies=[Depends(require_permission("sessions:read"))],
)
async def list_active_sessions(
    state: StateDep,
    principal: PrincipalDep,
) -> list[dict[str, object]]:
    """List live active sessions across ``active_session_guards`` and ``koko_active_sessions``."""
    session_ids: list[str] = []
    seen: set[str] = set()
    for sid in list(state.active_session_guards.keys()) + list(state.koko_active_sessions.keys()):
        if sid not in seen:
            seen.add(sid)
            session_ids.append(sid)

    allow_pin = (
        not principal.authenticated
        or has_permission(principal.role, "*")
        or principal.role == "Approver"
    )
    results: list[dict[str, object]] = []
    for sid in session_ids:
        guard = state.active_session_guards.get(sid)
        if guard is not None and guard.phase == "EMERGENCY_STOP":
            continue
        koko = state.koko_active_sessions.get(sid, {})
        serialized = _serialize_live_glass_session(sid, guard, koko, state)
        if not allow_pin and serialized.get("vendor_pin"):
            serialized["vendor_pin"] = "***"
        results.append(serialized)
    return results


@router.get(
    "/alerts",
    dependencies=[Depends(require_permission("sessions:read"))],
)
async def list_session_alerts(state: StateDep) -> list[dict[str, object]]:
    """Return recent live OT soft-exit / step-up / kill alerts newest first."""
    alerts = getattr(state, "session_alerts", [])
    return list(reversed(alerts[-50:]))


@router.get(
    "/{session_id}",
    response_model=SessionDetailOut,
    dependencies=[Depends(require_permission("sessions:read"))],
)
async def get_session_detail(
    session_id: str,
    state: StateDep,
) -> SessionDetailOut:
    """Retrieve a full PAM session and its chronological event transcript."""
    detail = await state.search_store.get_session_detail(session_id)
    if detail is None:
        raise HTTPException(status_code=404, detail="Session not found")
    return detail


@router.post("/{session_id}/pause-exit")
async def pause_session_soft_exit(
    session_id: str,
    state: StateDep,
    principal: ApproveDep,
    extra_seconds: int = Query(default=60, ge=15, le=300),
) -> dict[str, object]:
    """Allow an authorizer to pause an OT soft-exit countdown once (+60s default)."""
    guard = state.active_session_guards.get(session_id)
    if guard is None:
        raise HTTPException(status_code=404, detail="Active session guard not found")
    try:
        transition = guard.authorizer_pause_exit(extra_seconds=extra_seconds)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if session_id.startswith("vendor-"):
        share = state.single_use.get_guest_share(session_id.removeprefix("vendor-"))
        if share is not None:
            share.expires_at = max(share.expires_at, int(guard.expires_at_epoch))
    await state.audit_service.record_event(
        event_category="governance",
        actor=principal.username,
        zone=guard.zone,
        action="PAUSE_SOFT_EXIT",
        target=session_id,
        payload={"extra_seconds": extra_seconds, "extensions_used": guard.extensions_used},
    )
    return transition.model_dump()


@router.post("/{session_id}/unlock")
async def unlock_frozen_session(
    session_id: str,
    state: StateDep,
    principal: ApproveDep,
) -> dict[str, object]:
    """Unlock a frozen OT session after 4-eyes / TOTP verification."""
    guard = state.active_session_guards.get(session_id)
    if guard is None:
        raise HTTPException(status_code=404, detail="Active session guard not found")
    transition = guard.authorizer_unlock()
    await state.audit_service.record_event(
        event_category="governance",
        actor=principal.username,
        zone=guard.zone,
        action="UNLOCK_SESSION",
        target=session_id,
        payload={"operator": guard.operator},
    )
    return transition.model_dump()


@router.post("/{session_id}/soft-freeze")
async def soft_freeze_live_session(
    session_id: str,
    payload: SoftFreezeIn,
    state: StateDep,
    principal: ApproveDep,
) -> dict[str, object]:
    """Pause a live OT/IT session safely without dropping the physical HMI/PLC link."""
    guard = state.active_session_guards.get(session_id)
    if guard is None:
        raise HTTPException(status_code=404, detail="Active session guard not found")
    transition = guard.authorizer_soft_freeze(reason=payload.reason)
    state.session_alerts.append(
        {
            "id": f"alrt-{uuid.uuid4().hex[:8]}",
            "session_id": session_id,
            "zone": guard.zone,
            "asset_id": guard.asset_id,
            "operator": guard.operator,
            "phase": transition.phase,
            "reason": transition.reason,
            "created_at": datetime.now(UTC).isoformat(),
        }
    )
    await state.audit_service.record_event(
        event_category="governance",
        actor=principal.username,
        zone=guard.zone,
        action="LIVE_GLASS_SOFT_FREEZE",
        target=session_id,
        payload={"reason": transition.reason, "asset_id": guard.asset_id},
    )
    if state.notification_service is not None and state.notification_service.ntfy_enabled:
        public_url = (state.settings.public_url or "http://localhost:4600").rstrip("/")
        await state.notification_service.notify_soft_freeze_alert(
            session_id=session_id,
            asset_name=guard.asset_name or guard.asset_id,
            operator=guard.operator,
            reason=transition.reason,
            review_url=f"{public_url}/approvals",
        )
    koko = state.koko_active_sessions.get(session_id, {})
    return {
        "transition": transition.model_dump(),
        "session": _serialize_live_glass_session(session_id, guard, koko, state),
    }


@router.post("/{session_id}/extend")
async def extend_live_session_window(
    session_id: str,
    payload: ExtendWindowIn,
    state: StateDep,
    principal: ApproveDep,
) -> dict[str, object]:
    """Extend an active supervised session window cleanly (+15 min default)."""
    guard = state.active_session_guards.get(session_id)
    if guard is None:
        raise HTTPException(status_code=404, detail="Active session guard not found")
    try:
        remaining = guard.authorizer_extend_window(
            payload.extra_minutes, actor=principal.username
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if session_id.startswith("vendor-"):
        share = state.single_use.get_guest_share(session_id.removeprefix("vendor-"))
        if share is not None:
            share.expires_at = max(share.expires_at, int(guard.expires_at_epoch))
    await state.audit_service.record_event(
        event_category="governance",
        actor=principal.username,
        zone=guard.zone,
        action="LIVE_GLASS_EXTEND_WINDOW",
        target=session_id,
        payload={
            "extra_minutes": payload.extra_minutes,
            "remaining_seconds": remaining,
            "window_extensions": guard.window_extensions,
        },
    )
    koko = state.koko_active_sessions.get(session_id, {})
    return {
        "remaining_seconds": remaining,
        "session": _serialize_live_glass_session(session_id, guard, koko, state),
    }


@router.post("/live-glass/simulate")
async def simulate_live_glass_session(
    payload: LiveGlassSimulateIn,
    state: StateDep,
    principal: ApproveDep,
) -> dict[str, object]:
    """Start a realistic vendor session in ``active_session_guards`` for Live Glass evaluation."""
    if state.settings.production_mode:
        raise HTTPException(
            status_code=403,
            detail="Live Glass demo simulation is disabled in strict production mode",
        )
    spec = _LIVE_GLASS_PRESETS[payload.preset]
    now = time.time()
    ttl = float(spec["ttl_seconds"])  # type: ignore[arg-type]
    share = await state.single_use.issue_guest_share_async(
        session_id=str(spec["asset_id"]),
        host_username=principal.username,
        vendor_email=str(spec["operator"]),
        ttl_seconds=int(ttl),
    )
    sid = f"vendor-{share.share_id}"
    guard = SessionGuardStateMachine(
        session_id=sid,
        zone=str(spec["zone"]),
        operator=str(spec["operator"]),
        asset_id=str(spec["asset_id"]),
        asset_name=str(spec["asset_name"]),
        protocol=str(spec["protocol"]),
        vendor_org=str(spec["vendor_org"]),
        ticket_ref=str(spec["ticket_ref"]),
        read_only=bool(spec["read_only"]),
        ot_safe_mode=True,
        started_at_epoch=now,
        expires_at_epoch=now + ttl,
        vendor_share_url=f"/share/{share.share_id}",
        vendor_pin=share.verification_code,
    )
    for summary, posture in spec["activities"]:  # type: ignore[attr-defined]
        guard.record_activity(str(summary), posture=str(posture), severity="safe")

    state.active_session_guards[sid] = guard
    state.koko_active_sessions[sid] = {
        "operator": guard.operator,
        "asset_id": guard.asset_id,
        "zone": guard.zone,
        "state": "OBSERVE",
    }
    await state.audit_service.record_event(
        event_category="gateway",
        actor=principal.username,
        zone=guard.zone,
        action="LIVE_GLASS_DEMO_STARTED",
        target=sid,
        payload={"preset": payload.preset, "asset_name": guard.asset_name},
    )
    return _serialize_live_glass_session(
        sid, guard, state.koko_active_sessions[sid], state
    )


@router.post("/{session_id}/emergency-stop")
async def emergency_stop_session(
    session_id: str,
    payload: EmergencyStopIn,
    state: StateDep,
    principal: ApproveDep,
) -> dict[str, object]:
    """Explicit authorizer-confirmed emergency stop (requires confirm_ot_kill in OT)."""
    guard = state.active_session_guards.get(session_id)
    if guard is None:
        raise HTTPException(status_code=404, detail="Active session guard not found")
    try:
        transition = guard.authorizer_emergency_stop(
            confirm_ot_kill=payload.confirm_ot_kill,
            reason=payload.reason,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    state.koko_kill_queue.add(session_id)
    state.active_session_guards.pop(session_id, None)
    state.koko_active_sessions.pop(session_id, None)
    if session_id.startswith("vendor-"):
        try:
            await state.single_use.revoke_guest_share_async(session_id.removeprefix("vendor-"))
        except KeyError:
            pass
    await state.audit_service.record_event(
        event_category="sentinel",
        actor=principal.username,
        zone=guard.zone,
        action="EMERGENCY_STOP",
        target=session_id,
        payload={"reason": payload.reason, "confirm_ot_kill": payload.confirm_ot_kill},
    )
    return transition.model_dump()
