"""Application state container and FastAPI dependency accessors for Eigenia Airlock."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends, Request

from onepam.core.config import AirlockSettings
from onepam.graph.engine import AccessGraphEngine
from onepam.search.store import SessionSearchStore


@dataclass
class AirlockState:
    """Shared application state wired during ``create_app`` and lifespan.

    Attributes:
        settings: Validated runtime settings.
        search_store: Pooled PostgreSQL 18 + pgvector session/search store.
        graph_engine: NetworkX privilege access-path engine.
    """

    settings: AirlockSettings
    search_store: SessionSearchStore
    graph_engine: AccessGraphEngine


def get_airlock_state(request: Request) -> AirlockState:
    """Retrieve the shared ``AirlockState`` from FastAPI application state.

    Args:
        request: Incoming FastAPI HTTP request.

    Returns:
        AirlockState: Shared control-plane state instance.
    """
    state: AirlockState = request.app.state.airlock
    return state


StateDep = Annotated[AirlockState, Depends(get_airlock_state)]
