"""FastAPI application factory and Phase 0 endpoints for Eigenia Airlock."""

from __future__ import annotations

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from pydantic import BaseModel, Field

from onepam import BRAND_NAME, TAGLINE, __version__
from onepam.core.config import AirlockSettings, get_settings
from onepam.core.health import check_postgres_health, check_redis_health
from onepam.graph.engine import build_demo_critical_infra_graph
from onepam.sentinel.rules import SentinelAssessment, evaluate_command_risk


class SentinelEvaluateRequest(BaseModel):
    """Input payload for Tier-1 Active AI Sentinel command evaluation.

    Attributes:
        command: Terminal command or SQL query to inspect.
        zone: Target infrastructure zone name.
    """

    command: str = Field(min_length=1, max_length=4096)
    zone: str = Field(default="eu-prod", max_length=64)


def create_app(settings: AirlockSettings | None = None) -> FastAPI:
    """Create and configure the Eigenia Airlock FastAPI application.

    Args:
        settings: Optional settings override (primarily for isolated unit tests).

    Returns:
        FastAPI: Configured ASGI application with health, metadata, graph, and
            Sentinel endpoints.
    """
    cfg = settings or get_settings()
    app = FastAPI(
        title=cfg.brand_name,
        description=cfg.tagline,
        version=__version__,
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

    return app
