"""NetworkX privilege graph, choke-point analysis, What-If Diff, and shadow import endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from onepam.auth.rbac import PrincipalDep, require_permission
from onepam.core.state import StateDep
from onepam.graph.onboarding_wizard import (
    AccessOnboardingDraft,
    AccessOnboardingRecommendIn,
    AccessOnboardingRecommendOut,
    OnboardingBlueprintOut,
    ProvisionAccessPathOut,
    TestAccessPathIn,
    TestAccessPathOut,
    delete_onboarding_blueprint,
    list_onboarding_blueprints,
    provision_access_path,
    recommend_access_onboarding,
    test_access_path,
)
from onepam.graph.seed_packs import (
    SeedPackApplyOut,
    SeedPackRemoveOut,
    SeedPackSummaryOut,
    apply_onboarding_seed_pack,
    list_onboarding_seed_packs,
    remove_onboarding_seed_pack,
)
from onepam.graph.sync import publish_graph_invalidation

router = APIRouter(prefix="/api/v1/graph", tags=["graph"])


class WhatIfPolicyDiffIn(BaseModel):
    """Input payload simulating edge additions/removals against the live privilege graph."""

    add_edges: list[tuple[str, str, str]] = Field(default_factory=list)
    remove_edges: list[tuple[str, str]] = Field(default_factory=list)


class EdgePairIn(BaseModel):
    """Identifies a specific privilege edge in the graph."""

    source: str
    target: str


class ShadowImportIn(BaseModel):
    """Read-only AD/K8s/Cloud shadow-path ingestion payload."""

    provider: str = "azure-ad"
    records: list[dict[str, str]] = Field(default_factory=list)


@router.get(
    "/topology",
    dependencies=[Depends(require_permission("graph:read"))],
)
async def get_graph_topology(state: StateDep) -> dict[str, object]:
    """Return the NetworkX privilege graph formatted for React Flow plus choke points."""
    engine = state.graph_engine
    flow = engine.to_react_flow()
    flow["choke_points"] = engine.compute_choke_points(top_k=5)
    flow["sample_paths"] = {
        "marco_to_pg": engine.find_access_paths("usr:marco", "ast:pg-core"),
        "elena_to_scada": engine.find_access_paths("usr:elena", "ast:scada-hmi"),
        "mcp_to_k8s": engine.find_access_paths("agt:claude-mcp", "ast:k8s-ctrl"),
    }
    return flow


@router.post(
    "/what-if",
    dependencies=[Depends(require_permission("graph:read"))],
)
async def simulate_what_if(
    payload: WhatIfPolicyDiffIn,
    state: StateDep,
) -> dict[str, object]:
    """Simulate policy mutations without altering the committed privilege graph."""
    return state.graph_engine.simulate_policy_diff(
        add_edges=payload.add_edges,
        remove_edges=payload.remove_edges,
    )


@router.post(
    "/convert-jit",
    dependencies=[Depends(require_permission("graph:write"))],
)
async def convert_standing_to_jit(
    payload: EdgePairIn,
    state: StateDep,
) -> dict[str, object]:
    """Convert a standing privilege edge into MFA+approval-gated JIT and notify workers."""
    ok = state.graph_engine.convert_edge_to_jit(payload.source, payload.target)
    if not ok:
        raise HTTPException(status_code=404, detail="Privilege edge not found")
    await publish_graph_invalidation(
        state.settings.redis_url,
        reason=f"convert_jit:{payload.source}->{payload.target}",
    )
    return {"converted": True, "source": payload.source, "target": payload.target}


@router.post(
    "/import-shadow",
    dependencies=[Depends(require_permission("graph:write"))],
)
async def import_shadow_paths(
    payload: ShadowImportIn,
    state: StateDep,
) -> dict[str, int | str]:
    """Import read-only cloud/AD shadow privilege paths for blast-radius visibility."""
    count = state.graph_engine.import_shadow_paths(payload.provider, payload.records)
    return {"provider": payload.provider, "edges_imported": count}


@router.post(
    "/onboarding/recommend",
    response_model=AccessOnboardingRecommendOut,
    dependencies=[Depends(require_permission("graph:read"))],
)
async def recommend_graph_onboarding(
    payload: AccessOnboardingRecommendIn,
    state: StateDep,
) -> AccessOnboardingRecommendOut:
    """Inspect live asset/vault/policy/workflow gaps and propose a guarded onboarding draft."""
    return await recommend_access_onboarding(state, payload)


@router.post(
    "/onboarding/provision",
    response_model=ProvisionAccessPathOut,
    dependencies=[Depends(require_permission("graph:onboard"))],
)
async def provision_graph_onboarding(
    payload: AccessOnboardingDraft,
    state: StateDep,
    principal: PrincipalDep,
) -> ProvisionAccessPathOut:
    """Provision real assets, vault credentials, 6 policy ACLs, 4-stage workflow, and JIT edges."""
    return await provision_access_path(state, payload, actor=principal.username)


@router.post(
    "/onboarding/test",
    response_model=TestAccessPathOut,
    dependencies=[Depends(require_permission("graph:read"))],
)
async def test_graph_onboarding(
    payload: TestAccessPathIn,
    state: StateDep,
    principal: PrincipalDep,
) -> TestAccessPathOut:
    """Execute the live 6-gate end-to-end production readiness test for an asset."""
    return await test_access_path(state, payload, actor=principal.username)


@router.get(
    "/onboarding/blueprints",
    response_model=list[OnboardingBlueprintOut],
    dependencies=[Depends(require_permission("graph:read"))],
)
async def list_graph_onboarding_blueprints(state: StateDep) -> list[OnboardingBlueprintOut]:
    """List saved repeatable access-onboarding blueprints."""
    return list_onboarding_blueprints(state)


@router.delete(
    "/onboarding/blueprints/{blueprint_id}",
    dependencies=[Depends(require_permission("graph:onboard"))],
)
async def remove_graph_onboarding_blueprint(
    blueprint_id: str,
    state: StateDep,
) -> dict[str, object]:
    """Remove a saved repeatable access-onboarding blueprint."""
    deleted = await delete_onboarding_blueprint(state, blueprint_id)
    if not deleted:
        raise HTTPException(status_code=404, detail=f"Blueprint '{blueprint_id}' not found")
    return {"deleted": True, "id": blueprint_id}


@router.get(
    "/onboarding/seed-packs",
    response_model=list[SeedPackSummaryOut],
    dependencies=[Depends(require_permission("graph:read"))],
)
async def get_graph_seed_packs(state: StateDep) -> list[SeedPackSummaryOut]:
    """List optional `/graph` virtual-plant and forensics seed packs."""
    return list_onboarding_seed_packs(state)


@router.post(
    "/onboarding/seed-packs/{pack_id}",
    response_model=SeedPackApplyOut,
    dependencies=[Depends(require_permission("graph:onboard"))],
)
async def install_graph_seed_pack(
    pack_id: str,
    state: StateDep,
    principal: PrincipalDep,
) -> SeedPackApplyOut:
    """Install a pre-wired `/graph` lab zone, Vault creds, ACLs, and repeatable blueprints."""
    try:
        return await apply_onboarding_seed_pack(state, pack_id, actor=principal.username)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=f"Seed pack '{pack_id}' not found") from exc


@router.delete(
    "/onboarding/seed-packs/{pack_id}",
    response_model=SeedPackRemoveOut,
    dependencies=[Depends(require_permission("graph:onboard"))],
)
async def uninstall_graph_seed_pack(
    pack_id: str,
    state: StateDep,
    principal: PrincipalDep,
) -> SeedPackRemoveOut:
    """Deactivate and remove an installed `/graph` virtual lab seed pack."""
    try:
        return await remove_onboarding_seed_pack(state, pack_id, actor=principal.username)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=f"Seed pack '{pack_id}' not found") from exc
