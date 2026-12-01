"""Tamper-evident hash-chained audits, signed compliance exports, and Prometheus /metrics."""

from __future__ import annotations

import json
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from fastapi.responses import PlainTextResponse

from onepam.audits.compliance import AuditEventRecord, ComplianceFramework
from onepam.auth.rbac import require_permission
from onepam.core.health import check_postgres_health
from onepam.core.state import StateDep

router = APIRouter(tags=["audits-telemetry"])


@router.get(
    "/api/v1/audits/events",
    response_model=list[AuditEventRecord],
    dependencies=[Depends(require_permission("audits:read"))],
)
async def list_audit_events(state: StateDep) -> list[AuditEventRecord]:
    """List hash-chained audit events most-recent first."""
    return state.audit_service.list_events()


@router.get(
    "/api/v1/audits/verify",
    dependencies=[Depends(require_permission("audits:read"))],
)
async def verify_audit_ledger(state: StateDep) -> dict[str, object]:
    """Verify SHA-256 hash chain integrity across all recorded audit events."""
    return state.audit_service.verify_chain()


@router.get(
    "/api/v1/audits/export",
    response_model=None,
    dependencies=[Depends(require_permission("audits:export"))],
)
async def export_compliance_bundle(
    state: StateDep,
    framework: Annotated[ComplianceFramework, Query()] = "NIS2",
    format: str | None = Query(default=None),
) -> dict[str, object] | Response:
    """Export an HMAC-SHA256 signed NIS2 / ISO 27001 / SOC 2 compliance evidence bundle."""
    bundle = state.audit_service.export_signed_bundle(framework=framework)
    if format is None:
        return bundle
    if format == "json":
        return Response(
            content=json.dumps(bundle, indent=2) + "\n",
            media_type="application/json",
            headers={
                "Content-Disposition": 'attachment; filename="airlock-audit-export.json"',
            },
        )
    raise HTTPException(status_code=400, detail="Unsupported export format; use 'json'")


@router.get("/api/v1/audits/cdt-public-key")
async def get_cdt_public_key(state: StateDep) -> dict[str, object]:
    """Return the Ed25519 public PEM used to verify `eigenia.cdt.provenance.v1` batches."""
    shipper = state.telemetry_shipper
    if shipper is None:
        return {"enabled": False, "algorithm": "Ed25519", "public_key_pem": ""}
    return {
        "enabled": bool(state.settings.cdt_provenance_url),
        "algorithm": "Ed25519",
        "schema": "eigenia.cdt.provenance.v1",
        "public_key_pem": shipper.cdt_sink.public_key_pem,
    }


@router.post(
    "/api/v1/audits/cdt-flush",
    dependencies=[Depends(require_permission("audits:export"))],
)
async def flush_cdt_provenance(state: StateDep) -> dict[str, object]:
    """Drain queued telemetry, build a Merkle-signed CDT provenance batch, and flush it."""
    shipper = state.telemetry_shipper
    if shipper is None:
        events = [ev.model_dump() for ev in state.audit_service.list_events()[:25]]
        return {"flushed": False, "event_count": len(events), "batch": None}
    await shipper.drain_once()
    if shipper.cdt_sink.buffer_size() == 0:
        recent = [ev.model_dump() for ev in list(reversed(state.audit_service.list_events()))[-25:]]
        batch = shipper.cdt_sink.build_signed_batch(recent) if recent else None
        return {
            "flushed": True,
            "batches_sent": shipper.cdt_sink.batches_sent,
            "batch": batch,
        }
    await shipper.cdt_sink.flush()
    return {
        "flushed": True,
        "batches_sent": shipper.cdt_sink.batches_sent,
        "batch": shipper.cdt_sink.last_batch,
    }


@router.get("/metrics", response_class=PlainTextResponse)
async def prometheus_metrics(state: StateDep) -> str:
    """Expose Prometheus text-format telemetry metrics for Eigenia Airlock."""
    assets_count = len(state.asset_store.list_assets())
    providers_count = len(await state.auth_store.list_providers())
    jit_count = len(state.workflow_store.list_requests())
    audits_count = len(state.audit_service.list_events())
    mcp_count = len(state.mcp_oauth.list_clients())
    shipper = state.telemetry_shipper
    shipped_total = shipper.shipped_total if shipper is not None else 0
    dropped_total = shipper.dropped_total if shipper is not None else 0
    pg_health = await check_postgres_health(state.settings.database_url, timeout=0.5)
    ha_is_primary = 1 if pg_health.get("ha_role", "primary") == "primary" else 0
    ha_lag_bytes = int(pg_health.get("replication_lag_bytes", 0))
    lines = [
        "# HELP airlock_assets_total Number of managed critical infrastructure assets.",
        "# TYPE airlock_assets_total gauge",
        f"airlock_assets_total {assets_count}",
        "# HELP airlock_identity_providers_total Configured enterprise IdP connectors.",
        "# TYPE airlock_identity_providers_total gauge",
        f"airlock_identity_providers_total {providers_count}",
        "# HELP airlock_jit_requests_total Recorded JIT elevation requests.",
        "# TYPE airlock_jit_requests_total counter",
        f"airlock_jit_requests_total {jit_count}",
        "# HELP airlock_audit_events_total Tamper-evident hash-chained audit events.",
        "# TYPE airlock_audit_events_total counter",
        f"airlock_audit_events_total {audits_count}",
        "# HELP airlock_mcp_clients_total Governed OAuth 2.1 AI agent clients.",
        "# TYPE airlock_mcp_clients_total gauge",
        f"airlock_mcp_clients_total {mcp_count}",
        "# HELP airlock_siem_shipped_total Total telemetry events delivered to SIEM/CDT sinks.",
        "# TYPE airlock_siem_shipped_total counter",
        f"airlock_siem_shipped_total {shipped_total}",
        "# HELP airlock_siem_dropped_total Total failed or dropped SIEM/CDT telemetry events.",
        "# TYPE airlock_siem_dropped_total counter",
        f"airlock_siem_dropped_total {dropped_total}",
        "# HELP airlock_ha_is_primary 1 when active PG18 primary, 0 when standby.",
        "# TYPE airlock_ha_is_primary gauge",
        f"airlock_ha_is_primary {ha_is_primary}",
        "# HELP airlock_ha_replication_lag_bytes PG18 WAL replay lag in bytes.",
        "# TYPE airlock_ha_replication_lag_bytes gauge",
        f"airlock_ha_replication_lag_bytes {ha_lag_bytes}",
    ]
    return "\n".join(lines) + "\n"
