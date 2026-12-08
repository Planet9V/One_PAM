"""External read-only Historian connectors (PostgreSQL/TimescaleDB, AVEVA PI Web API, MSSQL)."""

from __future__ import annotations

import asyncio
import base64
import re
from typing import Any

import asyncpg
import httpx

from onepam.core.logging import get_logger
from onepam.core.retry import async_retry

_logger = get_logger(__name__)

_LEADING_COMMENTS_RE = re.compile(r"^\s*(?:--[^\n]*\n|/\*.*?\*/\s*)*", re.DOTALL)
_QUOTED_FILTER_RE = re.compile(r"(?:LIKE|=)\s*'([^']+)'", re.IGNORECASE)
_TOP_SELECT_RE = re.compile(r"\bSELECT\b(?:\s+DISTINCT\b)?", re.IGNORECASE)


def _strip_comments_and_strings(sql: str) -> str:
    """Mask single-quoted literals and SQL comments for structural keyword scanning."""
    no_comments = re.sub(r"--[^\n]*", " ", re.sub(r"/\*.*?\*/", " ", sql, flags=re.DOTALL))
    return re.sub(r"'(?:\\.|''|[^'\\])*'", "''", no_comments)


def _has_toplevel_order_by(sql: str) -> bool:
    """Return True if ``sql`` has a top-level ``ORDER BY`` outside parentheses."""
    scrubbed = _strip_comments_and_strings(sql)
    depth = 0
    i = 0
    upper = scrubbed.upper()
    while i < len(upper):
        ch = upper[i]
        if ch == "(":
            depth += 1
        elif ch == ")":
            depth = max(0, depth - 1)
        elif depth == 0 and upper.startswith("ORDER", i):
            prev_ok = i == 0 or not (upper[i - 1].isalnum() or upper[i - 1] == "_")
            if prev_ok and re.match(r"ORDER\s+BY\b", upper[i:]):
                return True
        i += 1
    return False


def _inject_mssql_cte_top(sql: str, limit: int) -> str:
    """Inject ``TOP (limit)`` into the main ``SELECT`` following a ``WITH`` CTE."""
    scrubbed = _strip_comments_and_strings(sql)
    depth = 0
    seen_paren = False
    i = 0
    while i < len(scrubbed):
        ch = scrubbed[i]
        if ch == "(":
            depth += 1
            seen_paren = True
        elif ch == ")":
            depth = max(0, depth - 1)
        elif depth == 0 and seen_paren:
            m = _TOP_SELECT_RE.match(scrubbed, i)
            if m and (i == 0 or not (scrubbed[i - 1].isalnum() or scrubbed[i - 1] == "_")):
                tail = scrubbed[m.end() :].lstrip().upper()
                if tail.startswith("TOP"):
                    return sql
                return f"{sql[: m.end()]} TOP ({limit}){sql[m.end() :]}"
        i += 1
    return sql


def bound_readonly_sql(
    sql: str,
    *,
    dialect: str = "postgres",
    max_rows: int = 100,
) -> str:
    """Wrap read-only ``SELECT`` / ``WITH`` SQL in a dialect-safe outer row cap.

    Args:
        sql: Validated read-only SQL statement.
        dialect: Target database dialect (``postgres`` or ``mssql``).
        max_rows: Maximum row count (clamped to ``1..500``).

    Returns:
        str: SQL statement with an outer row limit applied where syntactically valid.
    """
    clean_sql = sql.strip().rstrip(";").strip()
    if not clean_sql:
        return clean_sql
    limit = max(1, min(int(max_rows), 500))
    head = _LEADING_COMMENTS_RE.sub("", clean_sql).strip()
    first_word = head.split(None, 1)[0].upper() if head else ""

    if first_word == "EXPLAIN":
        return clean_sql

    dialect_norm = dialect.strip().lower()
    limit_str = str(limit)
    if dialect_norm == "mssql":
        if first_word == "WITH":
            return _inject_mssql_cte_top(clean_sql, limit)
        if first_word == "SELECT" and not _has_toplevel_order_by(clean_sql):
            return "".join(
                ("SELECT TOP (", limit_str, ") * FROM (", clean_sql, ") AS _airlock_q")
            )
        return clean_sql

    last_line = clean_sql.splitlines()[-1]
    inner = f"\n{clean_sql}\n" if "--" in last_line else clean_sql
    return "".join(("SELECT * FROM (", inner, ") AS _airlock_q LIMIT ", limit_str))


