"""System health and deployment metadata endpoints."""

from __future__ import annotations

from fastapi import APIRouter

from onepam import BRAND_NAME, TAGLINE, __version__
from onepam.core.health import check_postgres_health, check_redis_health
from onepam.core.state import StateDep

router = APIRouter(tags=["system"])


@router.get("/api/health")
@router.get("/api/health/", include_in_schema=False)
async def health_check(state: StateDep) -> dict[str, object]:
    """Verify PostgreSQL 18 (``pgvector``, ``ltree``) and Redis readiness."""
    cfg = state.settings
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


@router.get("/api/v1/meta")
async def get_metadata(state: StateDep) -> dict[str, object]:
    """Return single-tenant deployment metadata and supported locales."""
    cfg = state.settings
    return {
        "brand": cfg.brand_name or BRAND_NAME,
        "tagline": cfg.tagline or TAGLINE,
        "tenant_mode": cfg.tenant_mode,
        "organization": cfg.organization_name,
        "locales": list(cfg.supported_locales),
        "auth_enforced": cfg.auth_enforced,
        "version": __version__,
    }
