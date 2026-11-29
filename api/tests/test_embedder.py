"""Unit tests for Qwen3Embedder formatting, MRL normalization, and fallback."""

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
        "data": [{"embedding": [3.0, 4.0, 0.0, 0.0, 9.0, 9.0]}]
    }
    fake_client = AsyncMock()
    fake_client.post = AsyncMock(return_value=fake_response)
    fake_ctx = AsyncMock()
    fake_ctx.__aenter__ = AsyncMock(return_value=fake_client)
    fake_ctx.__aexit__ = AsyncMock(return_value=False)

    with patch("onepam.search.embedder.httpx.AsyncClient", return_value=fake_ctx):
        res = await embedder.embed("exfiltration", is_query=True)

    assert res.provider == "qwen3"
    assert res.dimensions == 4
    assert round(res.vector[0], 4) == 0.6
    assert round(res.vector[1], 4) == 0.8


async def test_qwen3_embedder_falls_back_on_error(capsys) -> None:
    """Log failure to stderr and return lexical_fallback vector when endpoint is down."""
    embedder = Qwen3Embedder(base_url="http://127.0.0.1:9", dimensions=64)
    fake_ctx = AsyncMock()
    fake_ctx.__aenter__ = AsyncMock(side_effect=ConnectionError("refused"))
    fake_ctx.__aexit__ = AsyncMock(return_value=False)

    with patch("onepam.search.embedder.httpx.AsyncClient", return_value=fake_ctx):
        res = await embedder.embed("scada rdp", is_query=True)

    assert res.provider == "lexical_fallback"
    assert len(res.vector) == 64
    assert "Falling back to lexical embedding" in capsys.readouterr().err
