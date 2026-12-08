"""Read-only OT discovery & CMDB synchronization service with dry-run preview and audit trail."""

from __future__ import annotations

import json
import uuid
from datetime import UTC, datetime
from typing import Any
from urllib.parse import urlparse

import asyncpg
import httpx

from onepam.ai.providers import build_ssl_context
from onepam.assets.store import AssetOut, AssetStore, AssetTreeNode
from onepam.core.errors import ControlPlaneStorageError
from onepam.core.logging import get_logger
from onepam.core.retry import async_retry
from onepam.importers.models import ImportPreviewOut, ImportRunOut, ImportSourceKind
from onepam.importers.normalizers import IMPORT_SOURCE_PRESETS, normalize_import_payload

_logger = get_logger(__name__)

IMPORTER_SCHEMA_STATEMENTS: tuple[str, ...] = (
    """
    CREATE TABLE IF NOT EXISTS pam_asset_import_runs (
        id TEXT PRIMARY KEY,
        source TEXT NOT NULL,
        mode TEXT NOT NULL,
        actor TEXT NOT NULL,
        dry_run BOOLEAN NOT NULL DEFAULT TRUE,
        created_count INT NOT NULL DEFAULT 0,
        updated_count INT NOT NULL DEFAULT 0,
        skipped_count INT NOT NULL DEFAULT 0,
        nodes_created INT NOT NULL DEFAULT 0,
        warnings_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    """,
)


