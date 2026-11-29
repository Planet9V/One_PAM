"""Unit tests for PostgreSQL pool helpers, monthly partitions, RRF search, and batch reindex."""

from __future__ import annotations

import uuid
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from onepam.core.db import build_monthly_partition_sql, compute_rrf_score
from onepam.search.embedder import EmbeddingResult
from onepam.search.models import SearchQueryIn
from onepam.search.store import SessionSearchStore


def test_build_monthly_partition_sql_handles_rollover_and_validation() -> None:
    """Generate valid partition DDL including December-to-January rollover."""
    sql_dec = build_monthly_partition_sql("audit_events", 2026, 12)
    assert "CREATE TABLE IF NOT EXISTS audit_events_2026_12 PARTITION OF audit_events" in sql_dec
    assert "FOR VALUES FROM ('2026-12-01 00:00:00+00') TO ('2027-01-01 00:00:00+00')" in sql_dec

    with pytest.raises(ValueError, match="allowlisted"):
        build_monthly_partition_sql("users; DROP TABLE pam_sessions;", 2026, 1)

    with pytest.raises(ValueError, match="Month must be between 1 and 12"):
        build_monthly_partition_sql("audit_events", 2026, 13)


def test_compute_rrf_score() -> None:
    """Verify exact RRF formula across matched and missing rank inputs."""
    assert round(compute_rrf_score(1, 1, k=60), 6) == round(2.0 / 61.0, 6)
    assert round(compute_rrf_score(1, None, k=60), 6) == round(1.0 / 61.0, 6)
    assert compute_rrf_score(None, None) == 0.0


async def test_store_pool_lifecycle_and_single_query_status() -> None:
    """Reuse lifespan pool across calls and fetch search status in one aggregate query."""
    fake_embedder = MagicMock()
    fake_embedder.model = "qwen3-embedding:0.6b"
    fake_embedder.dimensions = 4
    fake_embedder.base_url = "http://localhost:11434/v1"
    fake_embedder.close = AsyncMock()

    fake_conn = AsyncMock()
    fake_conn.fetchrow = AsyncMock(
        return_value={
            "sessions_idx": 4,
            "events_idx": 16,
            "docs_idx": 23,
            "qwen_count": 43,
            "fallback_count": 0,
        }
    )

    @asynccontextmanager
    async def _fake_acquire():
        yield fake_conn

    fake_pool = MagicMock()
    fake_pool.acquire = _fake_acquire
    fake_pool.close = AsyncMock()

    store = SessionSearchStore("postgresql+asyncpg://u:p@db/airlock", fake_embedder)
    with patch("onepam.search.store.create_asyncpg_pool", AsyncMock(return_value=fake_pool)):
        await store.start()
        status = await store.status()
        await store.close()

    assert status.sessions_indexed == 4
    assert status.events_indexed == 16
    assert status.catalog_docs_indexed == 23
    assert status.qwen3_vectors == 43
    fake_conn.fetchrow.assert_awaited_once()
    fake_pool.close.assert_awaited_once()
    fake_embedder.close.assert_awaited_once()


async def test_store_search_uses_rrf_cte_and_returns_truthful_scores() -> None:
    """Verify SearchHitOut returns both rrf_score and consistent combined_score."""
    now = datetime.now(UTC)
    fake_embedder = MagicMock()
    fake_embedder.model = "qwen3-embedding:0.6b"
    fake_embedder.dimensions = 2
    fake_embedder.base_url = "http://localhost:11434/v1"
    fake_embedder.embed = AsyncMock(
        return_value=EmbeddingResult(
            vector=[0.6, 0.8],
            dimensions=2,
            provider="qwen3",
            model="qwen3-embedding:0.6b",
        )
    )

    sess_id = uuid.uuid4()
    fake_conn = AsyncMock()
    fake_conn.fetch = AsyncMock(
        return_value=[
            {
                "id": sess_id,
                "session_key": "SES-PG-2026-002",
                "operator": "marco",
                "asset_name": "eu-prod-pg-core",
                "asset_zone": "eu-prod",
                "protocol": "PostgreSQL 18",
                "max_risk_score": 95,
                "sentinel_action": "AUTO_KILL",
                "summary": "Attempted pg_dump piped to curl",
                "started_at": now,
                "vector_score": 0.62,
                "lexical_score": 0.44,
                "rrf_score": 0.03279,
            }
        ]
    )

    @asynccontextmanager
    async def _fake_acquire():
        yield fake_conn

    fake_pool = MagicMock()
    fake_pool.acquire = _fake_acquire

    store = SessionSearchStore("postgresql+asyncpg://u:p@db/airlock", fake_embedder)
    store._pool = fake_pool

    res = await store.search(SearchQueryIn(query="pg_dump curl", scope="sessions", limit=5))
    assert res.total_hits == 1
    hit = res.hits[0]
    assert hit.rrf_score == 0.03279
    assert hit.combined_score == 0.03279
    assert "WITH vec_candidates AS" in fake_conn.fetch.call_args.args[0]


async def test_store_reindex_all_batches_embeddings_without_n_plus_one() -> None:
    """Verify reindex_all batches all session and event texts into a single embed_batch call."""
    sess_id = uuid.uuid4()
    ev_id = uuid.uuid4()

    fake_embedder = MagicMock()
    fake_embedder.dimensions = 2
    fake_embedder.embed_batch = AsyncMock(
        side_effect=[
            [
                EmbeddingResult(vector=[1.0, 0.0], dimensions=2, provider="qwen3", model="qwen3"),
                EmbeddingResult(vector=[0.0, 1.0], dimensions=2, provider="qwen3", model="qwen3"),
            ],
            [
                EmbeddingResult(vector=[0.6, 0.8], dimensions=2, provider="qwen3", model="qwen3")
                for _ in range(23)
            ],
        ]
    )

    fake_conn = AsyncMock()
    fake_conn.execute = AsyncMock()
    fake_conn.executemany = AsyncMock()
    fake_conn.fetch = AsyncMock(
        side_effect=[
            [
                {
                    "id": sess_id,
                    "session_key": "SES-1",
                    "operator": "elena",
                    "identity_source": "OIDC",
                    "asset_name": "scada-hmi",
                    "asset_zone": "ot-scada",
                    "protocol": "RDP",
                    "approval_mode": "4-Eyes",
                    "account_used": "breakglass",
                    "max_risk_score": 30,
                    "sentinel_action": "OBSERVE",
                    "summary": "Routine check",
                }
            ],
            [
                {
                    "id": ev_id,
                    "session_id": sess_id,
                    "seq_num": 1,
                    "event_type": "command",
                    "content": "ls /var/log",
                    "output_excerpt": "ok",
                    "mitre_tactic": "",
                }
            ],
        ]
    )

    @asynccontextmanager
    async def _fake_tx():
        yield

    fake_conn.transaction = _fake_tx

    @asynccontextmanager
    async def _fake_acquire():
        yield fake_conn

    fake_pool = MagicMock()
    fake_pool.acquire = _fake_acquire

    store = SessionSearchStore("postgresql+asyncpg://u:p@db/airlock", fake_embedder)
    store._pool = fake_pool

    result = await store.reindex_all(organization="Eigenia")
    assert result["sessions_reindexed"] == 1
    assert result["events_reindexed"] == 1
    assert result["catalog_docs_reindexed"] == 23
    assert fake_embedder.embed_batch.await_count == 2
