"""External read-only Historian connectors (PostgreSQL/TimescaleDB, AVEVA PI Web API, MSSQL)."""

from __future__ import annotations

import asyncio
import base64
import sys
from typing import Any

import asyncpg
import httpx

from onepam.core.retry import async_retry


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
        statement_timeout_ms: int = 5000,
    ) -> tuple[list[str], list[dict[str, Any]]]:
        """Run ``sql`` inside a PostgreSQL ``READ ONLY`` transaction with 3x retry."""
        cleaned_dsn = dsn.replace("postgresql+asyncpg://", "postgresql://").strip()
        if not cleaned_dsn:
            raise HistorianConnectionError(503, "External PostgreSQL historian DSN is empty.")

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
                    records = await conn.fetch(sql)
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
            print(f"[onepam-historian] External PG query failed: {exc}", file=sys.stderr)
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
        """Query PI Web API ``GET`` streams/search endpoint without mutating verbs."""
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

        async def _fetch() -> tuple[list[str], list[dict[str, Any]]]:
            async with httpx.AsyncClient(timeout=8.0, verify=self.verify_ssl) as client:
                resp = await client.get(
                    f"{clean_url}/piwebapi/streamsets/value",
                    params={"q": sql, "maxCount": str(max_rows)},
                    headers=headers,
                )
                resp.raise_for_status()
                body = resp.json()
            items = body.get("Items") or body.get("items") or []
            if not isinstance(items, list) or not items:
                return [], []
            first = items[0]
            if not isinstance(first, dict):
                return ["value"], [{"value": row} for row in items[:max_rows]]
            columns = list(first.keys())
            rows = [dict(item) for item in items[:max_rows] if isinstance(item, dict)]
            return columns, rows

        try:
            return await async_retry(
                _fetch, max_attempts=3, base_delay=0.2, operation_name="pi_web_api_query"
            )
        except Exception as exc:  # noqa: BLE001
            print(f"[onepam-historian] PI Web API query failed: {exc}", file=sys.stderr)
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
        """Run a read-only ``SELECT`` query via ``pytds`` inside ``READ UNCOMMITTED``."""
        try:
            import pytds  # type: ignore[import-not-found]
        except ImportError as exc:
            raise HistorianConnectionError(
                503,
                "Optional MIT driver 'python-tds' is not installed for MSSQL historian queries.",
            ) from exc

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
                        f"SET ROWCOUNT {int(max_rows)};"
                    )
                    cur.execute(sql)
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
            print(f"[onepam-historian] MSSQL query failed: {exc}", file=sys.stderr)
            raise HistorianConnectionError(502, f"MSSQL historian error: {exc}") from exc
