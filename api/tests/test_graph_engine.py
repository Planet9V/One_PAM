"""Unit tests for the NetworkX AccessGraphEngine."""

from __future__ import annotations

from onepam.graph.engine import AccessGraphEngine, build_demo_critical_infra_graph


def test_find_access_paths_and_choke_points() -> None:
    """Verify simple path discovery and centrality choke-point detection."""
    engine = build_demo_critical_infra_graph()
    paths = engine.find_access_paths("usr:elena", "ast:scada-hmi")
    assert paths == [["usr:elena", "jit:scada-win", "gw:ot-airgap", "ast:scada-hmi"]]
    assert engine.find_access_paths("usr:missing", "ast:scada-hmi") == []

    choke_points = engine.compute_choke_points(top_k=3)
    assert len(choke_points) == 3
    choke_ids = {item["id"] for item in choke_points}
    assert "gw:eu-bastion" in choke_ids or "role:sre-jit" in choke_ids


def test_react_flow_serialization_counts_jit_vs_standing() -> None:
    """Confirm React Flow export preserves standing vs. JIT edge metadata."""
    engine = AccessGraphEngine()
    engine.add_entity("u1", "user", "User 1")
    engine.add_entity("r1", "role", "Role 1")
    engine.add_entity("a1", "asset", "Asset 1")
    engine.add_edge("u1", "r1", "member", standing=True)
    engine.add_edge("r1", "a1", "jit", standing=False, requires_mfa=True)

    flow = engine.to_react_flow()
    assert flow["summary"] == {
        "node_count": 3,
        "edge_count": 2,
        "standing_edges": 1,
        "jit_edges": 1,
    }
    assert flow["edges"][1]["animated"] is True
