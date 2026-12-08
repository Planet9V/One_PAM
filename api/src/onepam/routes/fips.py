"""FIPS 140-3 posture inspection and runtime Known-Answer Self-Test endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends

from onepam.auth.rbac import PrincipalDep, require_permission
from onepam.core.fips import (
    FIPSSelfTestOut,
    FIPSStatusOut,
    get_fips_status,
    run_fips_kat_self_test,
)
from onepam.core.state import StateDep

router = APIRouter(prefix="/api/v1/admin/fips", tags=["fips"])


@router.get(
    "/status",
    response_model=FIPSStatusOut,
    dependencies=[Depends(require_permission("assets:read"))],
)
async def fips_status(state: StateDep) -> FIPSStatusOut:
    """Return runtime FIPS 140-3 cryptographic profile and approved algorithm posture."""
    return get_fips_status(fips_mode=bool(state.settings.fips_mode))


@router.post(
    "/self-test",
    response_model=FIPSSelfTestOut,
    dependencies=[Depends(require_permission("auth:manage"))],
)
async def fips_self_test(
    state: StateDep,
    principal: PrincipalDep,
) -> FIPSSelfTestOut:
    """Execute on-demand FIPS 140-3 Known-Answer Self-Tests (KAT) and audit result."""
    res = run_fips_kat_self_test(fips_mode=bool(state.settings.fips_mode))
    await state.audit_service.record_event(
        event_category="security",
        actor=principal.username,
        zone="corp",
        action="FIPS_KAT_SELF_TEST",
        target="crypto-module",
        payload={"passed": res.passed, "fips_mode_enabled": res.fips_mode_enabled},
    )
    return res