def _extract_pi_search_query(sql: str) -> str:
    """Derive a PI Web API search query string from SQL filters or raw query text."""
    stripped = sql.strip()
    match = _QUOTED_FILTER_RE.search(stripped)
    if match:
        return match.group(1).replace("%", "*").strip() or "*"
    return stripped


def _flatten_pi_items(items: list[Any], *, max_rows: int) -> tuple[list[str], list[dict[str, Any]]]:
    """Normalize AVEVA PI Web API ``Items`` array into tabular columns and rows."""
    if not items:
        return [], []
    if not isinstance(items[0], dict):
        return ["value"], [{"value": row} for row in items[:max_rows]]

    rows: list[dict[str, Any]] = []
    for item in items[:max_rows]:
        if not isinstance(item, dict):
            continue
        nested = item.get("Value")
        if isinstance(nested, dict):
            flat: dict[str, Any] = {
                k: v for k, v in item.items() if k != "Value"
            }
            flat["Timestamp"] = nested.get("Timestamp")
            flat["Value"] = nested.get("Value")
            if "Good" in nested:
                flat["Good"] = nested.get("Good")
            rows.append(flat)
        else:
            rows.append(dict(item))
    if not rows:
        return [], []
    columns = list(dict.fromkeys(k for row in rows for k in row.keys()))
    return columns, rows


class HistorianConnectionError(Exception):
    """Raised when an external historian query or connection fails (fail-closed)."""

    def __init__(self, status_code: int, detail: str) -> None:
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


class ExternalPostgresHistorianConnector:
    """Executes strictly read-only queries against external PostgreSQL/TimescaleDB hosts."""

    async def execute_readonly(
        self,
        *,
        dsn: str,
        sql: str,
        max_rows: int = 100,
        statement_timeout_ms: int = 5000,
    ) -> tuple[list[str], list[dict[str, Any]]]:
        """Run ``sql`` inside a bounded PostgreSQL ``READ ONLY`` transaction with 3x retry."""
        cleaned_dsn = dsn.replace("postgresql+asyncpg://", "postgresql://").strip()
        if not cleaned_dsn:
            raise HistorianConnectionError(503, "External PostgreSQL historian DSN is empty.")
        bounded_sql = bound_readonly_sql(sql, dialect="postgres", max_rows=max_rows)

        async def _run() -> tuple[list[str], list[dict[str, Any]]]:
            conn = await asyncpg.connect(
                dsn=cleaned_dsn,
                timeout=5.0,
                server_settings={
                    "default_transaction_read_only": "on",
                    "statement_timeout": str(max(500, statement_timeout_ms)),
                },
            )
            try:
                async with conn.transaction(readonly=True):
                    records = await conn.fetch(bounded_sql)
                    if not records:
                        return [], []
                    columns = list(records[0].keys())
                    return columns, [dict(r) for r in records]
            finally:
                await conn.close()

        try:
            return await async_retry(
                _run, max_attempts=3, base_delay=0.2, operation_name="pg_historian_query"
            )
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-historian] External PG query failed: {exc}")
            raise HistorianConnectionError(
                502, f"External PostgreSQL historian error: {exc}"
            ) from exc


