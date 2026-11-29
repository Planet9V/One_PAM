"""Qwen3 + pgvector hybrid RRF search and reindex endpoints."""

from __future__ import annotations

from fastapi import APIRouter

from onepam.core.state import StateDep
from onepam.search.models import SearchQueryIn, SearchResponseOut, SearchStatusOut

router = APIRouter(prefix="/api/v1/search", tags=["search"])


@router.post("/query", response_model=SearchResponseOut)
async def search_records(
    payload: SearchQueryIn,
    state: StateDep,
) -> SearchResponseOut:
    """Search all sessions, event transcripts, and catalog docs using Qwen3 + RRF."""
    return await state.search_store.search(payload)


@router.post("/reindex")
async def reindex_records(state: StateDep) -> dict[str, int | str]:
    """Re-embed all sessions, events, and catalog docs using the active Qwen3 model."""
    return await state.search_store.reindex_all(organization=state.settings.organization_name)


@router.get("/status", response_model=SearchStatusOut)
async def get_search_status(state: StateDep) -> SearchStatusOut:
    """Report Qwen3 pgvector index counts and active embedding configuration."""
    return await state.search_store.status()
