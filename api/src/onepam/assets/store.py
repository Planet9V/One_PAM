"""Single-tenant PostgreSQL 18 ltree asset hierarchy, zones, and protocol inventory."""

from __future__ import annotations

import json
import re
import uuid
from typing import TYPE_CHECKING, Any

import asyncpg
from pydantic import BaseModel, Field

if TYPE_CHECKING:
    from onepam.packs.schema import SectorPack

ASSET_SCHEMA_STATEMENTS: tuple[str, ...] = (
    """
    CREATE TABLE IF NOT EXISTS pam_asset_nodes (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        path ltree NOT NULL,
        zone TEXT NOT NULL
    );
    """,
    """
    CREATE INDEX IF NOT EXISTS idx_pam_asset_nodes_path_gist
        ON pam_asset_nodes USING gist (path);
    """,
    """
    CREATE TABLE IF NOT EXISTS pam_assets (
        id TEXT PRIMARY KEY,
        node_id TEXT NOT NULL REFERENCES pam_asset_nodes(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        address TEXT NOT NULL,
        zone TEXT NOT NULL,
        gateway TEXT NOT NULL DEFAULT 'koko-eu-bastion',
        protocols JSONB NOT NULL DEFAULT '[]'::jsonb,
        platform TEXT NOT NULL,
        criticality INT NOT NULL DEFAULT 50,
        read_only BOOLEAN NOT NULL DEFAULT FALSE,
        http_url TEXT NOT NULL DEFAULT '',
        serial_host TEXT NOT NULL DEFAULT '',
        serial_port INT NOT NULL DEFAULT 0,
        historian_engine TEXT NOT NULL DEFAULT '',
        historian_dsn_ref TEXT NOT NULL DEFAULT '',
        ssh_host_key_fingerprint TEXT NOT NULL DEFAULT '',
        rotation_protocol TEXT NOT NULL DEFAULT '',
        rotation_meta JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    """,
    """
    ALTER TABLE pam_assets
        ADD COLUMN IF NOT EXISTS read_only BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS http_url TEXT NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS serial_host TEXT NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS serial_port INT NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS historian_engine TEXT NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS historian_dsn_ref TEXT NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS ssh_host_key_fingerprint TEXT NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS rotation_protocol TEXT NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS rotation_meta JSONB NOT NULL DEFAULT '{}'::jsonb;
    """,
)


class AssetTreeNode(BaseModel):
    """Single-tenant PostgreSQL ``ltree`` organizational tree node."""

    id: str
    name: str
    path: str
    zone: str


class AssetOut(BaseModel):
    """Protected infrastructure asset managed by Eigenia Airlock."""

    id: str
    node_id: str
    name: str
    address: str
    zone: str
    gateway: str
    protocols: list[str] = Field(default_factory=list)
    platform: str
    criticality: int = Field(ge=0, le=100)
    read_only: bool = False
    http_url: str = ""
    serial_host: str = ""
    serial_port: int = 0
    historian_engine: str = ""
    historian_dsn_ref: str = ""
    ssh_host_key_fingerprint: str = ""
    rotation_protocol: str = ""
    rotation_meta: dict[str, Any] = Field(default_factory=dict)


def _seed_nodes() -> list[AssetTreeNode]:
    return [
        AssetTreeNode(id="node-root", name="Eigenia Infrastructure", path="eigenia", zone="corp"),
        AssetTreeNode(
            id="node-eu-prod",
            name="EU Production",
            path="eigenia.eu_prod",
            zone="eu-prod",
        ),
        AssetTreeNode(
            id="node-ot-scada",
            name="OT-SCADA Plants",
            path="eigenia.ot_scada",
            zone="ot-scada",
        ),
        AssetTreeNode(
            id="node-dmz",
            name="DMZ Gateways",
            path="eigenia.dmz",
            zone="dmz",
        ),
    ]


