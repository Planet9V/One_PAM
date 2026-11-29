"""PostgreSQL 18 connection pooling, partition management, and RRF scoring utilities."""

from __future__ import annotations

from datetime import UTC, datetime

import asyncpg

from onepam.core.health import _to_asyncpg_dsn
from onepam.core.retry import async_retry

_PARTITIONABLE_TABLES: frozenset[str] = frozenset({"audit_events"})


async def create_asyncpg_pool(
    database_url: str,
    *,
    min_size: int = 2,
    max_size: int = 15,
    command_timeout: float = 15.0,
) -> asyncpg.Pool:
    """Create a pooled ``asyncpg`` connection pool with bounded retries.

    Args:
        database_url: Async SQLAlchemy or standard PostgreSQL connection string.
        min_size: Minimum warm connections maintained by the pool.
        max_size: Maximum concurrent connections permitted in the pool.
        command_timeout: Per-statement timeout in seconds.

    Returns:
        asyncpg.Pool: Initialized connection pool.
    """
    dsn = _to_asyncpg_dsn(database_url)
    return await async_retry(
        lambda: asyncpg.create_pool(
            dsn=dsn,
            min_size=min_size,
            max_size=max_size,
            command_timeout=command_timeout,
            timeout=5.0,
        ),
        max_attempts=3,
        operation_name="postgres_create_pool",
    )


def build_monthly_partition_sql(table_name: str, year: int, month: int) -> str:
    """Build idempotent DDL for a monthly PostgreSQL range partition.

    Args:
        table_name: Allowlisted parent partitioned table name.
        year: 4-digit UTC calendar year.
        month: Calendar month (1–12).

    Returns:
        str: Executable ``CREATE TABLE IF NOT EXISTS ... PARTITION OF ...`` SQL.

    Raises:
        ValueError: If ``table_name`` is not allowlisted or ``month`` is invalid.
    """
    if table_name not in _PARTITIONABLE_TABLES:
        raise ValueError(f"Table '{table_name}' is not in the allowlisted partition set")
    if month < 1 or month > 12:
        raise ValueError(f"Month must be between 1 and 12, got {month}")

    next_year = year + 1 if month == 12 else year
    next_month = 1 if month == 12 else month + 1
    part_name = f"{table_name}_{year:04d}_{month:02d}"
    start_bound = f"{year:04d}-{month:02d}-01 00:00:00+00"
    end_bound = f"{next_year:04d}-{next_month:02d}-01 00:00:00+00"
    return (
        f"CREATE TABLE IF NOT EXISTS {part_name} "
        f"PARTITION OF {table_name} "
        f"FOR VALUES FROM ('{start_bound}') TO ('{end_bound}');"
    )


async def ensure_monthly_partition(
    conn: asyncpg.Connection,
    table_name: str,
    year: int | None = None,
    month: int | None = None,
) -> str:
    """Ensure the current (or specified) monthly range partition exists.

    Args:
        conn: Active ``asyncpg`` connection.
        table_name: Allowlisted parent partitioned table name.
        year: Optional year override (defaults to current UTC year).
        month: Optional month override (defaults to current UTC month).

    Returns:
        str: Name of the ensured partition table.
    """
    now = datetime.now(UTC)
    target_year = year if year is not None else now.year
    target_month = month if month is not None else now.month
    ddl = build_monthly_partition_sql(table_name, target_year, target_month)
    await conn.execute(ddl)
    return f"{table_name}_{target_year:04d}_{target_month:02d}"


def compute_rrf_score(
    vec_rank: int | None,
    fts_rank: int | None,
    *,
    k: int = 60,
) -> float:
    """Compute Reciprocal Rank Fusion (RRF) score from vector and full-text ranks.

    Args:
        vec_rank: 1-based rank from vector similarity, or ``None`` if absent.
        fts_rank: 1-based rank from PostgreSQL full-text search, or ``None`` if absent.
        k: RRF smoothing constant (standard default 60).

    Returns:
        float: Combined RRF score.
    """
    score = 0.0
    if vec_rank is not None and vec_rank > 0:
        score += 1.0 / (k + vec_rank)
    if fts_rank is not None and fts_rank > 0:
        score += 1.0 / (k + fts_rank)
    return score
