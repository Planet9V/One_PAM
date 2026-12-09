"""FastAPI routes for the toggleable Option D Airlock Concierge Crew."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request

from onepam.auth.rbac import PrincipalDep, has_permission, require_permission
from onepam.concierge.models import (
    SPECIALISTS,
    ConciergeActionOut,
    ConciergeMessageIn,
    ConciergeStatusOut,
    ConciergeThreadCreateIn,
    ConciergeThreadDetailOut,
    ConciergeThreadOut,
    ConciergeTurnOut,
)
from onepam.concierge.tools import check_tool_permission, execute_confirmed_action
from onepam.core.state import StateDep
from onepam.workflows.service import resolve_public_base_url

router = APIRouter(prefix="/api/v1/concierge", tags=["concierge"])


def _require_concierge_ready(state: StateDep) -> None:
    if state.concierge_store is None or state.concierge_orchestrator is None:
        raise HTTPException(status_code=503, detail="Concierge service not initialized")


def _assert_thread_access(thread: ConciergeThreadOut, principal: PrincipalDep) -> None:
    if principal.role == "SystemAdmin" or thread.username == principal.username:
        return
    raise HTTPException(status_code=403, detail="Cannot access another user's Concierge thread")


@router.get(
    "/status",
    response_model=ConciergeStatusOut,
    dependencies=[Depends(require_permission("concierge:use"))],
)
async def concierge_status(state: StateDep) -> ConciergeStatusOut:
    """Return whether Airlock Concierge is enabled and which LLM provider backs it."""
    cfg = state.settings
    return ConciergeStatusOut(
        enabled=bool(cfg.ai_concierge_enabled),
        provider=cfg.llm_provider,
        model=cfg.llm_model,
        specialists=SPECIALISTS,
    )


@router.get(
    "/threads",
    response_model=list[ConciergeThreadOut],
    dependencies=[Depends(require_permission("concierge:use"))],
)
async def list_threads(state: StateDep, principal: PrincipalDep) -> list[ConciergeThreadOut]:
    """List Concierge threads owned by the authenticated user (or all for SystemAdmin)."""
    _require_concierge_ready(state)
    assert state.concierge_store is not None
    return await state.concierge_store.list_threads(
        username=principal.username,
        include_all=principal.role == "SystemAdmin",
    )


@router.post(
    "/threads",
    response_model=ConciergeThreadOut,
    dependencies=[Depends(require_permission("concierge:use"))],
)
async def create_thread(
    payload: ConciergeThreadCreateIn,
    state: StateDep,
    principal: PrincipalDep,
) -> ConciergeThreadOut:
    """Open a new multi-session Concierge conversation thread."""
    _require_concierge_ready(state)
    assert state.concierge_store is not None
    return await state.concierge_store.create_thread(
        username=principal.username,
        role=principal.role,
        specialist=payload.specialist,
        title=payload.title,
    )


@router.get(
    "/threads/{thread_id}",
    response_model=ConciergeThreadDetailOut,
    dependencies=[Depends(require_permission("concierge:use"))],
)
async def get_thread_detail(
    thread_id: str,
    state: StateDep,
    principal: PrincipalDep,
) -> ConciergeThreadDetailOut:
    """Return full thread history and confirmation action cards."""
    _require_concierge_ready(state)
    assert state.concierge_store is not None
    thread = await state.concierge_store.get_thread(thread_id)
    if thread is None:
        raise HTTPException(status_code=404, detail=f"Thread '{thread_id}' not found")
    _assert_thread_access(thread, principal)
    messages = await state.concierge_store.list_messages(thread_id)
    actions = await state.concierge_store.list_actions(thread_id)
    return ConciergeThreadDetailOut(thread=thread, messages=messages, actions=actions)


@router.delete(
    "/threads/{thread_id}",
    dependencies=[Depends(require_permission("concierge:use"))],
)
async def delete_thread(
    thread_id: str,
    state: StateDep,
    principal: PrincipalDep,
) -> dict[str, object]:
    """Close and delete a Concierge conversation thread."""
    _require_concierge_ready(state)
    assert state.concierge_store is not None
    thread = await state.concierge_store.get_thread(thread_id)
    if thread is None:
        raise HTTPException(status_code=404, detail=f"Thread '{thread_id}' not found")
    _assert_thread_access(thread, principal)
    deleted = await state.concierge_store.delete_thread(thread_id)
    return {"deleted": deleted, "thread_id": thread_id}


@router.post(
    "/threads/{thread_id}/messages",
    response_model=ConciergeTurnOut,
    dependencies=[Depends(require_permission("concierge:use"))],
)
async def post_message(
    thread_id: str,
    payload: ConciergeMessageIn,
    state: StateDep,
    principal: PrincipalDep,
) -> ConciergeTurnOut:
    """Send a user prompt into a Concierge thread when agentic mode is enabled."""
    if not state.settings.ai_concierge_enabled:
        raise HTTPException(
            status_code=503,
            detail="Airlock Concierge is currently disabled in Admin Settings",
        )
    _require_concierge_ready(state)
    assert state.concierge_store is not None
    assert state.concierge_orchestrator is not None
    thread = await state.concierge_store.get_thread(thread_id)
    if thread is None:
        raise HTTPException(status_code=404, detail=f"Thread '{thread_id}' not found")
    _assert_thread_access(thread, principal)
    return await state.concierge_orchestrator.handle_turn(
        state=state,
        principal=principal,
        thread=thread,
        content=payload.content,
    )


@router.post(
    "/actions/{action_id}/confirm",
    response_model=ConciergeActionOut,
    dependencies=[Depends(require_permission("concierge:use"))],
)
async def confirm_action(
    action_id: str,
    request: Request,
    state: StateDep,
    principal: PrincipalDep,
) -> ConciergeActionOut:
    """Confirm and execute a staged Concierge mutation under strict caller RBAC."""
    _require_concierge_ready(state)
    assert state.concierge_store is not None
    action = await state.concierge_store.get_action(action_id)
    if action is None:
        raise HTTPException(status_code=404, detail=f"Action '{action_id}' not found")

    if (
        principal.role != "SystemAdmin"
        and action.username != principal.username
        and not has_permission(principal.role, "jit:decide", zones=principal.zones)
    ):
        raise HTTPException(status_code=403, detail="Cannot confirm another user's staged action")

    if action.status != "pending_confirmation":
        raise HTTPException(status_code=409, detail=f"Action already resolved ({action.status})")

    try:
        target_zone = str((action.args or {}).get("zone") or "") or None
        check_tool_permission(principal, action.tool_name, target_zone)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    try:
        result = await execute_confirmed_action(
            state,
            principal,
            action,
            public_base_url=resolve_public_base_url(state, request),
        )
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except KeyError as exc:
        await state.concierge_store.resolve_action(
            action_id,
            status="failed",
            result={"error": str(exc)},
        )
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:  # noqa: BLE001
        await state.concierge_store.resolve_action(
            action_id,
            status="failed",
            result={"error": str(exc)},
        )
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    updated = await state.concierge_store.resolve_action(
        action_id,
        status="executed",
        result=result,
    )
    assert updated is not None
    await state.concierge_store.append_message(
        thread_id=action.thread_id,
        sender="system",
        content=f"Executed {action.title} ({action.tool_name}).",
    )
    return updated


@router.post(
    "/actions/{action_id}/reject",
    response_model=ConciergeActionOut,
    dependencies=[Depends(require_permission("concierge:use"))],
)
async def reject_action(
    action_id: str,
    state: StateDep,
    principal: PrincipalDep,
) -> ConciergeActionOut:
    """Cancel a staged Concierge mutation action without executing it."""
    _require_concierge_ready(state)
    assert state.concierge_store is not None
    action = await state.concierge_store.get_action(action_id)
    if action is None:
        raise HTTPException(status_code=404, detail=f"Action '{action_id}' not found")
    if principal.role != "SystemAdmin" and action.username != principal.username:
        raise HTTPException(status_code=403, detail="Cannot cancel another user's staged action")
    if action.status != "pending_confirmation":
        raise HTTPException(status_code=409, detail=f"Action already resolved ({action.status})")

    updated = await state.concierge_store.resolve_action(
        action_id,
        status="rejected",
        result={"rejected_by": principal.username},
    )
    assert updated is not None
    return updated
