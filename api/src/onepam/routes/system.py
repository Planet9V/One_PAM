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


@router.get("/api/v1/capabilities")
async def get_capabilities(state: StateDep) -> dict[str, object]:
    """Return a machine-readable manifest of Eigenia Airlock platform capabilities."""
    cfg = state.settings
    return {
        "brand": cfg.brand_name or BRAND_NAME,
        "version": __version__,
        "license": "MPL-2.0",
        "docs": {
            "swagger_ui": "/docs",
            "redoc": "/redoc",
            "openapi_json": "/openapi.json",
            "capabilities_reference": "CAPABILITIES.md",
            "wiki_home": "wiki/Home.md",
        },
        "capabilities": {
            "itil_process_builder": {
                "enabled": True,
                "categories": [
                    "initiation",
                    "approval",
                    "window",
                    "delivery",
                    "target",
                    "provisioning",
                    "notification",
                    "closeout",
                ],
                "features": [
                    "drawio_fullbleed_canvas",
                    "deterministic_policy_compiler",
                    "save_time_cycle_rejection",
                    "multi_stage_approval_groups",
                    "criticality_branching",
                    "overdue_approval_escalation",
                    "six_gate_fail_closed_precheck",
                    "delivery_outbox_with_pin_redaction",
                    "watch_live_node_telemetry",
                    "merkle_sealed_closeout",
                ],
                "approval_groups": ["ot-lead", "facility-manager", "ot-security"],
            },
            "bundled_vendor_airlock": {
                "enabled": True,
                "single_pin_multi_asset": True,
                "access_modes": [
                    "read_only",
                    "guarded_l7",
                    "interactive",
                    "recorded_ssh",
                    "supervised_rdp",
                ],
                "sentinel_modes": ["observe", "soft_freeze", "block"],
            },
            "ot_and_it_gateways": {
                "layer7_ot_protocols": ["Modbus TCP", "DNP3", "OPC-UA", "IEC 61850"],
                "interactive_protocols": [
                    "SSH/SFTP (AV/CDR)",
                    "HTML5 Guacamole RDP/VNC",
                    "RFC 2217 Serial/Telnet",
                    "SSRF-Guarded HTTPS OT Proxy",
                    "Masked Historian SQL",
                    "Native PostgreSQL & MSSQL Wire Proxy",
                    "Outbound airlock-edge TLS/443 Tunnel",
                ],
            },
            "ai_and_concierge": {
                "concierge_enabled": bool(cfg.ai_concierge_enabled),
                "supported_providers": [
                    "gemini",
                    "openrouter",
                    "deepseek",
                    "openai",
                    "anthropic",
                    "azure_openai",
                    "ollama",
                    "vllm",
                    "lmstudio",
                ],
                "sentinel_tiers": [
                    "T1 command de-obfuscator",
                    "T2 pgvector MITRE ICS semantic guard",
                    "T3 multi-step sequence monitor + OT Soft-Freeze",
                ],
            },
            "operations_ux": {
                "collection_views": ["kanban", "cards", "list", "small_icons", "large_icons"],
                "virtual_ot_labs": [
                    "energy_ems",
                    "water_wtp",
                    "transit_rail",
                    "manufacturing_chemical",
                    "valley_electric_coop",
                ],
                "malcolm_soc_ready": True,
            },
            "security_and_compliance": {
                "rbac_roles": [
                    "SystemAdmin",
                    "Operator",
                    "Approver",
                    "Dispatcher",
                    "TechSupport",
                    "Executive",
                    "SecurityAuditor",
                    "VendorGuest",
                    "ReadOnly",
                ],
                "frameworks": [
                    "NERC CIP",
                    "IEC 62443",
                    "AWIA/EPA",
                    "NIS2",
                    "ISO 27001",
                    "SOC 2",
                ],
                "fips_mode": bool(cfg.fips_mode),
                "hash_chained_audit_ledger": True,
                "scim_v2_killswitch": True,
            },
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
