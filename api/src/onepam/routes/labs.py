"""Admin Virtual OT Labs & Demo Configuration Control Center API endpoints."""

from __future__ import annotations

from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from onepam.auth.rbac import PrincipalDep, require_permission
from onepam.core.state import StateDep
from onepam.labs.catalog import LabConfigProfile, LabProfileLabEntry
from onepam.labs.controller import (
    LabActionReceipt,
    LabEnvironmentOut,
    LabLiveStatusOut,
    LabProfileLoadReceipt,
    activate_lab,
    apply_lab_preset,
    deactivate_lab,
    delete_lab_profile,
    list_lab_environments,
    list_lab_profiles,
    load_lab_profile,
    probe_lab_status,
    save_lab_profile,
    update_lab_config,
)

router = APIRouter(prefix="/api/v1/admin/labs", tags=["admin-labs"])


class LabCatalogResponse(BaseModel):
    """Combined list of all virtual OT labs and multi-lab demo profiles."""

    labs: list[LabEnvironmentOut]
    profiles: list[LabConfigProfile]


class LabActivateIn(BaseModel):
    """Optional scenario preset when activating a virtual OT lab."""

    preset_id: str | None = Field(default=None, max_length=120)


class LabPamOverridesIn(BaseModel):
    """Partial update payload for a lab's Airlock PAM guardrails."""

    approval_mode: Literal["single_approver", "dual_4eyes"] | None = None
    ttl_minutes: int | None = Field(default=None, ge=5, le=480)
    require_ticket: bool | None = None
    ot_soft_exit: bool | None = None
    read_only_sis: bool | None = None
    malcolm_forwarding_enabled: bool | None = None


class LabConfigUpdateIn(BaseModel):
    """Configuration update payload for process parameters, PAM rules, and endpoint URL."""

    parameters: dict[str, Any] | None = None
    pam_overrides: LabPamOverridesIn | None = None
    endpoint_url: str | None = Field(default=None, max_length=256)


class LabProfileCreateIn(BaseModel):
    """Payload to save current or imported multi-lab configuration snapshot."""

    id: str | None = Field(default=None, max_length=120)
    name: str = Field(min_length=1, max_length=140)
    description: str = Field(default="", max_length=500)
    labs: dict[str, LabProfileLabEntry] | None = None


@router.get(
    "",
    response_model=LabCatalogResponse,
    dependencies=[Depends(require_permission("assets:read"))],
)
async def get_admin_labs(state: StateDep) -> LabCatalogResponse:
    """List all 5 virtual OT labs, live configs, and demo configuration profiles."""
    return LabCatalogResponse(
        labs=list_lab_environments(state),
        profiles=list_lab_profiles(state),
    )


@router.get(
    "/profiles",
    response_model=list[LabConfigProfile],
    dependencies=[Depends(require_permission("assets:read"))],
)
async def get_lab_profiles(state: StateDep) -> list[LabConfigProfile]:
    """List built-in and custom saved multi-lab configuration profiles."""
    return list_lab_profiles(state)


@router.post(
    "/profiles",
    response_model=LabConfigProfile,
    dependencies=[Depends(require_permission("graph:onboard"))],
)
async def create_lab_profile(
    payload: LabProfileCreateIn,
    state: StateDep,
    principal: PrincipalDep,
) -> LabConfigProfile:
    """Save current (or uploaded) multi-lab parameters as a reusable demo profile."""
    try:
        return await save_lab_profile(
            state,
            name=payload.name,
            description=payload.description,
            profile_id=payload.id,
            labs=payload.labs,
            actor=principal.username,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post(
    "/profiles/{profile_id}/load",
    response_model=LabProfileLoadReceipt,
    dependencies=[Depends(require_permission("graph:onboard"))],
)
async def apply_lab_profile(
    profile_id: str,
    state: StateDep,
    principal: PrincipalDep,
) -> LabProfileLoadReceipt:
    """Activate/deactivate and configure all virtual labs from a saved profile."""
    try:
        return await load_lab_profile(state, profile_id, actor=principal.username)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.delete(
    "/profiles/{profile_id}",
    dependencies=[Depends(require_permission("graph:onboard"))],
)
async def remove_lab_profile(
    profile_id: str,
    state: StateDep,
    principal: PrincipalDep,
) -> dict[str, object]:
    """Delete a custom saved multi-lab configuration profile."""
    try:
        deleted = await delete_lab_profile(state, profile_id, actor=principal.username)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if not deleted:
        raise HTTPException(status_code=404, detail=f"Profile '{profile_id}' not found")
    return {"deleted": True, "id": profile_id}


@router.get(
    "/{lab_id}/status",
    response_model=LabLiveStatusOut,
    dependencies=[Depends(require_permission("assets:read"))],
)
async def get_lab_status(lab_id: str, state: StateDep) -> LabLiveStatusOut:
    """Probe live simulator telemetry for one lab (with virtual preview fallback)."""
    try:
        return await probe_lab_status(state, lab_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post(
    "/{lab_id}/activate",
    response_model=LabActionReceipt,
    dependencies=[Depends(require_permission("graph:onboard"))],
)
async def post_activate_lab(
    lab_id: str,
    state: StateDep,
    principal: PrincipalDep,
    payload: LabActivateIn | None = None,
) -> LabActionReceipt:
    """Activate a virtual lab, wire its Airlock assets/graph, and sync initial values."""
    try:
        return await activate_lab(
            state,
            lab_id,
            actor=principal.username,
            preset_id=payload.preset_id if payload else None,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post(
    "/{lab_id}/deactivate",
    response_model=LabActionReceipt,
    dependencies=[Depends(require_permission("graph:onboard"))],
)
async def post_deactivate_lab(
    lab_id: str,
    state: StateDep,
    principal: PrincipalDep,
) -> LabActionReceipt:
    """Deactivate a virtual lab and clean up its Airlock assets and graph edges."""
    try:
        return await deactivate_lab(state, lab_id, actor=principal.username)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.patch(
    "/{lab_id}/config",
    response_model=LabActionReceipt,
    dependencies=[Depends(require_permission("graph:onboard"))],
)
async def patch_lab_config(
    lab_id: str,
    payload: LabConfigUpdateIn,
    state: StateDep,
    principal: PrincipalDep,
) -> LabActionReceipt:
    """Update live process values, PAM guardrails, and endpoint URL for a virtual lab."""
    try:
        pam_dict = (
            payload.pam_overrides.model_dump(exclude_none=True)
            if payload.pam_overrides is not None
            else None
        )
        return await update_lab_config(
            state,
            lab_id,
            actor=principal.username,
            parameters=payload.parameters,
            pam_overrides=pam_dict,
            endpoint_url=payload.endpoint_url,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post(
    "/{lab_id}/preset/{preset_id}",
    response_model=LabActionReceipt,
    dependencies=[Depends(require_permission("graph:onboard"))],
)
async def post_lab_preset(
    lab_id: str,
    preset_id: str,
    state: StateDep,
    principal: PrincipalDep,
) -> LabActionReceipt:
    """Load a curated operational or attack-drill scenario preset onto a virtual lab."""
    try:
        return await apply_lab_preset(state, lab_id, preset_id, actor=principal.username)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
