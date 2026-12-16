"""System health and deployment metadata endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends

from onepam import BRAND_NAME, TAGLINE, __version__
from onepam.auth.rbac import require_permission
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
        "demo_sandbox": bool(cfg.seed_demo_users and not cfg.production_mode),
        "version": __version__,
        "workstation": {
            "background_preset": cfg.ui_background_preset,
            "background_custom_data_url": cfg.ui_background_custom_data_url,
            "glass_alpha": cfg.ui_glass_alpha,
            "glass_blur_px": cfg.ui_glass_blur_px,
            "wireframe_enabled": cfg.ui_wireframe_enabled,
            "parallax_enabled": cfg.ui_parallax_enabled,
        },
    }


@router.get(
    "/api/v1/ha/status",
    dependencies=[Depends(require_permission("assets:read"))],
)
async def ha_status(state: StateDep) -> dict[str, object]:
    """Report active-passive 2-node HA role, WAL replication lag, and standby readiness."""
    pg = await check_postgres_health(state.settings.database_url)
    return {
        "architecture": "active-passive-2-node-vrrp",
        "ha_role": pg.get("ha_role", "primary"),
        "postgres_healthy": bool(pg.get("healthy", False)),
        "replication_lag_bytes": int(pg.get("replication_lag_bytes", 0)),
        "target_rto_seconds": 30,
        "dual_writer_protection": "standby-write-services-stopped",
    }
