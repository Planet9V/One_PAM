"""PostgreSQL-backed store for enrolled outbound-only ``airlock-edge`` OT connectors."""

from __future__ import annotations

import hashlib
import hmac
import json
import secrets
import uuid
from datetime import UTC, datetime

import asyncpg
from pydantic import BaseModel, Field

from onepam.core.errors import ControlPlaneStorageError
from onepam.core.logging import get_logger

_logger = get_logger(__name__)

EDGE_SCHEMA_STATEMENTS: tuple[str, ...] = (
    """
    CREATE TABLE IF NOT EXISTS pam_edge_nodes (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        zone TEXT NOT NULL,
        ltree_prefix TEXT NOT NULL DEFAULT 'eigenia',
        token_hash TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'enrolled',
        agent_version TEXT NOT NULL DEFAULT '',
        remote_addr TEXT NOT NULL DEFAULT '',
        capabilities JSONB NOT NULL DEFAULT '[]'::jsonb,
        allowed_cidrs JSONB NOT NULL DEFAULT '[]'::jsonb,
        last_heartbeat_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        revoked_at TIMESTAMPTZ
    );
    """,
)


def _hash_edge_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


class EdgeNodeOut(BaseModel):
    """Sanitized ``airlock-edge`` connector metadata (never exposes secret token)."""

    id: str
    name: str
    zone: str
    ltree_prefix: str = "eigenia"
    status: str = "enrolled"
    agent_version: str = ""
    remote_addr: str = ""
    capabilities: list[str] = Field(default_factory=list)
    allowed_cidrs: list[str] = Field(default_factory=list)
    last_heartbeat_at: str | None = None
    created_at: str = ""
    revoked_at: str | None = None
    active_streams: int = 0


class EdgeNodeCreateIn(BaseModel):
    """Enrollment payload to register a new outbound-only ``airlock-edge`` connector."""

    id: str = ""
    name: str = Field(min_length=1, max_length=128)
    zone: str = Field(min_length=1, max_length=64)
    ltree_prefix: str = Field(default="eigenia", min_length=1, max_length=128)
    allowed_cidrs: list[str] = Field(default_factory=list)


class EdgeNodeEnrolledOut(BaseModel):
    """Enrollment response carrying the one-time bearer token and launch commands."""

    node: EdgeNodeOut
    enrollment_token: str
    ws_path: str
    docker_command: str
    cli_command: str


def _build_launch_commands(
    node_id: str, token: str, ws_base: str = "wss://airlock.example.local"
) -> tuple[str, str]:
    ws_url = f"{ws_base.rstrip('/')}/ws/edge/{node_id}"
    docker_cmd = (
        f"docker run -d --name airlock-edge-{node_id} --restart unless-stopped "
        f"--cap-drop=ALL --security-opt=no-new-privileges:true "
        f"-e AIRLOCK_EDGE_NODE_ID={node_id} "
        f"-e AIRLOCK_EDGE_TOKEN={token} "
        f"-e AIRLOCK_EDGE_URL={ws_base.rstrip('/')} "
        f"eigenia/airlock-api:2.3.0 python -m onepam.edge.agent"
    )
    cli_cmd = (
        f"AIRLOCK_EDGE_NODE_ID={node_id} AIRLOCK_EDGE_TOKEN={token} "
        f"AIRLOCK_EDGE_URL={ws_base.rstrip('/')} python -m onepam.edge.agent "
        f"# dials outbound -> {ws_url}"
    )
    return docker_cmd, cli_cmd