class AssetImporterService:
    """Pulls or parses read-only inventory exports into ``AssetStore`` ``ltree`` hierarchies."""

    def __init__(self, *, asset_store: AssetStore, strict_persistent: bool = False) -> None:
        self.asset_store = asset_store
        self.strict_persistent = strict_persistent
        self._pool: asyncpg.Pool | None = None
        self._runs: list[ImportRunOut] = []

    def attach_pool(self, pool: asyncpg.Pool | None) -> None:
        """Attach shared ``asyncpg.Pool`` for ``pam_asset_import_runs``."""
        self._pool = pool

    async def ensure_schema_and_load(self) -> None:
        """Ensure import run ledger exists and hydrate recent runs."""
        if self._pool is None:
            return
        try:
            async with self._pool.acquire() as conn:
                for stmt in IMPORTER_SCHEMA_STATEMENTS:
                    await conn.execute(stmt)
                rows = await conn.fetch(
                    """
                    SELECT id, source, mode, actor, dry_run, created_count, updated_count,
                           skipped_count, nodes_created, warnings_json, created_at
                    FROM pam_asset_import_runs
                    ORDER BY created_at DESC
                    LIMIT 100
                    """
                )
            loaded: list[ImportRunOut] = []
            for row in rows:
                w_raw = row["warnings_json"]
                loaded.append(
                    ImportRunOut(
                        id=str(row["id"]),
                        source=row["source"],
                        mode=str(row["mode"]),
                        actor=str(row["actor"]),
                        dry_run=bool(row["dry_run"]),
                        created_count=int(row["created_count"]),
                        updated_count=int(row["updated_count"]),
                        skipped_count=int(row["skipped_count"]),
                        nodes_created=int(row["nodes_created"]),
                        warnings=list(
                            json.loads(w_raw) if isinstance(w_raw, str) else (w_raw or [])
                        ),
                        created_at=(
                            row["created_at"].astimezone(UTC).isoformat()
                            if isinstance(row["created_at"], datetime)
                            else str(row["created_at"] or "")
                        ),
                    )
                )
            self._runs = loaded
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-importers] PG load fallback: {exc}")
            if self.strict_persistent:
                raise ControlPlaneStorageError(
                    subsystem="asset_importer",
                    operation="ensure_schema_and_load",
                    cause=str(exc),
                ) from exc

    @staticmethod
    def list_sources() -> list[dict[str, Any]]:
        """Return metadata presets for all supported read-only OT & CMDB sources."""
        return [preset.model_dump() for preset in IMPORT_SOURCE_PRESETS]

    def list_runs(self) -> list[ImportRunOut]:
        """List recent asset import execution runs."""
        return list(self._runs[:100])

    async def pull_remote_payload(
        self,
        *,
        source: ImportSourceKind,
        endpoint_url: str,
        api_token: str = "",
        verify_ssl: bool = True,
        extra_ca_pems: list[str] | None = None,
    ) -> dict[str, Any] | list[dict[str, Any]]:
        """Execute a strictly read-only GET against an OT discovery or CMDB endpoint."""
        parsed = urlparse(endpoint_url.strip())
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            raise ValueError("endpoint_url must be a valid http:// or https:// URL")

        headers: dict[str, str] = {"Accept": "application/json"}
        clean_tok = api_token.strip()
        if clean_tok:
            if source == "netbox" and not clean_tok.lower().startswith(("token ", "bearer ")):
                headers["Authorization"] = f"Token {clean_tok}"
            elif clean_tok.lower().startswith(("token ", "bearer ")):
                headers["Authorization"] = clean_tok
            else:
                headers["Authorization"] = f"Bearer {clean_tok}"

        ssl_ctx = build_ssl_context(verify_ssl, extra_ca_pems)

        async def _call() -> dict[str, Any] | list[dict[str, Any]]:
            async with httpx.AsyncClient(timeout=15.0, verify=ssl_ctx) as client:
                resp = await client.get(endpoint_url.strip(), headers=headers)
                resp.raise_for_status()
                body = resp.json()
                if not isinstance(body, (dict, list)):
                    raise ValueError(f"Expected JSON object or array from {source} endpoint")
                return body

        return await async_retry(
            _call,
            max_attempts=3,
            base_delay=0.15,
            operation_name=f"ot_importer_pull({source})",
        )

    async def _record_run(self, run: ImportRunOut) -> None:
        self._runs.insert(0, run)
        self._runs = self._runs[:100]
        if self._pool is None:
            return
        try:
            async with self._pool.acquire() as conn:
                await conn.execute(
                    """
                    INSERT INTO pam_asset_import_runs (
                        id, source, mode, actor, dry_run, created_count, updated_count,
                        skipped_count, nodes_created, warnings_json
                    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)
                    """,
                    run.id,
                    run.source,
                    run.mode,
                    run.actor,
                    run.dry_run,
                    run.created_count,
                    run.updated_count,
                    run.skipped_count,
                    run.nodes_created,
                    json.dumps(run.warnings),
                )
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-importers] Record run failed: {exc}")
            if self.strict_persistent:
                raise ControlPlaneStorageError(
                    subsystem="asset_importer",
                    operation="record_run",
                    cause=str(exc),
                ) from exc

    async def run_import(
        self,
        *,
        source: ImportSourceKind,
        payload: dict[str, Any] | list[dict[str, Any]] | None = None,
        csv_text: str = "",
        endpoint_url: str = "",
        api_token: str = "",
        default_zone: str = "ot-scada",
        default_gateway: str = "native-ssh-gateway",
        dry_run: bool = True,
        actor: str = "admin",
        verify_ssl: bool = True,
        extra_ca_pems: list[str] | None = None,
    ) -> ImportPreviewOut:
        """Normalize OT/CMDB data and either preview diff or commit into ``AssetStore``."""
        mode = "payload"
        resolved_payload = payload
        if resolved_payload is None and not csv_text.strip() and endpoint_url.strip():
            mode = "api_pull"
            resolved_payload = await self.pull_remote_payload(
                source=source,
                endpoint_url=endpoint_url,
                api_token=api_token,
                verify_ssl=verify_ssl,
                extra_ca_pems=extra_ca_pems,
            )
        elif csv_text.strip():
            mode = "csv_upload"

        candidates = normalize_import_payload(
            source=source,
            payload=resolved_payload,
            csv_text=csv_text,
            default_zone=default_zone,
            default_gateway=default_gateway,
        )

        existing_nodes = {n.id: n for n in self.asset_store.list_tree()}
        existing_assets = {a.id: a for a in self.asset_store.list_assets()}
        nodes_to_create: dict[str, dict[str, str]] = {}
        annotated: list[Any] = []
        created_count = 0
        updated_count = 0
        skipped_count = 0
        warnings: list[str] = []

        if not candidates:
            warnings.append("No asset rows found in supplied payload/export.")

        for cand in candidates:
            if not cand.address:
                skipped_count += 1
                continue
            if cand.node_id not in existing_nodes and cand.node_id not in nodes_to_create:
                nodes_to_create[cand.node_id] = {
                    "id": cand.node_id,
                    "name": cand.node_name,
                    "path": cand.node_path,
                    "zone": cand.zone,
                }
            action = "update" if cand.id in existing_assets else "create"
            if action == "update":
                updated_count += 1
            else:
                created_count += 1
            annotated.append(cand.model_copy(update={"action": action}))

        if not dry_run:
            for node_spec in nodes_to_create.values():
                await self.asset_store.upsert_node(
                    AssetTreeNode(
                        id=node_spec["id"],
                        name=node_spec["name"],
                        path=node_spec["path"],
                        zone=node_spec["zone"],
                    )
                )
            for cand in annotated:
                await self.asset_store.create_asset(
                    AssetOut(
                        id=cand.id,
                        node_id=cand.node_id,
                        name=cand.name,
                        address=cand.address,
                        zone=cand.zone,
                        gateway=cand.gateway,
                        protocols=cand.protocols,
                        platform=cand.platform,
                        criticality=cand.criticality,
                        read_only=cand.read_only,
                        http_url=cand.http_url,
                        serial_host=cand.serial_host,
                        serial_port=cand.serial_port,
                    )
                )
            await self._record_run(
                ImportRunOut(
                    id=f"imp-{uuid.uuid4().hex[:10]}",
                    source=source,
                    mode=mode,
                    actor=actor,
                    dry_run=False,
                    created_count=created_count,
                    updated_count=updated_count,
                    skipped_count=skipped_count,
                    nodes_created=len(nodes_to_create),
                    warnings=warnings,
                    created_at=datetime.now(UTC).isoformat(),
                )
            )

        return ImportPreviewOut(
            source=source,
            dry_run=dry_run,
            nodes_to_create=list(nodes_to_create.values()),
            assets=annotated,
            created_count=created_count,
            updated_count=updated_count,
            skipped_count=skipped_count,
            warnings=warnings,
        )
