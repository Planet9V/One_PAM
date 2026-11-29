"""Unit tests for Qwen3Embedder formatting, batching, MRL normalization, and fallback."""

from __future__ import annotations

from unittest.mock import AsyncMock, MagicMock, patch

from onepam.search.embedder import (
    Qwen3Embedder,
    format_pgvector,
    l2_normalize,
    lexical_hash_embedding,
)


def test_l2_normalize_and_pgvector_format() -> None:
    """Verify unit normalization and PostgreSQL vector literal formatting."""
    unit = l2_normalize([3.0, 4.0])
    assert round(unit[0], 4) == 0.6
    assert round(unit[1], 4) == 0.8
    assert l2_normalize([0.0, 0.0]) == [0.0, 0.0]
    assert format_pgvector([0.5, -0.25]) == "[0.500000,-0.250000]"


def test_lexical_hash_embedding_similarity_is_meaningful() -> None:
    """Verify fallback vectors align similar security terms closer than unrelated terms."""
    a = lexical_hash_embedding("pg_dump production database curl exfiltration", dimensions=256)
    b = lexical_hash_embedding("database exfiltration via curl pg_dump", dimensions=256)
    c = lexical_hash_embedding("water intake valve telemetry check", dimensions=256)
    assert len(a) == 256
    sim_ab = sum(x * y for x, y in zip(a, b, strict=True))
    sim_ac = sum(x * y for x, y in zip(a, c, strict=True))
    assert sim_ab > sim_ac


async def test_qwen3_embedder_query_prefix_and_mrl_truncation() -> None:
    """Prepend Instruct prefix for queries, truncate MRL vector, and L2-normalize."""
    embedder = Qwen3Embedder(
        base_url="http://localhost:11434/v1",
        model="qwen3-embedding:0.6b",
        dimensions=4,
    )
    assert embedder.format_input("drop table", is_query=False) == "drop table"
    assert embedder.format_input("drop table", is_query=True).startswith("Instruct: ")

    fake_response = MagicMock()
    fake_response.raise_for_status = MagicMock()
    fake_response.json.return_value = {
        "data": [{"index": 0, "embedding": [3.0, 4.0, 0.0, 0.0, 9.0, 9.0]}]
    }
    fake_client = AsyncMock()
    fake_client.post = AsyncMock(return_value=fake_response)
    fake_client.aclose = AsyncMock()

    with patch("onepam.search.embedder.httpx.AsyncClient", return_value=fake_client):
        res = await embedder.embed("exfiltration", is_query=True)
        await embedder.close()

    assert res.provider == "qwen3"
    assert res.dimensions == 4
    assert round(res.vector[0], 4) == 0.6
    assert round(res.vector[1], 4) == 0.8
    fake_client.aclose.assert_awaited_once()


async def test_qwen3_embedder_batch_orders_indices_and_chunks() -> None:
    """Batch multiple inputs, sort out-of-order response indices, and reuse HTTP client."""
    embedder = Qwen3Embedder(
        base_url="http://localhost:11434/v1",
        model="qwen3-embedding:0.6b",
        dimensions=2,
    )

    resp_chunk1 = MagicMock()
    resp_chunk1.raise_for_status = MagicMock()
    resp_chunk1.json.return_value = {
        "data": [
            {"index": 1, "embedding": [0.0, 5.0, 9.0]},
            {"index": 0, "embedding": [3.0, 4.0, 9.0]},
        ]
    }
    resp_chunk2 = MagicMock()
    resp_chunk2.raise_for_status = MagicMock()
    resp_chunk2.json.return_value = {
        "data": [{"index": 0, "embedding": [6.0, 8.0, 9.0]}]
    }

    fake_client = AsyncMock()
    fake_client.post = AsyncMock(side_effect=[resp_chunk1, resp_chunk2])
    fake_client.aclose = AsyncMock()

    with patch("onepam.search.embedder.httpx.AsyncClient", return_value=fake_client) as client_cls:
        assert await embedder.embed_batch([]) == []
        results = await embedder.embed_batch(["first", "second", "third"], batch_size=2)
        await embedder.close()

    client_cls.assert_called_once()
    assert len(results) == 3
    assert round(results[0].vector[0], 4) == 0.6
    assert round(results[1].vector[1], 4) == 1.0
    assert round(results[2].vector[0], 4) == 0.6


async def test_qwen3_embedder_falls_back_on_error(capsys) -> None:
    """Log failure to stderr and return lexical_fallback vectors when endpoint is down."""
    embedder = Qwen3Embedder(base_url="http://127.0.0.1:9", dimensions=64)
    fake_client = AsyncMock()
    fake_client.post = AsyncMock(side_effect=ConnectionError("refused"))
    fake_client.aclose = AsyncMock()

    with patch("onepam.search.embedder.httpx.AsyncClient", return_value=fake_client):
        res = await embedder.embed("scada rdp", is_query=True)
        await embedder.close()

    assert res.provider == "lexical_fallback"
    assert len(res.vector) == 64
    assert "Falling back to lexical embedding" in capsys.readouterr().err
