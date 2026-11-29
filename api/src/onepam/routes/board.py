"""Client onboarding Kanban blueprint endpoints."""

from __future__ import annotations

from fastapi import APIRouter

from onepam.board.catalog import BoardBlueprint, build_default_onboarding_board
from onepam.core.state import StateDep

router = APIRouter(prefix="/api/v1/board", tags=["board"])


@router.get("/blueprint", response_model=BoardBlueprint)
async def get_board_blueprint(state: StateDep) -> BoardBlueprint:
    """Return the 5-column client onboarding Kanban blueprint and relationship links."""
    return build_default_onboarding_board(organization=state.settings.organization_name)
