"""Public & authenticated endpoints serving Airlock vertical business sites & artifacts."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse

from onepam.auth.rbac import require_permission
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
    SolutionSummaryOut,
)

router = APIRouter(prefix="/api/v1/solutions", tags=["solutions"])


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
    return lead
