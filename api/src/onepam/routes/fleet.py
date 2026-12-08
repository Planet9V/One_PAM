"""REST endpoints for the G&T Co-op / MSSP Multi-Node Fleet Dashboard."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException

from onepam.auth.rbac import PrincipalDep, require_permission
from onepam.core.state import StateDep
from onepam.fleet.models import FleetNodeCreateIn, FleetNodeOut, FleetSummaryOut

router = APIRouter(prefix="/api/v1/fleet", tags=["fleet"])


def _extra_ca_pems(state: StateDep) -> list[str]:
    if state.runtime_settings is None:
        return []
    return [c.pem_bundle for c in state.runtime_settings.list_ca_certs() if c.enabled]


@router.get(
    "/summary",
    response_model=FleetSummaryOut,
    dependencies=[Depends(require_permission("assets:read"))],
)
async def get_fleet_summary(state: StateDep) -> FleetSummaryOut:
    """Return aggregate health, session, edge, and FIPS compliance summary across all sites."""
    if state.fleet_store is None:
        return FleetSummaryOut(
            total_nodes=0,
            healthy_nodes=0,
            degraded_nodes=0,
            unreachable_nodes=0,
            fips_compliant_nodes=0,
            total_active_sessions=0,
            total_edge_nodes_online=0,
            nodes=[],
        )
    return state.fleet_store.summary()


@router.get(
    "/nodes",
    response_model=list[FleetNodeOut],
    dependencies=[Depends(require_permission("assets:read"))],
)
async def list_fleet_nodes(state: StateDep) -> list[FleetNodeOut]:
    """List registered single-tenant Airlock member sites."""
    return state.fleet_store.list_nodes() if state.fleet_store is not None else []


@router.post(
    "/nodes",
    response_model=FleetNodeOut,
    dependencies=[Depends(require_permission("assets:write"))],
)
async def register_fleet_node(
    payload: FleetNodeCreateIn,
    state: StateDep,
    principal: PrincipalDep,
) -> FleetNodeOut:
    """Register a managed single-tenant Airlock site into the G&T/MSSP fleet view."""
    if state.fleet_store is None:
        raise HTTPException(status_code=503, detail="FleetStore unavailable")
    try:
        node = await state.fleet_store.register_node(payload)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    await state.audit_service.record_event(
        event_category="gateway",
        actor=principal.username,
        zone="corp",
        action="FLEET_NODE_REGISTERED",
        target=node.id,
        payload={"name": node.name, "region": node.region, "base_url": node.base_url},
    )
    return node


@router.delete(
    "/nodes/{node_id}",
    dependencies=[Depends(require_permission("assets:write"))],
)
async def delete_fleet_node(
    node_id: str,
    state: StateDep,
    principal: PrincipalDep,
) -> dict[str, object]:
    """Unregister a member site from the fleet dashboard."""
    if state.fleet_store is None:
        raise HTTPException(status_code=503, detail="FleetStore unavailable")
    deleted = await state.fleet_store.delete_node(node_id)
    if not deleted:
        raise HTTPException(status_code=404, detail=f"Fleet node '{node_id}' not found")
    await state.audit_service.record_event(
        event_category="gateway",
        actor=principal.username,
        zone="corp",
        action="FLEET_NODE_DELETED",
        target=node_id,
        payload={},
    )
    return {"deleted": True, "id": node_id}


@router.post(
    "/nodes/{node_id}/poll",
    response_model=FleetNodeOut,
    dependencies=[Depends(require_permission("assets:read"))],
)
async def poll_fleet_node(node_id: str, state: StateDep) -> FleetNodeOut:
    """Poll one fleet member site for live health, version, and FIPS telemetry."""
    if state.fleet_store is None:
        raise HTTPException(status_code=503, detail="FleetStore unavailable")
    try:
        return await state.fleet_store.poll_node(node_id, extra_ca_pems=_extra_ca_pems(state))
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post(
    "/poll-all",
    response_model=FleetSummaryOut,
    dependencies=[Depends(require_permission("assets:read"))],
)
async def poll_all_fleet_nodes(state: StateDep) -> FleetSummaryOut:
    """Refresh live telemetry across every registered single-tenant Airlock instance."""
    if state.fleet_store is None:
        raise HTTPException(status_code=503, detail="FleetStore unavailable")
    return await state.fleet_store.poll_all(extra_ca_pems=_extra_ca_pems(state))
