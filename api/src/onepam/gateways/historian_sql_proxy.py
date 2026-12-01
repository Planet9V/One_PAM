"""Read-Only & Column-Masked SQL Query Proxy for external OT Historians, AMS, and LIMS."""

from __future__ import annotations

import contextlib
import hashlib
import re
from typing import Any

from pydantic import BaseModel, Field

from onepam.assets.store import AssetStore
from onepam.gateways.historian_connectors import (
    ExternalPostgresHistorianConnector,
    HistorianConnectionError,
    MSSQLHistorianConnector,
    PIWebAPIHistorianConnector,
    bound_readonly_sql,
)
from onepam.gateways.https_ot_proxy import HTTPSProxyBlockedError, validate_ot_proxy_url
from onepam.koko_bridge.ssh_proxy import parse_host_port

__all__ = [
    "HistorianQueryIn",
    "HistorianQueryOut",
    "HistorianQueryProxy",
    "HistorianSQLBlockedError",
    "HistorianSQLGuard",
    "bound_readonly_sql",
    "mask_sensitive_rows",
]

_COMMENT_LINE_RE = re.compile(r"--[^\n]*")
_COMMENT_BLOCK_RE = re.compile(r"/\*.*?\*/", re.DOTALL)
_STRING_LITERAL_RE = re.compile(r"'(?:\\.|''|[^'\\])*'")
_DOLLAR_QUOTED_RE = re.compile(r"\$([A-Za-z0-9_]*)\$.*?\$\1\$", re.DOTALL)
_DOLLAR_TAG_RE = re.compile(r"\$[A-Za-z0-9_]*\$")
_FORBIDDEN_VERBS_RE = re.compile(
    r"\b(?:"
    r"INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|CREATE|REPLACE|EXEC|EXECUTE|"
    r"MERGE|GRANT|REVOKE|COPY|CALL|COMMIT|ROLLBACK|SAVEPOINT|LOCK|VACUUM|"
    r"ATTACH|DETACH|PRAGMA|XP_CMDSHELL|SP_CONFIGURE|OPENROWSET|OPENQUERY|BULK|"
    r"PG_SLEEP|PG_READ_FILE|PG_READ_BINARY_FILE|DBLINK|WAITFOR"
    r")\b",
    re.IGNORECASE,
)
_INTO_OUTFILE_RE = re.compile(
    r"\bINTO\s+(?:OUTFILE|DUMPFILE|TABLE|TEMP|TEMPORARY)\b",
    re.IGNORECASE,
)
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
        scrubbed_dollars = _DOLLAR_QUOTED_RE.sub("''", no_comments)
        if _DOLLAR_TAG_RE.search(scrubbed_dollars):
            raise HistorianSQLBlockedError(
                403, "Unclosed PostgreSQL dollar-quoted SQL literal is prohibited."
            )
        scrubbed = _STRING_LITERAL_RE.sub("''", scrubbed_dollars).strip()
        if "'" in scrubbed:
            raise HistorianSQLBlockedError(
                403, "Unclosed or escaped SQL string literal is prohibited."
            )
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
    """Audited Read-Only SQL Proxy for external PG18, TimescaleDB, PI Web API, and MSSQL."""

    def __init__(
        self,
        *,
        asset_store: AssetStore,
        vault_store: Any = None,
        verify_ssl: bool = True,
        sandbox_fallback_enabled: bool = True,
        allowed_hosts: tuple[str, ...] = (),
    ) -> None:
        self._asset_store = asset_store
        self._vault_store = vault_store
        self._verify_ssl = verify_ssl
        self._sandbox_fallback_enabled = sandbox_fallback_enabled
        self._allowed_hosts = allowed_hosts
        self._pg_connector = ExternalPostgresHistorianConnector()
        self._pi_connector = PIWebAPIHistorianConnector(verify_ssl=verify_ssl)
        self._mssql_connector = MSSQLHistorianConnector()

    async def _resolve_vault_secret(self, secret_ref: str) -> str:
        if not secret_ref or self._vault_store is None:
            return ""
        with contextlib.suppress(Exception):
            return str(await self._vault_store.reveal_secret(secret_ref))
        return ""

    async def execute(
        self,
        *,
        asset_id: str,
        sql: str,
        max_rows: int = 100,
        pg_pool: Any = None,
        external_dsn: str = "",
        audit_service: Any = None,
        actor: str = "operator",
    ) -> HistorianQueryOut:
        """Validate read-only SQL, execute against external historian, mask secrets, and audit."""
        _ = pg_pool  # Deliberately unused: Airlock never executes user SQL on its control-plane DB
        asset = self._asset_store.get_asset(asset_id)
        if asset is None:
            raise HistorianSQLBlockedError(404, f"Asset '{asset_id}' not found.")

        clean_sql = HistorianSQLGuard.validate_readonly(sql)
        query_hash = hashlib.sha256(clean_sql.encode()).hexdigest()

        dsn_or_secret = external_dsn.strip()
        if not dsn_or_secret and asset.historian_dsn_ref:
            dsn_or_secret = await self._resolve_vault_secret(asset.historian_dsn_ref)

        engine = (asset.historian_engine or asset.platform).lower()
        columns: list[str]
        raw_rows: list[dict[str, Any]]
        mode: str

        try:
            if dsn_or_secret and ("postgres" in engine or "timescale" in engine):
                columns, raw_rows = await self._pg_connector.execute_readonly(
                    dsn=dsn_or_secret,
                    sql=clean_sql,
                    max_rows=max_rows,
                )
                mode = "external-postgres-readonly-tx"
            elif ("pi_web" in engine or "aveva" in engine) and asset.http_url.strip():
                try:
                    safe_pi_url = validate_ot_proxy_url(
                        asset.http_url,
                        allowed_hosts=self._allowed_hosts,
                    )
                except HTTPSProxyBlockedError as exc:
                    raise HistorianSQLBlockedError(exc.status_code, exc.detail) from exc
                columns, raw_rows = await self._pi_connector.execute_readonly(
                    base_url=safe_pi_url,
                    auth_secret=dsn_or_secret,
                    sql=clean_sql,
                    max_rows=max_rows,
                )
                mode = "pi-web-api-readonly"
            elif ("mssql" in engine or "sql server" in engine) and (
                dsn_or_secret or self._vault_store is not None
            ):
                if not dsn_or_secret and not self._sandbox_fallback_enabled:
                    raise HistorianSQLBlockedError(
                        503,
                        f"Historian asset '{asset.id}' requires historian_dsn_ref (fail-closed).",
                    )
                if dsn_or_secret:
                    host, port = parse_host_port(asset.address, default_port=1433)
                    user = str((asset.rotation_meta or {}).get("db_username", "airlock_ro"))
                    db_name = str((asset.rotation_meta or {}).get("database", "master"))
                    columns, raw_rows = await self._mssql_connector.execute_readonly(
                        host=host,
                        port=port,
                        database=db_name,
                        username=user,
                        password=dsn_or_secret,
                        sql=clean_sql,
                        max_rows=max_rows,
                    )
                    mode = "external-mssql-readonly"
                else:
                    columns, raw_rows, mode = self._demo_rows(asset)
            elif self._sandbox_fallback_enabled:
                columns, raw_rows, mode = self._demo_rows(asset)
            else:
                raise HistorianSQLBlockedError(
                    503,
                    f"Historian asset '{asset.id}' has no external historian_dsn_ref "
                    "configured (fail-closed).",
                )
        except HistorianConnectionError as exc:
            raise HistorianSQLBlockedError(exc.status_code, exc.detail) from exc

        masked_rows, masked_cols = mask_sensitive_rows(columns, raw_rows, max_rows=max_rows)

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

    @staticmethod
    def _demo_rows(asset: Any) -> tuple[list[str], list[dict[str, Any]], str]:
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
        mode = f"historian-readonly-sandbox:{asset.platform.lower()}"
        return columns, raw_rows, mode
