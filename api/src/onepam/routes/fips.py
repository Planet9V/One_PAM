"""FIPS 140-3 posture inspection and runtime Known-Answer Self-Test endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException

from onepam.auth.rbac import PrincipalDep, require_permission
from onepam.core.fips import (
    FIPSSelfTestOut,
    FIPSStatusOut,
    get_fips_status,
    run_fips_kat_self_test,
)
from onepam.core.kms import KMSRoundtripOut, KMSStatusOut
from onepam.core.state import StateDep

router = APIRouter(prefix="/api/v1/admin", tags=["fips"])


@router.get(
    "/fips/status",
    response_model=FIPSStatusOut,
    dependencies=[Depends(require_permission("assets:read"))],
)
async def fips_status(state: StateDep) -> FIPSStatusOut:
    """Return runtime FIPS 140-3 cryptographic profile and approved algorithm posture."""
    return get_fips_status(fips_mode=bool(state.settings.fips_mode))


@router.post(
    "/fips/self-test",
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


@router.get(
    "/kms/status",
    response_model=KMSStatusOut,
    dependencies=[Depends(require_permission("assets:read"))],
)
async def kms_status_direct(state: StateDep) -> KMSStatusOut:
    """Return external KMS / HSM auto-unseal status."""
    if state.kms_manager is None:
        raise HTTPException(status_code=503, detail="KMSAutoUnsealManager unavailable")
    return state.kms_manager.get_status()


@router.post(
    "/kms/test-roundtrip",
    response_model=KMSRoundtripOut,
    dependencies=[Depends(require_permission("auth:manage"))],
)
async def kms_test_roundtrip_direct(
    state: StateDep,
    principal: PrincipalDep,
) -> KMSRoundtripOut:
    """Run an ephemeral KEK wrap/unwrap verification roundtrip and audit result."""
    if state.kms_manager is None:
        raise HTTPException(status_code=503, detail="KMSAutoUnsealManager unavailable")
    res = await state.kms_manager.test_roundtrip()
    await state.audit_service.record_event(
        event_category="security",
        actor=principal.username,
        zone="corp",
        action="KMS_UNSEAL_ROUNDTRIP_TEST",
        target=res.provider,
        payload={"passed": res.passed, "latency_ms": res.latency_ms},
    )
    return res
