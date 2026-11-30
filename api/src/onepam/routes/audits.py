"""Tamper-evident hash-chained audits, signed compliance exports, and Prometheus /metrics."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Query
from fastapi.responses import PlainTextResponse

from onepam.audits.compliance import AuditEventRecord, ComplianceFramework
from onepam.auth.rbac import require_permission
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
    dependencies=[Depends(require_permission("audits:export"))],
)
async def export_compliance_bundle(
    state: StateDep,
    framework: Annotated[ComplianceFramework, Query()] = "NIS2",
) -> dict[str, object]:
    """Export an HMAC-SHA256 signed NIS2 / ISO 27001 / SOC 2 compliance evidence bundle."""
    return state.audit_service.export_signed_bundle(framework=framework)


@router.get("/metrics", response_class=PlainTextResponse)
async def prometheus_metrics(state: StateDep) -> str:
    """Expose Prometheus text-format telemetry metrics for Eigenia Airlock."""
    assets_count = len(state.asset_store.list_assets())
    providers_count = len(await state.auth_store.list_providers())
    jit_count = len(state.workflow_store.list_requests())
    audits_count = len(state.audit_service.list_events())
    mcp_count = len(state.mcp_oauth.list_clients())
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
    ]
    return "\n".join(lines) + "\n"
