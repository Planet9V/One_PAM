"""Visual approval workflow builder, JIT requests, and ChatOps webhook endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException

from onepam.auth.rbac import require_permission
from onepam.core.state import StateDep
from onepam.workflows.models import JITDecisionIn, JITRequestIn, JITRequestOut, WorkflowDefinition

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
async def create_jit_request(payload: JITRequestIn, state: StateDep) -> JITRequestOut:
    """Submit a time-boxed privileged elevation request."""
    try:
        return await state.workflow_store.submit_request_async(payload)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post(
    "/jit/requests/{request_id}/decide",
    response_model=JITRequestOut,
    dependencies=[Depends(require_permission("jit:decide"))],
)
async def decide_jit_request(
    request_id: str,
    payload: JITDecisionIn,
    state: StateDep,
) -> JITRequestOut:
    """Apply an approval (handling dual-control 4-eyes), denial, or instant revocation."""
    try:
        return await state.workflow_store.decide_request_async(request_id, payload)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
