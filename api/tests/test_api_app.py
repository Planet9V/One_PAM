"""Integration tests for the Eigenia Airlock FastAPI application and modular routers."""

from __future__ import annotations

from unittest.mock import AsyncMock, MagicMock, patch

from fastapi.testclient import TestClient

from onepam.core.config import AirlockSettings
from onepam.core.factory import create_app
from onepam.search.models import SearchResponseOut, SearchStatusOut


def _make_client(search_store: MagicMock | None = None) -> TestClient:
    """Create a TestClient with explicit testserver host allowlist."""
    settings = AirlockSettings(allowed_hosts=["testserver", "localhost", "127.0.0.1"])
    return TestClient(create_app(settings=settings, search_store=search_store))


def test_meta_and_graph_and_sentinel_endpoints() -> None:
    """Verify metadata, NetworkX topology, board, and Sentinel evaluation endpoints."""
    with _make_client() as client:
        assert client.app.state.airlock.settings.brand_name == "Eigenia Airlock"

        meta = client.get("/api/v1/meta")
        assert meta.status_code == 200
        assert meta.headers.get("x-content-type-options") == "nosniff"
        assert meta.headers.get("x-frame-options") == "DENY"
        assert meta.headers.get("referrer-policy") == "strict-origin-when-cross-origin"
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

        board = client.get("/api/v1/board/blueprint")
        assert board.status_code == 200
        board_json = board.json()
        assert len(board_json["columns"]) == 5
        assert len(board_json["links"]) >= 8


def test_health_endpoint_aggregates_postgres_and_redis() -> None:
    """Verify /api/health/ returns ok only when Postgres, pgvector, and Redis pass."""
    with (
        _make_client() as client,
        patch(
            "onepam.routes.system.check_postgres_health",
            AsyncMock(return_value={"healthy": True, "pgvector": True, "ltree": True}),
        ),
        patch(
            "onepam.routes.system.check_redis_health",
            AsyncMock(return_value={"healthy": True}),
        ),
    ):
        resp = client.get("/api/health/")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"


def test_search_and_sessions_endpoints() -> None:
    """Verify Qwen3 search status, query, and session history endpoints."""
    fake_store = MagicMock()
    fake_store.start = AsyncMock()
    fake_store.close = AsyncMock()
    fake_store.ensure_schema = AsyncMock()
    fake_store.seed_if_empty = AsyncMock()
    fake_store.list_sessions = AsyncMock(return_value=[])
    fake_store.get_session_detail = AsyncMock(return_value=None)
    fake_store.status = AsyncMock(
        return_value=SearchStatusOut(
            model="qwen3-embedding:0.6b",
            dimensions=1024,
            base_url="http://localhost:11434/v1",
            sessions_indexed=4,
            events_indexed=16,
            catalog_docs_indexed=23,
            qwen3_vectors=43,
            fallback_vectors=0,
        )
    )
    fake_store.search = AsyncMock(
        return_value=SearchResponseOut(
            query="pg_dump curl",
            scope="all",
            provider="qwen3",
            model="qwen3-embedding:0.6b",
            dimensions=1024,
            total_hits=0,
            hits=[],
        )
    )

    with _make_client(search_store=fake_store) as client:
        st = client.get("/api/v1/search/status")
        assert st.status_code == 200
        assert st.json()["model"] == "qwen3-embedding:0.6b"
        assert st.json()["qwen3_vectors"] == 43

        q = client.post("/api/v1/search/query", json={"query": "pg_dump curl", "scope": "all"})
        assert q.status_code == 200
        assert q.json()["provider"] == "qwen3"

        sess = client.get("/api/v1/sessions")
        assert sess.status_code == 200
        assert sess.json() == []

        missing = client.get("/api/v1/sessions/does-not-exist")
        assert missing.status_code == 404

    fake_store.start.assert_awaited_once()
    fake_store.close.assert_awaited_once()