class PIWebAPIHistorianConnector:
    """Read-only HTTP GET connector for AVEVA PI Web API historian endpoints."""

    def __init__(self, *, verify_ssl: bool = True) -> None:
        self.verify_ssl = verify_ssl

    async def execute_readonly(
        self,
        *,
        base_url: str,
        auth_secret: str = "",
        sql: str,
        max_rows: int = 100,
    ) -> tuple[list[str], list[dict[str, Any]]]:
        """Query PI Web API ``search/query`` and ``streamsets/value`` by ``webId``."""
        clean_url = base_url.strip().rstrip("/")
        if not clean_url.lower().startswith(("https://", "http://")):
            raise HistorianConnectionError(503, "PI Web API asset http_url is not configured.")

        headers: dict[str, str] = {"Accept": "application/json"}
        if auth_secret:
            if ":" in auth_secret and not auth_secret.lower().startswith("bearer "):
                token = base64.b64encode(auth_secret.encode("utf-8")).decode("ascii")
                headers["Authorization"] = f"Basic {token}"
            else:
                headers["Authorization"] = (
                    auth_secret
                    if auth_secret.lower().startswith("bearer ")
                    else f"Bearer {auth_secret}"
                )

        search_q = _extract_pi_search_query(sql)
        bounded_max = max(1, min(int(max_rows), 500))

        async def _fetch() -> tuple[list[str], list[dict[str, Any]]]:
            async with httpx.AsyncClient(timeout=8.0, verify=self.verify_ssl) as client:
                search_resp = await client.get(
                    f"{clean_url}/piwebapi/search/query",
                    params={"q": search_q, "count": str(bounded_max)},
                    headers=headers,
                )
                if getattr(search_resp, "status_code", 200) == 404:
                    fallback_resp = await client.get(
                        f"{clean_url}/piwebapi/streamsets/value",
                        params={"q": search_q, "maxCount": str(bounded_max)},
                        headers=headers,
                    )
                    fallback_resp.raise_for_status()
                    fb_body = fallback_resp.json()
                    fb_items = fb_body.get("Items") or fb_body.get("items") or []
                    return _flatten_pi_items(
                        fb_items if isinstance(fb_items, list) else [],
                        max_rows=bounded_max,
                    )

                search_resp.raise_for_status()
                body = search_resp.json()
                items = body.get("Items") or body.get("items") or []
                if not isinstance(items, list) or not items:
                    return [], []

                web_ids = [
                    str(item.get("WebId") or item.get("webId"))
                    for item in items
                    if isinstance(item, dict) and (item.get("WebId") or item.get("webId"))
                ]
                if not web_ids:
                    return _flatten_pi_items(items, max_rows=bounded_max)

                stream_resp = await client.get(
                    f"{clean_url}/piwebapi/streamsets/value",
                    params=[("webId", wid) for wid in web_ids[:bounded_max]],
                    headers=headers,
                )
                stream_resp.raise_for_status()
                stream_body = stream_resp.json()
                stream_items = stream_body.get("Items") or stream_body.get("items") or []
                return _flatten_pi_items(
                    stream_items if isinstance(stream_items, list) else [],
                    max_rows=bounded_max,
                )

        try:
            return await async_retry(
                _fetch, max_attempts=3, base_delay=0.2, operation_name="pi_web_api_query"
            )
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-historian] PI Web API query failed: {exc}")
            raise HistorianConnectionError(502, f"PI Web API historian error: {exc}") from exc


class MSSQLHistorianConnector:
    """Optional read-only MSSQL historian connector using MIT ``python-tds`` when installed."""

    async def execute_readonly(
        self,
        *,
        host: str,
        port: int = 1433,
        database: str = "master",
        username: str = "",
        password: str = "",
        sql: str,
        max_rows: int = 100,
    ) -> tuple[list[str], list[dict[str, Any]]]:
        """Run a bounded read-only ``SELECT``/``WITH`` query via ``pytds``."""
        try:
            import pytds  # type: ignore[import-not-found]
        except ImportError as exc:
            raise HistorianConnectionError(
                503,
                "Optional MIT driver 'python-tds' is not installed for MSSQL historian queries.",
            ) from exc

        bounded_max = max(1, min(int(max_rows), 500))
        bounded_sql = bound_readonly_sql(sql, dialect="mssql", max_rows=bounded_max)

        def _sync_query() -> tuple[list[str], list[dict[str, Any]]]:
            with pytds.connect(
                dsn=host,
                port=port,
                database=database,
                user=username,
                password=password,
                timeout=5,
            ) as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        f"SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED; "
                        f"SET ROWCOUNT {bounded_max};"
                    )
                    cur.execute(bounded_sql)
                    desc = cur.description or []
                    columns = [str(col[0]) for col in desc]
                    raw_rows = cur.fetchall() or []
                    rows = [dict(zip(columns, row, strict=False)) for row in raw_rows]
                    return columns, rows

        try:
            return await asyncio.to_thread(_sync_query)
        except HistorianConnectionError:
            raise
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-historian] MSSQL query failed: {exc}")
            raise HistorianConnectionError(502, f"MSSQL historian error: {exc}") from exc
