"""Client onboarding Kanban CRUD endpoints backed by PostgreSQL 18."""

from __future__ import annotations

from fastapi import APIRouter, Depends

from onepam.assets.store import AssetOut
from onepam.auth.rbac import require_permission
from onepam.board.catalog import BoardBlueprint, BoardCard
from onepam.board.store import BoardStore
from onepam.core.state import StateDep
from onepam.graph.sync import publish_graph_invalidation

router = APIRouter(prefix="/api/v1/board", tags=["board"])


async def spawn_sentinel_incident_card(
    board_store: BoardStore,
    *,
    session_id: str,
    command: str,
    zone: str,
    risk_score: int,
) -> BoardCard:
    """Create a Kanban incident card on Sentinel column when AUTO_KILL triggers."""
    card = BoardCard(
        id=f"incident-{session_id[:16]}",
        column="sentinel",
        title=f"Sentinel AUTO_KILL ({session_id})",
        subtitle=f"Risk {risk_score}/100 · {command[:48]}",
        zone=zone,
        protocol="SSH/Sentinel",
        auth_mode="AUTO_KILL Enforced",
        sentinel_policy="AUTO_KILL",
        status="active",
        tags=["incident", "auto-kill", zone],
        notes=f"Auto-generated from live Sentinel enforcement on command: {command[:160]}",
    )
    await board_store.upsert_card(card)
    return card


@router.get(
    "/blueprint",
    response_model=BoardBlueprint,
    dependencies=[Depends(require_permission("board:read"))],
)
async def get_board_blueprint(state: StateDep) -> BoardBlueprint:
    """Return the persisted 5-column client onboarding Kanban blueprint."""
    return state.board_store.get_blueprint()


@router.post(
    "/cards",
    response_model=BoardBlueprint,
    dependencies=[Depends(require_permission("board:write"))],
)
async def upsert_board_card(card: BoardCard, state: StateDep) -> BoardBlueprint:
    """Create or update an onboarding card in PG18 with bidirectional asset/graph sync."""
    blueprint = await state.board_store.upsert_card(card)
    if card.column == "assets" and card.status in {"active", "configured"}:
        asset_id = card.graph_node_id or f"ast:{card.id}"
        if state.asset_store.get_asset(asset_id) is None:
            node_id = "node-ot-scada" if card.zone == "ot-scada" else "node-eu-prod"
            await state.asset_store.create_asset(
                AssetOut(
                    id=asset_id,
                    node_id=node_id,
                    name=card.title,
                    address=f"{card.id}.airlock.internal",
                    zone=card.zone,
                    gateway="koko-eu-bastion",
                    protocols=[card.protocol],
                    platform="Linux",
                    criticality=90 if card.zone == "ot-scada" else 75,
                )
            )
        state.graph_engine.materialize_from_stores(
            asset_store=state.asset_store,
            vault_store=state.vault_store,
            policy_store=state.policy_store,
            workflow_store=state.workflow_store,
        )
        await publish_graph_invalidation(
            state.settings.redis_url, reason=f"board_asset_sync:{asset_id}"
        )
    return blueprint


@router.delete(
    "/cards/{card_id}",
    response_model=BoardBlueprint,
    dependencies=[Depends(require_permission("board:write"))],
)
async def delete_board_card(card_id: str, state: StateDep) -> BoardBlueprint:
    """Delete an onboarding card from PostgreSQL 18."""
    return await state.board_store.delete_card(card_id)


@router.post(
    "/reset",
    response_model=BoardBlueprint,
    dependencies=[Depends(require_permission("board:write"))],
)
async def reset_board_defaults(state: StateDep) -> BoardBlueprint:
    """Restore clean-room default Kanban cards and relationship links."""
    return await state.board_store.reset_defaults()
