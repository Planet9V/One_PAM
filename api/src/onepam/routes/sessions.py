"""PAM session history listing, ingestion, and transcript detail endpoints."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from onepam.auth.rbac import Principal, require_permission
from onepam.core.logging import get_logger
from onepam.core.state import StateDep
from onepam.search.models import SessionDetailOut, SessionIngestIn, SessionSummaryOut

_logger = get_logger(__name__)

router = APIRouter(prefix="/api/v1/sessions", tags=["sessions"])
ApproveDep = Annotated[Principal, Depends(require_permission("jit:decide"))]


class EmergencyStopIn(BaseModel):
    """Authorizer confirmation payload for halting an active OT/IT session."""

    confirm_ot_kill: bool = False
    reason: str = Field(min_length=3, max_length=300)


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
async def list_active_sessions(state: StateDep) -> list[dict[str, object]]:
    """List live active sessions across ``active_session_guards`` and ``koko_active_sessions``."""
    session_ids: list[str] = []
    seen: set[str] = set()
    for sid in list(state.active_session_guards.keys()) + list(state.koko_active_sessions.keys()):
        if sid not in seen:
            seen.add(sid)
            session_ids.append(sid)

    results: list[dict[str, object]] = []
    for sid in session_ids:
        guard = state.active_session_guards.get(sid)
        koko = state.koko_active_sessions.get(sid, {})
        if guard is not None:
            countdown = (
                guard.grace_seconds
                if guard.phase in ("DUAL_WARNING", "GRACEFUL_EXIT_COUNTDOWN")
                else 0
            )
            results.append(
                {
                    "session_id": sid,
                    "operator": guard.operator or str(koko.get("operator", "")),
                    "asset_id": str(koko.get("asset_id", "")),
                    "zone": guard.zone or str(koko.get("zone", "")),
                    "state": guard.phase,
                    "countdown_seconds": countdown,
                    "frozen": guard.phase == "STEP_UP_FREEZE",
                }
            )
        else:
            results.append(
                {
                    "session_id": sid,
                    "operator": str(koko.get("operator", "")),
                    "asset_id": str(koko.get("asset_id", "")),
                    "zone": str(koko.get("zone", "")),
                    "state": str(koko.get("state", "OBSERVE")),
                    "countdown_seconds": 0,
                    "frozen": False,
                }
            )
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
    await state.audit_service.record_event(
        event_category="sentinel",
        actor=principal.username,
        zone=guard.zone,
        action="EMERGENCY_STOP",
        target=session_id,
        payload={"reason": payload.reason, "confirm_ot_kill": payload.confirm_ot_kill},
    )
    return transition.model_dump()
