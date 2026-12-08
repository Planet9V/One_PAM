"""Deep dependency health probes for PostgreSQL 18 (with pgvector) and Redis."""

from __future__ import annotations

import time
from typing import Any

import asyncpg
import redis.asyncio as aioredis

from onepam.core.logging import get_logger
from onepam.core.retry import async_retry

_logger = get_logger(__name__)


def _to_asyncpg_dsn(database_url: str) -> str:
    """Convert an async SQLAlchemy URL into a standard ``asyncpg`` DSN.

    Args:
        database_url: Connection URL (e.g., ``postgresql+asyncpg://...``).

    Returns:
        str: Standard ``postgresql://...`` DSN accepted by ``asyncpg.connect``.
    """
    if database_url.startswith("postgresql+asyncpg://"):
        return "postgresql://" + database_url.removeprefix("postgresql+asyncpg://")
    return database_url


async def check_postgres_health(database_url: str, timeout: float = 2.0) -> dict[str, Any]:
    """Verify PostgreSQL connectivity and confirm ``pgvector``/``ltree`` extensions.

    Retries up to 3 times and logs failures to ``stderr`` before returning an
    unhealthy status payload.

    Args:
        database_url: Async PostgreSQL connection string.
        timeout: Per-attempt connection timeout in seconds.

    Returns:
        dict[str, Any]: Health dictionary with ``healthy``, ``pgvector``, ``ltree``,
            ``latency_ms``, and optional ``error``.
    """
    dsn = _to_asyncpg_dsn(database_url)
    start = time.perf_counter()

    async def _probe() -> dict[str, Any]:
        conn = await asyncpg.connect(dsn=dsn, timeout=timeout)
        try:
            await conn.fetchval("SELECT 1")
            rows = await conn.fetch(
                "SELECT extname FROM pg_extension WHERE extname IN ('vector', 'ltree')"
            )
            extensions = {row["extname"] for row in rows}
            in_recovery = False
            lag_bytes = 0
            try:
                in_recovery = bool(await conn.fetchval("SELECT pg_is_in_recovery()"))
                if in_recovery:
                    lag_val = await conn.fetchval(
                        "SELECT COALESCE(pg_wal_lsn_diff("
                        "pg_last_wal_receive_lsn(), pg_last_wal_replay_lsn()), 0)"
                    )
                    lag_bytes = int(lag_val or 0)
            except Exception:  # noqa: BLE001
                in_recovery = False
                lag_bytes = 0
            return {
                "healthy": True,
                "pgvector": "vector" in extensions,
                "ltree": "ltree" in extensions,
                "ha_role": "standby" if in_recovery else "primary",
                "replication_lag_bytes": lag_bytes,
                "latency_ms": round((time.perf_counter() - start) * 1000, 2),
            }
        finally:
            await conn.close()

    try:
        return await async_retry(_probe, max_attempts=3, operation_name="postgres_health")
    except Exception as exc:  # noqa: BLE001
        _logger.warning(f"[onepam-api] PostgreSQL health check failed: {exc}")
        return {
            "healthy": False,
            "pgvector": False,
            "ltree": False,
            "ha_role": "unknown",
            "replication_lag_bytes": 0,
            "latency_ms": round((time.perf_counter() - start) * 1000, 2),
            "error": str(exc),
        }


async def check_redis_health(redis_url: str, timeout: float = 2.0) -> dict[str, Any]:
    """Verify Redis connectivity with bounded retries and stderr diagnostics.

    Args:
        redis_url: Redis connection URL.
        timeout: Socket connect/command timeout in seconds.

    Returns:
        dict[str, Any]: Health dictionary with ``healthy``, ``latency_ms``,
            and optional ``error``.
    """
    start = time.perf_counter()

    async def _probe() -> dict[str, Any]:
        client = aioredis.from_url(
            redis_url,
            socket_connect_timeout=timeout,
            socket_timeout=timeout,
        )
        try:
            pong = await client.ping()
            return {
                "healthy": bool(pong),
                "latency_ms": round((time.perf_counter() - start) * 1000, 2),
            }
        finally:
            await client.aclose()

    try:
        return await async_retry(_probe, max_attempts=3, operation_name="redis_health")
    except Exception as exc:  # noqa: BLE001
        _logger.warning(f"[onepam-api] Redis health check failed: {exc}")
        return {
            "healthy": False,
            "latency_ms": round((time.perf_counter() - start) * 1000, 2),
            "error": str(exc),
        }