def _seed_assets() -> list[AssetOut]:
    return [
        AssetOut(
            id="ast:pg-core",
            node_id="node-eu-prod",
            name="EU-Prod Postgres 18 Core",
            address="10.20.4.18:5432",
            zone="eu-prod",
            gateway="koko-eu-bastion",
            protocols=["PostgreSQL 18", "SSH/SFTP"],
            platform="PostgreSQL",
            criticality=95,
        ),
        AssetOut(
            id="ast:k8s-ctrl",
            node_id="node-eu-prod",
            name="K8s Control Plane",
            address="10.20.8.10:6443",
            zone="eu-prod",
            gateway="koko-eu-bastion",
            protocols=["Kubernetes API", "SSH/SFTP"],
            platform="Kubernetes",
            criticality=90,
        ),
        AssetOut(
            id="ast:scada-hmi",
            node_id="node-ot-scada",
            name="OT Substation HMI",
            address="172.30.2.50:3389",
            zone="ot-scada",
            gateway="ot-airgap-gw",
            protocols=["RDP (guacd)", "VNC", "SSH"],
            platform="Windows/OT",
            criticality=100,
        ),
        AssetOut(
            id="ast:erp-mssql",
            node_id="node-eu-prod",
            name="SAP Finance MSSQL",
            address="10.20.6.40:1433",
            zone="eu-prod",
            gateway="koko-eu-bastion",
            protocols=["SQL Server", "HTTP Admin"],
            platform="MSSQL",
            criticality=85,
        ),
    ]


