"""Integration tests for the Eigenia Airlock FastAPI application."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from onepam.core.config import AirlockSettings
from onepam.core.factory import create_app


def _make_client() -> TestClient:
    """Create a TestClient with explicit testserver host allowlist."""
    settings = AirlockSettings(allowed_hosts=["testserver", "localhost", "127.0.0.1"])
    return TestClient(create_app(settings=settings))


def test_meta_and_graph_and_sentinel_endpoints() -> None:
    """Verify metadata, NetworkX topology, and Sentinel evaluation endpoints."""
    client = _make_client()

    meta = client.get("/api/v1/meta")
    assert meta.status_code == 200
    assert meta.json()["brand"] == "Eigenia Airlock"
    assert meta.json()["tenant_mode"] == "single"
    assert meta.json()["locales"] == ["en", "nl", "de", "fr", "it", "es"]

    topo = client.get("/api/v1/graph/topology")
    assert topo.status_code == 200
    body = topo.json()
    assert len(body["nodes"]) == 10
    assert len(body["choke_points"]) >= 1
    assert len(body["sample_paths"]["elena_to_scada"]) == 1

    ev = client.post(
        "/api/v1/sentinel/evaluate",
        json={"command": "rm -rf /", "zone": "ot-scada"},
    )
    assert ev.status_code == 200
    assert ev.json()["recommended_action"] == "AUTO_KILL"

    status = client.get("/api/v1/sentinel/status")
    assert status.status_code == 200
    assert "AUTO_KILL" in status.json()["intervention_modes"]


def test_health_endpoint_aggregates_postgres_and_redis() -> None:
    """Verify /api/health/ returns ok only when Postgres, pgvector, and Redis pass."""
    client = _make_client()
    with (
        patch(
            "onepam.core.factory.check_postgres_health",
            AsyncMock(return_value={"healthy": True, "pgvector": True, "ltree": True}),
        ),
        patch(
            "onepam.core.factory.check_redis_health",
            AsyncMock(return_value={"healthy": True}),
        ),
    ):
        resp = client.get("/api/health/")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"
