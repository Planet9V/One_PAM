"""Single-tenant Sector Pack discovery, gap-assessment inspection, and runtime activation."""

from __future__ import annotations

import json
import re
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from onepam.auth.rbac import require_permission
from onepam.core.logging import get_logger
from onepam.core.state import StateDep
from onepam.graph.sync import publish_graph_invalidation
from onepam.packs.loader import build_sentinel_profile, list_builtin_packs, load_sector_pack
from onepam.packs.schema import SectorPack

_logger = get_logger(__name__)

router = APIRouter(prefix="/api/v1/packs", tags=["sector-packs"])

_ACTIVE_SECTOR_PACK_KEY = "active_sector_pack"
_SAFE_PACK_ID_RE = re.compile(r"^[A-Za-z0-9_-]+$")


async def persist_active_sector_pack(
    pool: Any,
    *,
    pack_id: str,
    pack_file: str = "",
) -> None:
    """Persist the active single-tenant Sector Pack key to PostgreSQL ``pam_runtime_state``."""
    if pool is None:
        return
    try:
        async with pool.acquire() as conn:
            await conn.execute(
                """
                CREATE TABLE IF NOT EXISTS pam_runtime_state (
                    key TEXT PRIMARY KEY,
                    value_json JSONB NOT NULL DEFAULT '{}'::jsonb,
                    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
                );
                """
            )
            await conn.execute(
                """
                INSERT INTO pam_runtime_state (key, value_json, updated_at)
                VALUES ('active_sector_pack', $1::jsonb, now())
                ON CONFLICT (key) DO UPDATE SET
                    value_json = EXCLUDED.value_json,
                    updated_at = now()
                """,
                json.dumps({"pack_id": pack_id, "pack_file": pack_file}),
            )
    except Exception as exc:  # noqa: BLE001
        _logger.warning(f"[onepam-api] Persist active sector pack skipped: {exc}")


async def load_persisted_sector_pack(pool: Any) -> str | None:
    """Load the persisted active Sector Pack ID from ``pam_runtime_state`` if present."""
    if pool is None:
        return None
    try:
        async with pool.acquire() as conn:
            row = await conn.fetchrow(
                "SELECT value_json FROM pam_runtime_state WHERE key = $1",
                _ACTIVE_SECTOR_PACK_KEY,
            )
        if row is None:
            return None
        raw = row["value_json"]
        parsed = json.loads(raw) if isinstance(raw, str) else raw
        if isinstance(parsed, dict):
            pack_id = str(parsed.get("pack_id") or "").strip()
            return pack_id or None
        if isinstance(parsed, str):
            return parsed.strip() or None
    except Exception as exc:  # noqa: BLE001
        _logger.warning(f"[onepam-api] Load persisted sector pack skipped: {exc}")
    return None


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
    if payload.pack_file.strip():
        raise HTTPException(
            status_code=400,
            detail="Custom pack_file paths are prohibited via API",
        )
    clean_pack_id = payload.pack_id.strip()
    if not _SAFE_PACK_ID_RE.fullmatch(clean_pack_id):
        raise HTTPException(status_code=400, detail="Invalid pack_id format")
    try:
        pack = load_sector_pack(clean_pack_id)
    except (ValueError, OSError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    profile = build_sentinel_profile(pack)
    state.active_pack = pack
    state.sentinel_profile = profile
    state.settings.sector_pack = pack.id
    state.settings.ot_zones = list(pack.safe_mode_zones)

    state.asset_store.apply_sector_pack(pack)
    # Persist the pack's zone nodes and baseline assets now, so assets created under
    # them right after activation satisfy the pam_assets -> pam_asset_nodes key.
    await state.asset_store.ensure_schema_and_seed()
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
    pool = (
        getattr(state.board_store, "_pool", None)
        or getattr(state.search_store, "_pool", None)
        or getattr(state.auth_store, "_pool", None)
    )
    await persist_active_sector_pack(pool, pack_id=pack.id, pack_file=payload.pack_file)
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
