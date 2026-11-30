"""NetworkX privilege graph, choke-point analysis, What-If Diff, and shadow import endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from onepam.auth.rbac import require_permission
from onepam.core.state import StateDep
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
