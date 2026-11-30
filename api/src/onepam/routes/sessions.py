"""PAM session history listing, ingestion, and transcript detail endpoints."""

from __future__ import annotations

import sys

from fastapi import APIRouter, Depends, HTTPException, Query

from onepam.auth.rbac import require_permission
from onepam.core.state import StateDep
from onepam.search.models import SessionDetailOut, SessionIngestIn, SessionSummaryOut

router = APIRouter(prefix="/api/v1/sessions", tags=["sessions"])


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
        print(f"[onepam-api] Sessions query degraded (PG offline): {exc}", file=sys.stderr)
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