class AssetStore:
    """Pooled PostgreSQL ``ltree`` asset store with deterministic defaults for unit tests."""

    def __init__(self) -> None:
        self._pool: asyncpg.Pool | None = None
        self._nodes: dict[str, AssetTreeNode] = {n.id: n for n in _seed_nodes()}
        self._assets: dict[str, AssetOut] = {a.id: a for a in _seed_assets()}

    def attach_pool(self, pool: asyncpg.Pool | None) -> None:
        """Attach shared PostgreSQL pool."""
        self._pool = pool

    def apply_sector_pack(self, pack: SectorPack) -> None:
        """Replace baseline zone hierarchy and asset inventory from a SectorPack."""
        self._nodes = {
            node.id: AssetTreeNode(
                id=node.id,
                name=node.name,
                path=node.path,
                zone=node.zone,
            )
            for node in pack.nodes
        }
        self._assets = {
            spec.id: AssetOut(
                id=spec.id,
                node_id=spec.node_id,
                name=spec.name,
                address=spec.address,
                zone=spec.zone,
                gateway=spec.gateway,
                protocols=list(spec.protocols),
                platform=spec.platform,
                criticality=spec.criticality,
                read_only=spec.read_only,
                http_url=spec.http_url,
                serial_host=spec.serial_host,
                serial_port=spec.serial_port,
                historian_engine=spec.historian_engine,
                historian_dsn_ref=spec.historian_dsn_ref,
                ssh_host_key_fingerprint=spec.ssh_host_key_fingerprint,
                rotation_protocol=spec.rotation_protocol,
                rotation_meta=dict(spec.rotation_meta),
            )
            for spec in pack.assets
        }

    async def ensure_schema_and_seed(self) -> None:
        """Create ``ltree`` schema and seed baseline nodes and assets."""
        if self._pool is None:
            return

        async with self._pool.acquire() as conn:
            for stmt in ASSET_SCHEMA_STATEMENTS:
                await conn.execute(stmt)
            for node in self._nodes.values():
                await conn.execute(
                    """
                    INSERT INTO pam_asset_nodes (id, name, path, zone)
                    VALUES ($1, $2, $3::ltree, $4)
                    ON CONFLICT (id) DO NOTHING
                    """,
                    node.id,
                    node.name,
                    node.path,
                    node.zone,
                )
            for asset in self._assets.values():
                await conn.execute(
                    """
                    INSERT INTO pam_assets (
                        id, node_id, name, address, zone, gateway, protocols, platform, criticality,
                        read_only, http_url, serial_host, serial_port,
                        historian_engine, historian_dsn_ref, ssh_host_key_fingerprint,
                        rotation_protocol, rotation_meta
                    ) VALUES (
                        $1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9,
                        $10, $11, $12, $13, $14, $15, $16, $17, $18::jsonb
                    )
                    ON CONFLICT (id) DO NOTHING
                    """,
                    asset.id,
                    asset.node_id,
                    asset.name,
                    asset.address,
                    asset.zone,
                    asset.gateway,
                    json.dumps(asset.protocols),
                    asset.platform,
                    asset.criticality,
                    asset.read_only,
                    asset.http_url,
                    asset.serial_host,
                    asset.serial_port,
                    asset.historian_engine,
                    asset.historian_dsn_ref,
                    asset.ssh_host_key_fingerprint,
                    asset.rotation_protocol,
                    json.dumps(asset.rotation_meta),
                )
            node_rows = await conn.fetch(
                "SELECT id, name, path::text AS path, zone FROM pam_asset_nodes ORDER BY path ASC"
            )
            for row in node_rows:
                self._nodes[row["id"]] = AssetTreeNode(
                    id=row["id"],
                    name=row["name"],
                    path=row["path"],
                    zone=row["zone"],
                )
            asset_rows = await conn.fetch(
                """
                SELECT id, node_id, name, address, zone, gateway, protocols, platform, criticality,
                       read_only, http_url, serial_host, serial_port,
                       historian_engine, historian_dsn_ref, ssh_host_key_fingerprint,
                       rotation_protocol, rotation_meta
                FROM pam_assets
                ORDER BY created_at ASC, id ASC
                """
            )
            for row in asset_rows:
                raw_proto = row["protocols"]
                protocols = (
                    json.loads(raw_proto)
                    if isinstance(raw_proto, str)
                    else list(raw_proto or [])
                )
                raw_meta = row.get("rotation_meta") if hasattr(row, "get") else row["rotation_meta"]
                rotation_meta = (
                    json.loads(raw_meta)
                    if isinstance(raw_meta, str)
                    else dict(raw_meta or {})
                )
                self._assets[row["id"]] = AssetOut(
                    id=row["id"],
                    node_id=row["node_id"],
                    name=row["name"],
                    address=row["address"],
                    zone=row["zone"],
                    gateway=row["gateway"],
                    protocols=protocols,
                    platform=row["platform"],
                    criticality=row["criticality"],
                    read_only=bool(row.get("read_only", False))
                    if hasattr(row, "get")
                    else bool(row["read_only"]),
                    http_url=str(row.get("http_url", ""))
                    if hasattr(row, "get")
                    else str(row["http_url"] or ""),
                    serial_host=str(row.get("serial_host", ""))
                    if hasattr(row, "get")
                    else str(row["serial_host"] or ""),
                    serial_port=int(row.get("serial_port", 0))
                    if hasattr(row, "get")
                    else int(row["serial_port"] or 0),
                    historian_engine=str(row.get("historian_engine", ""))
                    if hasattr(row, "get")
                    else str(row["historian_engine"] or ""),
                    historian_dsn_ref=str(row.get("historian_dsn_ref", ""))
                    if hasattr(row, "get")
                    else str(row["historian_dsn_ref"] or ""),
                    ssh_host_key_fingerprint=str(row.get("ssh_host_key_fingerprint", ""))
                    if hasattr(row, "get")
                    else str(row["ssh_host_key_fingerprint"] or ""),
                    rotation_protocol=str(row.get("rotation_protocol", ""))
                    if hasattr(row, "get")
                    else str(row["rotation_protocol"] or ""),
                    rotation_meta=rotation_meta,
                )

    def list_tree(self) -> list[AssetTreeNode]:
        """Return the ordered ``ltree`` node hierarchy."""
        return sorted(self._nodes.values(), key=lambda n: n.path)

    def list_assets(self, *, zone: str | None = None, node_id: str | None = None) -> list[AssetOut]:
        """List protected infrastructure assets optionally filtered by zone or node."""
        items = list(self._assets.values())
        if zone:
            items = [a for a in items if a.zone == zone]
        if node_id:
            items = [a for a in items if a.node_id == node_id]
        return items

    def get_asset(self, asset_id: str) -> AssetOut | None:
        """Look up a single asset by ID."""
        return self._assets.get(asset_id)

    async def create_asset(self, asset: AssetOut) -> AssetOut:
        """Create or update an asset in memory and PostgreSQL."""
        if not asset.id:
            asset = asset.model_copy(update={"id": f"ast:{uuid.uuid4().hex[:8]}"})
        self._assets[asset.id] = asset
        if self._pool is not None:
            async with self._pool.acquire() as conn:
                await conn.execute(
                    """
                    INSERT INTO pam_assets (
                        id, node_id, name, address, zone, gateway, protocols, platform, criticality,
                        read_only, http_url, serial_host, serial_port,
                        historian_engine, historian_dsn_ref, ssh_host_key_fingerprint,
                        rotation_protocol, rotation_meta
                    ) VALUES (
                        $1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9,
                        $10, $11, $12, $13, $14, $15, $16, $17, $18::jsonb
                    )
                    ON CONFLICT (id) DO UPDATE SET
                        name = EXCLUDED.name,
                        address = EXCLUDED.address,
                        zone = EXCLUDED.zone,
                        gateway = EXCLUDED.gateway,
                        protocols = EXCLUDED.protocols,
                        platform = EXCLUDED.platform,
                        criticality = EXCLUDED.criticality,
                        read_only = EXCLUDED.read_only,
                        http_url = EXCLUDED.http_url,
                        serial_host = EXCLUDED.serial_host,
                        serial_port = EXCLUDED.serial_port,
                        historian_engine = EXCLUDED.historian_engine,
                        historian_dsn_ref = EXCLUDED.historian_dsn_ref,
                        ssh_host_key_fingerprint = EXCLUDED.ssh_host_key_fingerprint,
                        rotation_protocol = EXCLUDED.rotation_protocol,
                        rotation_meta = EXCLUDED.rotation_meta
                    """,
                    asset.id,
                    asset.node_id,
                    asset.name,
                    asset.address,
                    asset.zone,
                    asset.gateway,
                    json.dumps(asset.protocols),
                    asset.platform,
                    asset.criticality,
                    asset.read_only,
                    asset.http_url,
                    asset.serial_host,
                    asset.serial_port,
                    asset.historian_engine,
                    asset.historian_dsn_ref,
                    asset.ssh_host_key_fingerprint,
                    asset.rotation_protocol,
                    json.dumps(asset.rotation_meta),
                )
        return asset

    @staticmethod
    def validate_ltree_path(path: str) -> str:
        """Validate a PostgreSQL ``ltree`` label path."""
        cleaned = path.strip()
        if not re.fullmatch(r"[A-Za-z0-9_]+(\.[A-Za-z0-9_]+)*", cleaned):
            raise ValueError(
                f"Invalid ltree path '{path}'; expected dot-separated "
                "alphanumeric/underscore labels"
            )
        return cleaned

    def get_node(self, node_id: str) -> AssetTreeNode | None:
        """Look up a single ``ltree`` tree node by ID."""
        return self._nodes.get(node_id)

    async def upsert_node(self, node: AssetTreeNode) -> AssetTreeNode:
        """Create or update a PostgreSQL ``ltree`` organizational tree node."""
        valid_path = self.validate_ltree_path(node.path)
        clean_id = node.id.strip() or f"node-{uuid.uuid4().hex[:8]}"
        saved = node.model_copy(update={"id": clean_id, "path": valid_path})
        self._nodes[saved.id] = saved
        if self._pool is not None:
            async with self._pool.acquire() as conn:
                await conn.execute(
                    """
                    INSERT INTO pam_asset_nodes (id, name, path, zone)
                    VALUES ($1, $2, $3::ltree, $4)
                    ON CONFLICT (id) DO UPDATE SET
                        name = EXCLUDED.name,
                        path = EXCLUDED.path,
                        zone = EXCLUDED.zone
                    """,
                    saved.id,
                    saved.name,
                    saved.path,
                    saved.zone,
                )
        return saved

    async def delete_node(self, node_id: str) -> bool:
        """Delete an ``ltree`` node (and cascade-remove child assets in memory/PG)."""
        existed = self._nodes.pop(node_id, None) is not None
        child_ids = [aid for aid, a in self._assets.items() if a.node_id == node_id]
        for aid in child_ids:
            self._assets.pop(aid, None)
        if self._pool is not None:
            async with self._pool.acquire() as conn:
                res = await conn.execute("DELETE FROM pam_asset_nodes WHERE id = $1", node_id)
                if isinstance(res, str) and res.endswith("1"):
                    existed = True
        return existed

    async def delete_asset(self, asset_id: str) -> bool:
        """Delete a protected asset from memory and PG18 ``pam_assets``."""
        existed = self._assets.pop(asset_id, None) is not None
        if self._pool is not None:
            async with self._pool.acquire() as conn:
                res = await conn.execute("DELETE FROM pam_assets WHERE id = $1", asset_id)
                if isinstance(res, str) and res.endswith("1"):
                    existed = True
        return existed
