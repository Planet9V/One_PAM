"""Single-tenant Sector Pack discovery, gap-assessment inspection, and runtime activation."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from onepam.auth.rbac import require_permission
from onepam.core.state import StateDep
from onepam.graph.sync import publish_graph_invalidation
from onepam.packs.loader import build_sentinel_profile, list_builtin_packs, load_sector_pack
from onepam.packs.schema import SectorPack

router = APIRouter(prefix="/api/v1/packs", tags=["sector-packs"])


class PackActivateIn(BaseModel):
    """Payload to activate a bundled or custom JSON Sector Pack."""

    pack_id: str = "electric_coop"
    pack_file: str = ""


@router.get(
    "",
    dependencies=[Depends(require_permission("assets:read"))],
)
async def list_sector_packs(state: StateDep) -> dict[str, object]:
    """List bundled Sector Packs alongside the currently active single-tenant pack."""
    active_id = state.active_pack.id if state.active_pack is not None else "default_ci"
    return {
        "active_pack_id": active_id,
        "packs": list_builtin_packs(),
    }


@router.get(
    "/active",
    response_model=SectorPack,
    dependencies=[Depends(require_permission("assets:read"))],
)
async def get_active_sector_pack(state: StateDep) -> SectorPack:
    """Return the active Sector Pack including equipment protocol gaps and compliance maps."""
    if state.active_pack is not None:
        return state.active_pack
    return load_sector_pack(state.settings.sector_pack, pack_file=state.settings.sector_pack_file)


@router.post(
    "/activate",
    response_model=SectorPack,
    dependencies=[Depends(require_permission("assets:write"))],
)
async def activate_sector_pack(payload: PackActivateIn, state: StateDep) -> SectorPack:
    """Activate a Sector Pack in single-tenant memory, re-seed assets, graph, and Sentinel."""
    try:
        pack = load_sector_pack(payload.pack_id, pack_file=payload.pack_file)
    except (ValueError, OSError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    profile = build_sentinel_profile(pack)
    state.active_pack = pack
    state.sentinel_profile = profile
    state.settings.sector_pack = pack.id
    state.settings.ot_zones = list(pack.safe_mode_zones)

    state.asset_store.apply_sector_pack(pack)
    state.graph_engine.configure_sector_zones(
        high_risk_zones=pack.high_risk_zones,
        approval_zone_prefixes=pack.approval_zone_prefixes,
    )
    state.graph_engine.materialize_from_stores(
        asset_store=state.asset_store,
        vault_store=state.vault_store,
        policy_store=state.policy_store,
        workflow_store=state.workflow_store,
    )
    state.audit_service.attach_compliance_controls(pack.compliance_controls)
    await state.audit_service.record_event(
        event_category="policy",
        actor="operator",
        zone=pack.safe_mode_zones[0],
        action="SECTOR_PACK_ACTIVATED",
        target=pack.id,
        payload={"assets": len(pack.assets), "extra_rules": len(pack.extra_rules)},
    )
    await publish_graph_invalidation(
        state.settings.redis_url, reason=f"sector_pack:{pack.id}"
    )
    return pack