class EdgeNodeStore:
    """Manages enrollment, token verification, heartbeats, and revocation for edge tunnels."""

    def __init__(self, *, strict_persistent: bool = False) -> None:
        self.strict_persistent = strict_persistent
        self._pool: asyncpg.Pool | None = None
        self._nodes: dict[str, EdgeNodeOut] = {}
        self._token_hashes: dict[str, str] = {}

    def attach_pool(self, pool: asyncpg.Pool | None) -> None:
        """Attach shared ``asyncpg.Pool`` for ``pam_edge_nodes`` persistence."""
        self._pool = pool

    async def ensure_schema_and_load(self) -> None:
        """Create ``pam_edge_nodes`` table if missing and hydrate registered nodes."""
        if self._pool is None:
            return
        try:
            async with self._pool.acquire() as conn:
                for stmt in EDGE_SCHEMA_STATEMENTS:
                    await conn.execute(stmt)
                rows = await conn.fetch(
                    """
                    SELECT id, name, zone, ltree_prefix, token_hash, status, agent_version,
                           remote_addr, capabilities, allowed_cidrs, last_heartbeat_at,
                           created_at, revoked_at
                    FROM pam_edge_nodes
                    ORDER BY created_at DESC, id ASC
                    """
                )
            loaded: dict[str, EdgeNodeOut] = {}
            hashes: dict[str, str] = {}
            for row in rows:
                caps_raw = row["capabilities"]
                cidrs_raw = row["allowed_cidrs"]
                node = EdgeNodeOut(
                    id=str(row["id"]),
                    name=str(row["name"]),
                    zone=str(row["zone"]),
                    ltree_prefix=str(row["ltree_prefix"]),
                    status=str(row["status"]),
                    agent_version=str(row["agent_version"] or ""),
                    remote_addr=str(row["remote_addr"] or ""),
                    capabilities=list(
                        json.loads(caps_raw) if isinstance(caps_raw, str) else (caps_raw or [])
                    ),
                    allowed_cidrs=list(
                        json.loads(cidrs_raw)
                        if isinstance(cidrs_raw, str)
                        else (cidrs_raw or [])
                    ),
                    last_heartbeat_at=(
                        row["last_heartbeat_at"].astimezone(UTC).isoformat()
                        if isinstance(row["last_heartbeat_at"], datetime)
                        else None
                    ),
                    created_at=(
                        row["created_at"].astimezone(UTC).isoformat()
                        if isinstance(row["created_at"], datetime)
                        else str(row["created_at"] or "")
                    ),
                    revoked_at=(
                        row["revoked_at"].astimezone(UTC).isoformat()
                        if isinstance(row["revoked_at"], datetime)
                        else None
                    ),
                )
                loaded[node.id] = node
                hashes[node.id] = str(row["token_hash"])
            self._nodes = loaded
            self._token_hashes = hashes
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-edge] EdgeNodeStore PG load fallback: {exc}")
            if self.strict_persistent:
                raise ControlPlaneStorageError(
                    subsystem="edge_store",
                    operation="ensure_schema_and_load",
                    cause=str(exc),
                ) from exc

    async def _persist_node(self, node: EdgeNodeOut, token_hash: str) -> None:
        if self._pool is None:
            return
        try:
            last_hb = (
                datetime.fromisoformat(node.last_heartbeat_at)
                if node.last_heartbeat_at
                else None
            )
            revoked = datetime.fromisoformat(node.revoked_at) if node.revoked_at else None
            async with self._pool.acquire() as conn:
                await conn.execute(
                    """
                    INSERT INTO pam_edge_nodes (
                        id, name, zone, ltree_prefix, token_hash, status, agent_version,
                        remote_addr, capabilities, allowed_cidrs, last_heartbeat_at, revoked_at
                    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb, $11, $12)
                    ON CONFLICT (id) DO UPDATE SET
                        name = EXCLUDED.name,
                        zone = EXCLUDED.zone,
                        ltree_prefix = EXCLUDED.ltree_prefix,
                        token_hash = EXCLUDED.token_hash,
                        status = EXCLUDED.status,
                        agent_version = EXCLUDED.agent_version,
                        remote_addr = EXCLUDED.remote_addr,
                        capabilities = EXCLUDED.capabilities,
                        allowed_cidrs = EXCLUDED.allowed_cidrs,
                        last_heartbeat_at = EXCLUDED.last_heartbeat_at,
                        revoked_at = EXCLUDED.revoked_at
                    """,
                    node.id,
                    node.name,
                    node.zone,
                    node.ltree_prefix,
                    token_hash,
                    node.status,
                    node.agent_version,
                    node.remote_addr,
                    json.dumps(node.capabilities),
                    json.dumps(node.allowed_cidrs),
                    last_hb,
                    revoked,
                )
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-edge] EdgeNodeStore persist error: {exc}")
            if self.strict_persistent:
                raise ControlPlaneStorageError(
                    subsystem="edge_store",
                    operation="persist_node",
                    cause=str(exc),
                ) from exc

    async def create_node(
        self,
        payload: EdgeNodeCreateIn,
        *,
        public_url: str = "http://localhost:4600",
    ) -> EdgeNodeEnrolledOut:
        """Enroll a new edge connector and return a one-time enrollment token."""
        node_id = payload.id.strip() or f"edge-{uuid.uuid4().hex[:10]}"
        raw_token = f"airlock_edge_{secrets.token_urlsafe(32)}"
        token_hash = _hash_edge_token(raw_token)
        now_iso = datetime.now(UTC).isoformat()
        node = EdgeNodeOut(
            id=node_id,
            name=payload.name.strip(),
            zone=payload.zone.strip(),
            ltree_prefix=payload.ltree_prefix.strip() or "eigenia",
            status="enrolled",
            allowed_cidrs=[c.strip() for c in payload.allowed_cidrs if c.strip()],
            created_at=now_iso,
        )
        self._nodes[node.id] = node
        self._token_hashes[node.id] = token_hash
        await self._persist_node(node, token_hash)

        ws_base = (
            public_url.replace("https://", "wss://").replace("http://", "ws://").rstrip("/")
        )
        docker_cmd, cli_cmd = _build_launch_commands(node.id, raw_token, ws_base=ws_base)
        return EdgeNodeEnrolledOut(
            node=node,
            enrollment_token=raw_token,
            ws_path=f"/ws/edge/{node.id}",
            docker_command=docker_cmd,
            cli_command=cli_cmd,
        )

    async def rotate_token(
        self,
        node_id: str,
        *,
        public_url: str = "http://localhost:4600",
    ) -> EdgeNodeEnrolledOut:
        """Issue a fresh enrollment token for ``node_id`` and invalidate prior tokens."""
        existing = self._nodes.get(node_id)
        if existing is None:
            raise KeyError(f"Edge node '{node_id}' not found")
        raw_token = f"airlock_edge_{secrets.token_urlsafe(32)}"
        token_hash = _hash_edge_token(raw_token)
        updated = existing.model_copy(
            update={"status": "enrolled", "revoked_at": None}
        )
        self._nodes[node_id] = updated
        self._token_hashes[node_id] = token_hash
        await self._persist_node(updated, token_hash)

        ws_base = (
            public_url.replace("https://", "wss://").replace("http://", "ws://").rstrip("/")
        )
        docker_cmd, cli_cmd = _build_launch_commands(updated.id, raw_token, ws_base=ws_base)
        return EdgeNodeEnrolledOut(
            node=updated,
            enrollment_token=raw_token,
            ws_path=f"/ws/edge/{updated.id}",
            docker_command=docker_cmd,
            cli_command=cli_cmd,
        )

    def authenticate_token(self, node_id: str, raw_token: str) -> EdgeNodeOut | None:
        """Validate ``raw_token`` for ``node_id`` using constant-time SHA-256 comparison."""
        node = self._nodes.get(node_id)
        expected_hash = self._token_hashes.get(node_id, "")
        if node is None or not expected_hash or not raw_token:
            return None
        if node.status == "revoked" or node.revoked_at is not None:
            return None
        actual_hash = _hash_edge_token(raw_token.strip())
        if not hmac.compare_digest(expected_hash, actual_hash):
            return None
        return node

    async def mark_online(
        self,
        node_id: str,
        *,
        agent_version: str = "",
        remote_addr: str = "",
        capabilities: list[str] | None = None,
    ) -> EdgeNodeOut | None:
        """Mark an authenticated edge node online and persist connection metadata."""
        node = self._nodes.get(node_id)
        if node is None:
            return None
        now_iso = datetime.now(UTC).isoformat()
        updated = node.model_copy(
            update={
                "status": "online",
                "agent_version": agent_version or node.agent_version,
                "remote_addr": remote_addr or node.remote_addr,
                "capabilities": list(capabilities) if capabilities else node.capabilities,
                "last_heartbeat_at": now_iso,
            }
        )
        self._nodes[node_id] = updated
        await self._persist_node(updated, self._token_hashes.get(node_id, ""))
        return updated

    async def record_heartbeat(
        self,
        node_id: str,
        *,
        agent_version: str = "",
    ) -> EdgeNodeOut | None:
        """Refresh ``last_heartbeat_at`` for an active edge node."""
        node = self._nodes.get(node_id)
        if node is None or node.status == "revoked":
            return None
        updated = node.model_copy(
            update={
                "status": "online",
                "agent_version": agent_version or node.agent_version,
                "last_heartbeat_at": datetime.now(UTC).isoformat(),
            }
        )
        self._nodes[node_id] = updated
        await self._persist_node(updated, self._token_hashes.get(node_id, ""))
        return updated

    async def mark_offline(self, node_id: str) -> EdgeNodeOut | None:
        """Transition a connected edge node back to ``offline`` unless revoked."""
        node = self._nodes.get(node_id)
        if node is None or node.status == "revoked":
            return node
        updated = node.model_copy(update={"status": "offline"})
        self._nodes[node_id] = updated
        await self._persist_node(updated, self._token_hashes.get(node_id, ""))
        return updated

    async def revoke_node(self, node_id: str) -> EdgeNodeOut:
        """Permanently revoke an edge node's enrollment token and mark status revoked."""
        node = self._nodes.get(node_id)
        if node is None:
            raise KeyError(f"Edge node '{node_id}' not found")
        updated = node.model_copy(
            update={
                "status": "revoked",
                "revoked_at": datetime.now(UTC).isoformat(),
            }
        )
        self._nodes[node_id] = updated
        self._token_hashes[node_id] = ""
        await self._persist_node(updated, "")
        return updated

    async def delete_node(self, node_id: str) -> bool:
        """Remove an edge node registration."""
        existed = self._nodes.pop(node_id, None) is not None
        self._token_hashes.pop(node_id, None)
        if self._pool is not None:
            try:
                async with self._pool.acquire() as conn:
                    res = await conn.execute("DELETE FROM pam_edge_nodes WHERE id = $1", node_id)
                    if isinstance(res, str) and res.endswith("1"):
                        existed = True
            except Exception as exc:  # noqa: BLE001
                _logger.warning(f"[onepam-edge] EdgeNodeStore delete error: {exc}")
                if self.strict_persistent:
                    raise ControlPlaneStorageError(
                        subsystem="edge_store",
                        operation="delete_node",
                        cause=str(exc),
                    ) from exc
        return existed

    def list_nodes(self) -> list[EdgeNodeOut]:
        """List all enrolled, online, offline, and revoked edge nodes."""
        return sorted(self._nodes.values(), key=lambda n: n.created_at, reverse=True)

    def get_node(self, node_id: str) -> EdgeNodeOut | None:
        """Fetch an edge node by ID."""
        return self._nodes.get(node_id)

    def find_online_node_for_zone(self, zone: str) -> EdgeNodeOut | None:
        """Return an online edge connector registered for ``zone``, if available."""
        for node in self._nodes.values():
            if node.status == "online" and node.zone == zone:
                return node
        return None
