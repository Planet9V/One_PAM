"""NetworkX privilege graph and choke-point analysis endpoints."""

from __future__ import annotations

from fastapi import APIRouter

from onepam.core.state import StateDep

router = APIRouter(prefix="/api/v1/graph", tags=["graph"])


@router.get("/topology")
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
