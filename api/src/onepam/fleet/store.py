"""Multi-node fleet store with EnvelopeCrypto token protection & HTTPS telemetry poller."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Any
from urllib.parse import urlparse

import asyncpg
import httpx

from onepam.ai.providers import build_ssl_context
from onepam.core.crypto import EnvelopeCrypto
from onepam.core.errors import ControlPlaneStorageError
from onepam.core.logging import get_logger
from onepam.core.retry import async_retry
from onepam.fleet.models import FleetNodeCreateIn, FleetNodeOut, FleetSummaryOut

_logger = get_logger(__name__)

FLEET_SCHEMA_STATEMENTS: tuple[str, ...] = (
    """
    CREATE TABLE IF NOT EXISTS pam_fleet_nodes (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        region TEXT NOT NULL DEFAULT 'us-central',
        sector TEXT NOT NULL DEFAULT 'electric_coop',
        base_url TEXT NOT NULL,
        encrypted_token TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'unknown',
        version TEXT NOT NULL DEFAULT '',
        fips_enabled BOOLEAN NOT NULL DEFAULT FALSE,
        active_sessions INT NOT NULL DEFAULT 0,
        edge_nodes_online INT NOT NULL DEFAULT 0,
        audit_chain_valid BOOLEAN,
        last_error TEXT NOT NULL DEFAULT '',
        last_polled_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    """,
)


class FleetStore:
    """Stores and polls isolated single-tenant Airlock instances for G&T Co-ops & MSSPs."""

    def __init__(
        self,
        *,
        crypto: EnvelopeCrypto,
        strict_persistent: bool = False,
        verify_ssl: bool = True,
    ) -> None:
        self._crypto = crypto
        self.strict_persistent = strict_persistent
        self.verify_ssl = verify_ssl
        self._pool: asyncpg.Pool | None = None
        self._nodes: dict[str, FleetNodeOut] = {}
        self._enc_tokens: dict[str, str] = {}

    def attach_pool(self, pool: asyncpg.Pool | None) -> None:
        """Attach shared PostgreSQL pool for fleet persistence."""
        self._pool = pool

    async def ensure_schema_and_load(self) -> None:
        """Create ``pam_fleet_nodes`` table if missing and hydrate registered fleet sites."""
        if self._pool is None:
            return
        try:
            async with self._pool.acquire() as conn:
                for stmt in FLEET_SCHEMA_STATEMENTS:
                    await conn.execute(stmt)
                rows = await conn.fetch(
                    """
                    SELECT id, name, region, sector, base_url, encrypted_token,
                           status, version, fips_enabled, active_sessions,
                           edge_nodes_online, audit_chain_valid, last_error,
                           last_polled_at, created_at
                    FROM pam_fleet_nodes
                    ORDER BY created_at ASC
                    """
                )
            loaded: dict[str, FleetNodeOut] = {}
            enc: dict[str, str] = {}
            for row in rows:
                nid = str(row["id"])
                tok = str(row["encrypted_token"] or "")
                enc[nid] = tok
                loaded[nid] = FleetNodeOut(
                    id=nid,
                    name=str(row["name"]),
                    region=str(row["region"]),
                    sector=str(row["sector"]),
                    base_url=str(row["base_url"]),
                    has_token=bool(tok),
                    status=row["status"],
                    version=str(row["version"] or ""),
                    fips_enabled=bool(row["fips_enabled"]),
                    active_sessions=int(row["active_sessions"] or 0),
                    edge_nodes_online=int(row["edge_nodes_online"] or 0),
                    audit_chain_valid=row["audit_chain_valid"],
                    last_error=str(row["last_error"] or ""),
                    last_polled_at=(
                        row["last_polled_at"].astimezone(UTC).isoformat()
                        if isinstance(row["last_polled_at"], datetime)
                        else None
                    ),
                    created_at=(
                        row["created_at"].astimezone(UTC).isoformat()
                        if isinstance(row["created_at"], datetime)
                        else str(row["created_at"] or "")
                    ),
                )
            self._nodes = loaded
            self._enc_tokens = enc
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-fleet] PG load fallback: {exc}")
            if self.strict_persistent:
                raise ControlPlaneStorageError(
                    subsystem="fleet",
                    operation="ensure_schema_and_load",
                    cause=str(exc),
                ) from exc

    async def _persist_node(self, node: FleetNodeOut, encrypted_token: str) -> None:
        if self._pool is None:
            return
        try:
            polled_dt = (
                datetime.fromisoformat(node.last_polled_at) if node.last_polled_at else None
            )
            async with self._pool.acquire() as conn:
                await conn.execute(
                    """
                    INSERT INTO pam_fleet_nodes (
                        id, name, region, sector, base_url, encrypted_token,
                        status, version, fips_enabled, active_sessions,
                        edge_nodes_online, audit_chain_valid, last_error, last_polled_at
                    ) VALUES (
                        $1, $2, $3, $4, $5, $6,
                        $7, $8, $9, $10, $11, $12, $13, $14
                    )
                    ON CONFLICT (id) DO UPDATE SET
                        name = EXCLUDED.name,
                        region = EXCLUDED.region,
                        sector = EXCLUDED.sector,
                        base_url = EXCLUDED.base_url,
                        encrypted_token = EXCLUDED.encrypted_token,
                        status = EXCLUDED.status,
                        version = EXCLUDED.version,
                        fips_enabled = EXCLUDED.fips_enabled,
                        active_sessions = EXCLUDED.active_sessions,
                        edge_nodes_online = EXCLUDED.edge_nodes_online,
                        audit_chain_valid = EXCLUDED.audit_chain_valid,
                        last_error = EXCLUDED.last_error,
                        last_polled_at = EXCLUDED.last_polled_at
                    """,
                    node.id,
                    node.name,
                    node.region,
                    node.sector,
                    node.base_url,
                    encrypted_token,
                    node.status,
                    node.version,
                    node.fips_enabled,
                    node.active_sessions,
                    node.edge_nodes_online,
                    node.audit_chain_valid,
                    node.last_error,
                    polled_dt,
                )
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-fleet] PG persist fallback: {exc}")
            if self.strict_persistent:
                raise ControlPlaneStorageError(
                    subsystem="fleet",
                    operation="persist_node",
                    cause=str(exc),
                ) from exc

    def list_nodes(self) -> list[FleetNodeOut]:
        """List all registered single-tenant Airlock member sites."""
        return list(self._nodes.values())

    def summary(self) -> FleetSummaryOut:
        """Compute aggregate fleet health & compliance rollup."""
        nodes = self.list_nodes()
        return FleetSummaryOut(
            total_nodes=len(nodes),
            healthy_nodes=sum(1 for n in nodes if n.status == "healthy"),
            degraded_nodes=sum(1 for n in nodes if n.status == "degraded"),
            unreachable_nodes=sum(1 for n in nodes if n.status == "unreachable"),
            fips_compliant_nodes=sum(1 for n in nodes if n.fips_enabled),
            total_active_sessions=sum(n.active_sessions for n in nodes),
            total_edge_nodes_online=sum(n.edge_nodes_online for n in nodes),
            nodes=nodes,
        )

    async def register_node(self, payload: FleetNodeCreateIn) -> FleetNodeOut:
        """Register or update a managed remote Airlock node with EnvelopeCrypto token seal."""
        parsed = urlparse(payload.base_url.strip())
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            raise ValueError("base_url must be a valid http:// or https:// control-plane URL")
        clean_url = payload.base_url.strip().rstrip("/")
        node_id = payload.id.strip() or f"site-{uuid.uuid4().hex[:8]}"
        raw_tok = payload.api_token.strip()
        enc_tok = (
            self._crypto.encrypt_secret(raw_tok, aad=f"fleet:{node_id}") if raw_tok else ""
        )
        node = FleetNodeOut(
            id=node_id,
            name=payload.name.strip(),
            region=payload.region.strip(),
            sector=payload.sector.strip(),
            base_url=clean_url,
            has_token=bool(enc_tok),
            status="unknown",
            created_at=datetime.now(UTC).isoformat(),
        )
        self._nodes[node_id] = node
        self._enc_tokens[node_id] = enc_tok
        await self._persist_node(node, enc_tok)
        return node

    async def delete_node(self, node_id: str) -> bool:
        """Remove a fleet node registration."""
        removed = self._nodes.pop(node_id, None)
        self._enc_tokens.pop(node_id, None)
        if removed is None:
            return False
        if self._pool is not None:
            try:
                async with self._pool.acquire() as conn:
                    await conn.execute("DELETE FROM pam_fleet_nodes WHERE id = $1", node_id)
            except Exception as exc:  # noqa: BLE001
                _logger.warning(f"[onepam-fleet] PG delete fallback: {exc}")
                if self.strict_persistent:
                    raise ControlPlaneStorageError(
                        subsystem="fleet",
                        operation="delete_node",
                        cause=str(exc),
                    ) from exc
        return True

    async def _fetch_remote_json(
        self,
        *,
        url: str,
        headers: dict[str, str],
        extra_ca_pems: list[str] | None = None,
    ) -> dict[str, Any]:
        ssl_ctx = build_ssl_context(self.verify_ssl, extra_ca_pems)

        async def _call() -> dict[str, Any]:
            async with httpx.AsyncClient(timeout=6.0, verify=ssl_ctx) as client:
                resp = await client.get(url, headers=headers)
                resp.raise_for_status()
                body = resp.json()
                return body if isinstance(body, dict) else {}

        return await async_retry(_call, max_attempts=2, base_delay=0.1, operation_name="fleet_poll")

    async def poll_node(
        self,
        node_id: str,
        *,
        extra_ca_pems: list[str] | None = None,
    ) -> FleetNodeOut:
        """Poll a single Airlock member instance for live health, version, FIPS, and metrics."""
        existing = self._nodes.get(node_id)
        if existing is None:
            raise KeyError(f"Fleet node '{node_id}' not found")

        headers: dict[str, str] = {"Accept": "application/json"}
        enc_tok = self._enc_tokens.get(node_id, "")
        if enc_tok:
            raw_tok = self._crypto.decrypt_secret(enc_tok, aad=f"fleet:{node_id}")
            headers["Authorization"] = f"Bearer {raw_tok}"

        now_iso = datetime.now(UTC).isoformat()
        try:
            health = await self._fetch_remote_json(
                url=f"{existing.base_url}/health",
                headers=headers,
                extra_ca_pems=extra_ca_pems,
            )
            meta: dict[str, Any] = {}
            fips_info: dict[str, Any] = {}
            try:
                meta = await self._fetch_remote_json(
                    url=f"{existing.base_url}/api/v1/meta",
                    headers=headers,
                    extra_ca_pems=extra_ca_pems,
                )
            except Exception:  # noqa: BLE001
                meta = {}
            if headers.get("Authorization"):
                try:
                    fips_info = await self._fetch_remote_json(
                        url=f"{existing.base_url}/api/v1/admin/fips/status",
                        headers=headers,
                        extra_ca_pems=extra_ca_pems,
                    )
                except Exception:  # noqa: BLE001
                    fips_info = {}

            raw_status = str(health.get("status") or "healthy").lower()
            node_status = "healthy" if raw_status in {"ok", "healthy", "up"} else "degraded"
            updated = existing.model_copy(
                update={
                    "status": node_status,
                    "version": str(
                        meta.get("version") or health.get("version") or existing.version
                    ),
                    "fips_enabled": bool(fips_info.get("fips_mode_enabled", existing.fips_enabled)),
                    "active_sessions": int(
                        health.get("active_sessions", existing.active_sessions)
                    ),
                    "edge_nodes_online": int(
                        health.get("edge_nodes_online", existing.edge_nodes_online)
                    ),
                    "last_error": "",
                    "last_polled_at": now_iso,
                }
            )
        except Exception as exc:  # noqa: BLE001
            updated = existing.model_copy(
                update={
                    "status": "unreachable",
                    "last_error": str(exc),
                    "last_polled_at": now_iso,
                }
            )
        self._nodes[node_id] = updated
        await self._persist_node(updated, enc_tok)
        return updated

    async def poll_all(
        self,
        *,
        extra_ca_pems: list[str] | None = None,
    ) -> FleetSummaryOut:
        """Poll all registered fleet sites sequentially and return updated rollup."""
        for node_id in list(self._nodes.keys()):
            await self.poll_node(node_id, extra_ca_pems=extra_ca_pems)
        return self.summary()
