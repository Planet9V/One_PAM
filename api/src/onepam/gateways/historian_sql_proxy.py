"""Read-Only & Column-Masked SQL Query Proxy for OT Historians, AMS, and LIMS."""

from __future__ import annotations

import hashlib
import re
from typing import Any

from pydantic import BaseModel, Field

from onepam.assets.store import AssetStore

_COMMENT_LINE_RE = re.compile(r"--[^\n]*")
_COMMENT_BLOCK_RE = re.compile(r"/\*.*?\*/", re.DOTALL)
_STRING_LITERAL_RE = re.compile(r"'(?:''|[^'])*'")
_FORBIDDEN_VERBS_RE = re.compile(
    r"\b(?:"
    r"INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|CREATE|REPLACE|EXEC|EXECUTE|"
    r"MERGE|GRANT|REVOKE|COPY|CALL|COMMIT|ROLLBACK|SAVEPOINT|LOCK|VACUUM|"
    r"ATTACH|DETACH|PRAGMA|XP_CMDSHELL|SP_CONFIGURE|OPENROWSET|BULK"
    r")\b",
    re.IGNORECASE,
)
_INTO_OUTFILE_RE = re.compile(r"\bINTO\s+(?:OUTFILE|DUMPFILE)\b", re.IGNORECASE)
_SENSITIVE_COL_RE = re.compile(
    r"(?:password|passwd|secret|token|ssn|api_key|credential|private_key|hash|salt)",
    re.IGNORECASE,
)


class HistorianSQLBlockedError(Exception):
    """Raised when a SQL statement violates read-only historian proxy rules."""

    def __init__(self, status_code: int, detail: str) -> None:
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


class HistorianQueryIn(BaseModel):
    """Read-only SQL query payload submitted against a registered historian asset."""

    sql: str = Field(min_length=6, max_length=8000)
    max_rows: int = Field(default=100, ge=1, le=500)


class HistorianQueryOut(BaseModel):
    """Masked, bounded read-only result set returned from HistorianQueryProxy."""

    asset_id: str
    mode: str
    query_sha256: str
    columns: list[str]
    rows: list[dict[str, Any]]
    row_count: int
    masked_columns: list[str]


class HistorianSQLGuard:
    """Deterministic AST-light validator enforcing strict read-only single-statement SQL."""

    @staticmethod
    def validate_readonly(sql: str) -> str:
        """Validate SQL is a single SELECT/WITH/EXPLAIN statement without mutating verbs."""
        raw = sql.strip()
        if not raw:
            raise HistorianSQLBlockedError(400, "SQL query must not be empty.")
        no_comments = _COMMENT_BLOCK_RE.sub(" ", _COMMENT_LINE_RE.sub(" ", raw))
        scrubbed = _STRING_LITERAL_RE.sub("''", no_comments).strip()
        if scrubbed.endswith(";"):
            scrubbed = scrubbed[:-1].strip()
        if ";" in scrubbed:
            raise HistorianSQLBlockedError(
                403, "Stacked multi-statement SQL queries are prohibited on OT historians."
            )
        match_bad = _FORBIDDEN_VERBS_RE.search(scrubbed)
        if match_bad:
            raise HistorianSQLBlockedError(
                403,
                f"Write or administrative SQL keyword '{match_bad.group(0).upper()}' blocked.",
            )
        if _INTO_OUTFILE_RE.search(scrubbed):
            raise HistorianSQLBlockedError(403, "INTO OUTFILE/DUMPFILE export is blocked.")
        first_word = scrubbed.split(None, 1)[0].upper() if scrubbed else ""
        if first_word not in {"SELECT", "WITH", "EXPLAIN"}:
            raise HistorianSQLBlockedError(
                403, f"Only SELECT / WITH / EXPLAIN queries are allowed (got '{first_word}')."
            )
        return raw.rstrip().rstrip(";")


def mask_sensitive_rows(
    columns: list[str],
    rows: list[dict[str, Any]],
    *,
    max_rows: int = 500,
) -> tuple[list[dict[str, Any]], list[str]]:
    """Redact sensitive columns and enforce strict maximum row caps."""
    masked_cols = [col for col in columns if _SENSITIVE_COL_RE.search(col)]
    masked_set = set(masked_cols)
    bounded: list[dict[str, Any]] = []
    for row in rows[:max_rows]:
        clean_row = {
            k: ("***MASKED***" if k in masked_set else v)
            for k, v in row.items()
        }
        bounded.append(clean_row)
    return bounded, masked_cols


class HistorianQueryProxy:
    """Audited Read-Only SQL Proxy for PG18, MSSQL, PI, and LIMS historian targets."""

    def __init__(self, *, asset_store: AssetStore) -> None:
        self._asset_store = asset_store

    async def execute(
        self,
        *,
        asset_id: str,
        sql: str,
        max_rows: int = 100,
        pg_pool: Any = None,
        audit_service: Any = None,
        actor: str = "operator",
    ) -> HistorianQueryOut:
        """Validate read-only SQL, execute or simulate safely, mask secrets, and audit."""
        asset = self._asset_store.get_asset(asset_id)
        if asset is None:
            raise HistorianSQLBlockedError(404, f"Asset '{asset_id}' not found.")

        clean_sql = HistorianSQLGuard.validate_readonly(sql)
        query_hash = hashlib.sha256(clean_sql.encode()).hexdigest()

        # Execute against live PG18 pool when attached to a PostgreSQL asset and simple read
        if pg_pool is not None and "POSTGRES" in asset.platform.upper():
            async with pg_pool.acquire() as conn:
                async with conn.transaction(readonly=True):
                    records = await conn.fetch(clean_sql)
                    if records:
                        columns = list(records[0].keys())
                        raw_rows = [dict(r) for r in records]
                    else:
                        columns = []
                        raw_rows = []
            masked_rows, masked_cols = mask_sensitive_rows(
                columns, raw_rows, max_rows=max_rows
            )
            mode = "postgres-readonly-tx"
        else:
            # Deterministic masked demo/sandbox historian telemetry response
            columns = ["tag_name", "value", "quality", "recorded_at", "operator_token"]
            raw_rows = [
                {
                    "tag_name": f"{asset.zone}.bus1.freq_hz",
                    "value": 60.01,
                    "quality": "GOOD",
                    "recorded_at": "2026-11-30T16:45:00Z",
                    "operator_token": "tok-should-mask",
                },
                {
                    "tag_name": f"{asset.zone}.relay.breaker_52a",
                    "value": 1,
                    "quality": "GOOD",
                    "recorded_at": "2026-11-30T16:45:01Z",
                    "operator_token": "tok-should-mask-2",
                },
            ]
            masked_rows, masked_cols = mask_sensitive_rows(
                columns, raw_rows, max_rows=max_rows
            )
            mode = f"historian-readonly-sandbox:{asset.platform.lower()}"

        if audit_service is not None:
            await audit_service.record_event(
                event_category="gateway",
                actor=actor,
                zone=asset.zone,
                action="HISTORIAN_READONLY_QUERY",
                target=asset.id,
                payload={
                    "query_sha256": query_hash,
                    "row_count": len(masked_rows),
                    "masked_columns": masked_cols,
                    "mode": mode,
                },
            )

        return HistorianQueryOut(
            asset_id=asset.id,
            mode=mode,
            query_sha256=query_hash,
            columns=columns,
            rows=masked_rows,
            row_count=len(masked_rows),
            masked_columns=masked_cols,
        )
