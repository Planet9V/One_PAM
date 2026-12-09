"""Public & authenticated endpoints serving Airlock vertical business sites & artifacts."""

from __future__ import annotations

import httpx
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse

from onepam.auth.rbac import PrincipalDep, require_permission
from onepam.core.logging import get_logger
from onepam.core.state import StateDep
from onepam.solutions.catalog import (
    get_solution_detail,
    list_solution_summaries,
    resolve_solution_artifact,
)
from onepam.solutions.models import (
    SolutionDetailOut,
    SolutionLeadCreateIn,
    SolutionLeadOut,
    SolutionLeadStatusUpdateIn,
    SolutionSummaryOut,
)

_logger = get_logger(__name__)
router = APIRouter(prefix="/api/v1/solutions", tags=["solutions"])


async def _notify_lead_webhook(webhook_url: str, lead: SolutionLeadOut, verify_ssl: bool) -> None:
    """Send an alert webhook for incoming pilot requests with up to 3 attempts."""
    payload = {
        "event": "SOLUTION_DEMO_REQUESTED",
        "lead_id": lead.id,
        "slug": lead.slug,
        "brand_name": lead.brand_name,
        "organization": lead.organization,
        "contact_name": lead.contact_name,
        "email": lead.email,
        "site_count": lead.site_count,
        "text": (
            f"[{lead.brand_name}] Pilot request from {lead.organization} "
            f"({lead.contact_name}, {lead.site_count} sites)"
        ),
    }
    for attempt in range(3):
        try:
            async with httpx.AsyncClient(timeout=4.0, verify=verify_ssl) as client:
                resp = await client.post(webhook_url, json=payload)
                resp.raise_for_status()
            return
        except Exception as exc:  # noqa: BLE001
            _logger.warning(
                f"[onepam-solutions] Lead webhook attempt {attempt + 1}/3 failed: {exc}"
            )


@router.get("", response_model=list[SolutionSummaryOut])
async def list_solutions() -> list[SolutionSummaryOut]:
    """List all supported Eigenia Airlock vertical business variations."""
    return list_solution_summaries()


@router.get(
    "/leads",
    response_model=list[SolutionLeadOut],
    dependencies=[Depends(require_permission("assets:read"))],
)
async def list_solution_leads(state: StateDep) -> list[SolutionLeadOut]:
    """List demo and pilot requests submitted through business sites."""
    return state.solution_lead_store.list_leads() if state.solution_lead_store else []


@router.get("/{slug}", response_model=SolutionDetailOut)
async def get_solution(slug: str) -> SolutionDetailOut:
    """Return full SectorPack-backed specification, economics, and launch artifacts."""
    detail = get_solution_detail(slug)
    if detail is None:
        raise HTTPException(status_code=404, detail=f"Solution '{slug}' not found")
    return detail


@router.get("/{slug}/artifacts/{artifact_key}")
async def download_solution_artifact(slug: str, artifact_key: str) -> FileResponse:
    """Serve an allowlisted vertical launch artifact (PPTX, HTML5 slides, Market Report, PDF)."""
    resolved = resolve_solution_artifact(slug, artifact_key)
    if resolved is None:
        raise HTTPException(
            status_code=404,
            detail=f"Artifact '{artifact_key}' not available for solution '{slug}'",
        )
    path, media_type, filename = resolved
    headers = (
        {"Content-Disposition": f'attachment; filename="{filename}"'}
        if artifact_key.endswith(".pptx")
        else {}
    )
    return FileResponse(path=path, media_type=media_type, headers=headers)


@router.post("/{slug}/leads", response_model=SolutionLeadOut, status_code=201)
async def submit_solution_lead(
    slug: str,
    payload: SolutionLeadCreateIn,
    state: StateDep,
) -> SolutionLeadOut:
    """Capture a public pilot / demo inquiry for a vertical Airlock business site."""
    if state.solution_lead_store is None:
        raise HTTPException(status_code=503, detail="SolutionLeadStore unavailable")
    try:
        lead = await state.solution_lead_store.create_lead(slug, payload)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    await state.audit_service.record_event(
        event_category="gateway",
        actor=payload.email.strip(),
        zone="corp",
        action="SOLUTION_DEMO_REQUESTED",
        target=slug,
        payload={
            "lead_id": lead.id,
            "organization": lead.organization,
            "site_count": lead.site_count,
        },
    )
    webhook_url = (
        state.settings.lead_webhook_url or state.settings.chatops_webhook_url
    ).strip()
    if webhook_url:
        await _notify_lead_webhook(webhook_url, lead, verify_ssl=state.settings.verify_ssl)
    if state.notification_service is not None and state.settings.email_from:
        await state.notification_service.send_email(
            to_email=state.settings.email_from,
            subject=f"New Airlock Pilot Lead: {lead.organization} ({slug})",
            body_text=(
                f"Name: {lead.contact_name}\nEmail: {lead.email}\n"
                f"Organization: {lead.organization}\nSites: {lead.site_count}\n"
                f"Notes: {lead.notes}\n"
            ),
        )
    return lead


@router.patch(
    "/leads/{lead_id}",
    response_model=SolutionLeadOut,
    dependencies=[Depends(require_permission("assets:write"))],
)
async def update_solution_lead_status(
    lead_id: str,
    payload: SolutionLeadStatusUpdateIn,
    state: StateDep,
    principal: PrincipalDep,
) -> SolutionLeadOut:
    """Update admin inbox triage status on a submitted pilot lead."""
    if state.solution_lead_store is None:
        raise HTTPException(status_code=503, detail="SolutionLeadStore unavailable")
    updated = await state.solution_lead_store.update_lead_status(lead_id, payload.status)
    if updated is None:
        raise HTTPException(status_code=404, detail=f"Lead '{lead_id}' not found")
    await state.audit_service.record_event(
        event_category="gateway",
        actor=principal.username,
        zone="corp",
        action="SOLUTION_LEAD_STATUS_UPDATED",
        target=lead_id,
        payload={"status": payload.status, "organization": updated.organization},
    )
    return updated
