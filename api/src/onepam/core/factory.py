"""FastAPI application factory and endpoints for Eigenia Airlock."""

from __future__ import annotations

import sys
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from pydantic import BaseModel, Field

from onepam import BRAND_NAME, TAGLINE, __version__
from onepam.board.catalog import BoardBlueprint, build_default_onboarding_board
from onepam.core.config import AirlockSettings, get_settings
from onepam.core.health import check_postgres_health, check_redis_health
from onepam.graph.engine import build_demo_critical_infra_graph
from onepam.search.embedder import Qwen3Embedder
from onepam.search.models import (
    SearchQueryIn,
    SearchResponseOut,
    SearchStatusOut,
    SessionDetailOut,
    SessionIngestIn,
    SessionSummaryOut,
)
from onepam.search.store import SessionSearchStore
from onepam.sentinel.rules import SentinelAssessment, evaluate_command_risk


class SentinelEvaluateRequest(BaseModel):
    """Input payload for Tier-1 Active AI Sentinel command evaluation.

    Attributes:
        command: Terminal command or SQL query to inspect.
        zone: Target infrastructure zone name.
    """

    command: str = Field(min_length=1, max_length=4096)
    zone: str = Field(default="eu-prod", max_length=64)


def create_app(
    settings: AirlockSettings | None = None,
    *,
    search_store: SessionSearchStore | None = None,
) -> FastAPI:
    """Create and configure the Eigenia Airlock FastAPI application.

    Args:
        settings: Optional settings override (primarily for isolated unit tests).
        search_store: Optional injected search store (for isolated unit tests).

    Returns:
        FastAPI: Configured ASGI application with health, metadata, graph, board,
            Sentinel, session history, and Qwen3 search endpoints.
    """
    cfg = settings or get_settings()
    embedder = Qwen3Embedder(
        base_url=cfg.embed_base_url,
        model=cfg.embed_model,
        api_key=cfg.embed_api_key,
        dimensions=cfg.embed_dimensions,
        timeout_seconds=cfg.embed_timeout_seconds,
        query_instruct=cfg.embed_query_instruct,
        verify_ssl=cfg.verify_ssl,
    )
    store = search_store or SessionSearchStore(database_url=cfg.database_url, embedder=embedder)

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        try:
            await store.ensure_schema()
            await store.seed_if_empty(organization=cfg.organization_name)
        except Exception as exc:  # noqa: BLE001
            print(
                f"[onepam-api] Startup search schema/seed skipped: {exc}",
                file=sys.stderr,
            )
        yield

    app = FastAPI(
        title=cfg.brand_name,
        description=cfg.tagline,
        version=__version__,
        lifespan=lifespan,
    )

    app.add_middleware(TrustedHostMiddleware, allowed_hosts=cfg.allowed_hosts)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-Requested-With"],
    )

    graph_engine = build_demo_critical_infra_graph()

    @app.get("/api/health", tags=["system"])
    @app.get("/api/health/", tags=["system"], include_in_schema=False)
    async def health_check() -> dict[str, object]:
        """Verify PostgreSQL 18 (`pgvector`, `ltree`) and Redis readiness."""
        pg = await check_postgres_health(cfg.database_url)
        rd = await check_redis_health(cfg.redis_url)
        overall = bool(pg.get("healthy") and pg.get("pgvector") and rd.get("healthy"))
        return {
            "status": "ok" if overall else "degraded",
            "brand": cfg.brand_name,
            "version": __version__,
            "postgres": pg,
            "redis": rd,
        }

    @app.get("/api/v1/meta", tags=["system"])
    async def get_metadata() -> dict[str, object]:
        """Return single-tenant deployment metadata and supported locales."""
        return {
            "brand": cfg.brand_name or BRAND_NAME,
            "tagline": cfg.tagline or TAGLINE,
            "tenant_mode": cfg.tenant_mode,
            "organization": cfg.organization_name,
            "locales": list(cfg.supported_locales),
            "version": __version__,
        }

    @app.get("/api/v1/graph/topology", tags=["graph"])
    async def get_graph_topology() -> dict[str, object]:
        """Return the NetworkX privilege graph formatted for React Flow plus choke points."""
        flow = graph_engine.to_react_flow()
        flow["choke_points"] = graph_engine.compute_choke_points(top_k=5)
        flow["sample_paths"] = {
            "marco_to_pg": graph_engine.find_access_paths("usr:marco", "ast:pg-core"),
            "elena_to_scada": graph_engine.find_access_paths("usr:elena", "ast:scada-hmi"),
            "mcp_to_k8s": graph_engine.find_access_paths("agt:claude-mcp", "ast:k8s-ctrl"),
        }
        return flow

    @app.post("/api/v1/sentinel/evaluate", response_model=SentinelAssessment, tags=["sentinel"])
    async def evaluate_sentinel(payload: SentinelEvaluateRequest) -> SentinelAssessment:
        """Evaluate a command or SQL statement using the Tier-1 Sentinel classifier."""
        try:
            return evaluate_command_risk(payload.command, zone=payload.zone)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

    @app.get("/api/v1/sentinel/status", tags=["sentinel"])
    async def get_sentinel_status() -> dict[str, object]:
        """Report Active AI Sentinel engine capabilities and intervention modes."""
        return {
            "engine": "Eigenia Airlock Active Sentinel",
            "tier1_rules_active": True,
            "tier2_llm_streaming": "ready_phase_4",
            "intervention_modes": ["OBSERVE", "WARN", "STEP_UP", "AUTO_KILL"],
        }

    @app.get("/api/v1/board/blueprint", response_model=BoardBlueprint, tags=["board"])
    async def get_board_blueprint() -> BoardBlueprint:
        """Return the 5-column client onboarding Kanban blueprint and relationship links."""
        return build_default_onboarding_board(organization=cfg.organization_name)

    @app.get("/api/v1/sessions", response_model=list[SessionSummaryOut], tags=["sessions"])
    async def list_sessions(
        zone: str | None = Query(default=None),
        protocol: str | None = Query(default=None),
        min_risk: int = Query(default=0, ge=0, le=100),
        limit: int = Query(default=25, ge=1, le=100),
    ) -> list[SessionSummaryOut]:
        """List stored PAM sessions ordered chronologically descending."""
        return await store.list_sessions(
            zone=zone,
            protocol=protocol,
            min_risk=min_risk,
            limit=limit,
        )

    @app.post("/api/v1/sessions/ingest", response_model=SessionDetailOut, tags=["sessions"])
    async def ingest_session(payload: SessionIngestIn) -> SessionDetailOut:
        """Score, embed with Qwen3, and persist a full PAM session transcript."""
        return await store.ingest_session(payload)

    @app.get("/api/v1/sessions/{session_id}", response_model=SessionDetailOut, tags=["sessions"])
    async def get_session_detail(session_id: str) -> SessionDetailOut:
        """Retrieve a full PAM session and its chronological event transcript."""
        detail = await store.get_session_detail(session_id)
        if detail is None:
            raise HTTPException(status_code=404, detail="Session not found")
        return detail

    @app.post("/api/v1/search/query", response_model=SearchResponseOut, tags=["search"])
    async def search_records(payload: SearchQueryIn) -> SearchResponseOut:
        """Search all sessions, event transcripts, and catalog docs using Qwen3 + pgvector."""
        return await store.search(payload)

    @app.post("/api/v1/search/reindex", tags=["search"])
    async def reindex_records() -> dict[str, int | str]:
        """Re-embed all sessions, events, and catalog docs using the active Qwen3 model."""
        return await store.reindex_all(organization=cfg.organization_name)

    @app.get("/api/v1/search/status", response_model=SearchStatusOut, tags=["search"])
    async def get_search_status() -> SearchStatusOut:
        """Report Qwen3 pgvector index counts and active embedding configuration."""
        return await store.status()

    return app
