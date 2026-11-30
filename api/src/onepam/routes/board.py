"""Client onboarding Kanban CRUD endpoints backed by PostgreSQL 18."""

from __future__ import annotations

from fastapi import APIRouter, Depends

from onepam.auth.rbac import require_permission
from onepam.board.catalog import BoardBlueprint, BoardCard
from onepam.core.state import StateDep

router = APIRouter(prefix="/api/v1/board", tags=["board"])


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
    """Create or update an onboarding card in PostgreSQL 18."""
    return await state.board_store.upsert_card(card)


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
