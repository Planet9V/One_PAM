"""Unit tests for PostgreSQL and Redis health probes."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

from onepam.core.health import _to_asyncpg_dsn, check_postgres_health, check_redis_health


def test_to_asyncpg_dsn() -> None:
    """Convert SQLAlchemy asyncpg URL into a standard PostgreSQL DSN."""
    assert _to_asyncpg_dsn("postgresql+asyncpg://u:p@db:5432/airlock") == (
        "postgresql://u:p@db:5432/airlock"
    )


async def test_check_postgres_health_success() -> None:
    """Report healthy pgvector + ltree status when PostgreSQL responds."""
    fake_conn = AsyncMock()
    fake_conn.fetchval = AsyncMock(return_value=1)
    fake_conn.fetch = AsyncMock(return_value=[{"extname": "vector"}, {"extname": "ltree"}])
    fake_conn.close = AsyncMock()

    with patch("onepam.core.health.asyncpg.connect", AsyncMock(return_value=fake_conn)):
        result = await check_postgres_health("postgresql+asyncpg://u:p@db:5432/airlock")

    assert result["healthy"] is True
    assert result["pgvector"] is True
    assert result["ltree"] is True


async def test_check_postgres_health_failure() -> None:
    """Return degraded status when PostgreSQL retries are exhausted."""
    with patch("onepam.core.health.asyncpg.connect", AsyncMock(side_effect=OSError("refused"))):
        result = await check_postgres_health("postgresql+asyncpg://u:p@db:5432/airlock")

    assert result["healthy"] is False
    assert result["pgvector"] is False
    assert "refused" in str(result["error"])


async def test_check_redis_health_success_and_failure() -> None:
    """Verify Redis ping success and error handling."""
    fake_redis = AsyncMock()
    fake_redis.ping = AsyncMock(return_value=True)
    fake_redis.aclose = AsyncMock()

    with patch("onepam.core.health.aioredis.from_url", return_value=fake_redis):
        ok = await check_redis_health("redis://localhost:6379/0")
    assert ok["healthy"] is True

    broken_redis = AsyncMock()
    broken_redis.ping = AsyncMock(side_effect=ConnectionError("redis down"))
    broken_redis.aclose = AsyncMock()

    with patch("onepam.core.health.aioredis.from_url", return_value=broken_redis):
        bad = await check_redis_health("redis://localhost:6379/0")
    assert bad["healthy"] is False
    assert "redis down" in str(bad["error"])
