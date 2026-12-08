"""PostgreSQL 18 persistent Onboarding Kanban store."""

from __future__ import annotations

import json

import asyncpg

from onepam.board.catalog import (
    BoardBlueprint,
    BoardCard,
    BoardLink,
    build_default_onboarding_board,
)
from onepam.core.logging import get_logger

_logger = get_logger(__name__)

BOARD_SCHEMA_STATEMENTS: tuple[str, ...] = (
    """
    CREATE TABLE IF NOT EXISTS pam_board_cards (
        id TEXT PRIMARY KEY,
        column_id TEXT NOT NULL,
        sort_order INT NOT NULL DEFAULT 0,
        title TEXT NOT NULL,
        subtitle TEXT NOT NULL DEFAULT '',
        zone TEXT NOT NULL DEFAULT 'eu-prod',
        protocol TEXT NOT NULL DEFAULT 'SSH/SFTP',
        auth_mode TEXT NOT NULL DEFAULT 'Single-Use Token',
        sentinel_policy TEXT NOT NULL DEFAULT 'STEP_UP',
        status TEXT NOT NULL DEFAULT 'onboarding',
        tags JSONB NOT NULL DEFAULT '[]'::jsonb,
        linked_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
        graph_node_id TEXT,
        notes TEXT NOT NULL DEFAULT ''
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS pam_board_links (
        source_card_id TEXT NOT NULL,
        target_card_id TEXT NOT NULL,
        label TEXT NOT NULL,
        protocol TEXT NOT NULL,
        PRIMARY KEY (source_card_id, target_card_id)
    );
    """,
)


class BoardStore:
    """Persists 5-column Onboarding Kanban cards and relationship links in PG 18."""

    def __init__(self, *, organization: str) -> None:
        self.organization = organization
        self._pool: asyncpg.Pool | None = None
        self._blueprint: BoardBlueprint = build_default_onboarding_board(organization=organization)
        self._blueprint = self._blueprint.model_copy(update={"editable_mode": "persisted"})

    def attach_pool(self, pool: asyncpg.Pool | None) -> None:
        """Attach shared PostgreSQL connection pool."""
        self._pool = pool

    async def ensure_schema_and_seed(self) -> None:
        """Create Kanban tables, seed defaults if empty, or hydrate persisted cards."""
        if self._pool is None:
            return
        async with self._pool.acquire() as conn:
            for stmt in BOARD_SCHEMA_STATEMENTS:
                await conn.execute(stmt)
            count = int(await conn.fetchval("SELECT count(*) FROM pam_board_cards"))
            if count == 0:
                await self._write_blueprint_to_db(conn, self._blueprint)
            else:
                await self._load_blueprint_from_db(conn)

    async def _load_blueprint_from_db(self, conn: asyncpg.Connection) -> None:
        """Hydrate Onboarding Kanban cards and relationship links from PostgreSQL."""
        rows = await conn.fetch(
            """
            SELECT id, column_id, sort_order, title, subtitle, zone, protocol,
                   auth_mode, sentinel_policy, status, tags, linked_ids, graph_node_id, notes
            FROM pam_board_cards
            ORDER BY column_id ASC, sort_order ASC, id ASC
            """
        )
        cards_by_col: dict[str, list[BoardCard]] = {}
        for row in rows:
            raw_tags = row["tags"]
            raw_linked = row["linked_ids"]
            tags = json.loads(raw_tags) if isinstance(raw_tags, str) else list(raw_tags or [])
            linked = (
                json.loads(raw_linked) if isinstance(raw_linked, str) else list(raw_linked or [])
            )
            card = BoardCard(
                id=row["id"],
                column=row["column_id"],
                title=row["title"],
                subtitle=row["subtitle"],
                zone=row["zone"],
                protocol=row["protocol"],
                auth_mode=row["auth_mode"],
                sentinel_policy=row["sentinel_policy"],
                status=row["status"],
                tags=tags,
                linked_ids=linked,
                graph_node_id=row["graph_node_id"],
                notes=row["notes"],
            )
            cards_by_col.setdefault(card.column, []).append(card)

        link_rows = await conn.fetch(
            """
            SELECT source_card_id, target_card_id, label, protocol
            FROM pam_board_links
            ORDER BY source_card_id ASC, target_card_id ASC
            """
        )
        links = [
            BoardLink(
                source_card_id=row["source_card_id"],
                target_card_id=row["target_card_id"],
                label=row["label"],
                protocol=row["protocol"],
            )
            for row in link_rows
        ]
        updated_cols = [
            col.model_copy(update={"cards": cards_by_col.get(col.id, [])})
            for col in self._blueprint.columns
        ]
        self._blueprint = self._blueprint.model_copy(
            update={
                "columns": updated_cols,
                "links": links if links else self._blueprint.links,
                "editable_mode": "persisted",
            }
        )

    async def _write_blueprint_to_db(
        self, conn: asyncpg.Connection, blueprint: BoardBlueprint
    ) -> None:
        """Persist a full blueprint cleanly inside an open DB connection."""
        for col in blueprint.columns:
            for idx, card in enumerate(col.cards):
                await conn.execute(
                    """
                    INSERT INTO pam_board_cards (
                        id, column_id, sort_order, title, subtitle, zone, protocol,
                        auth_mode, sentinel_policy, status, tags, linked_ids, graph_node_id, notes
                    ) VALUES (
                        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12::jsonb, $13, $14
                    )
                    ON CONFLICT (id) DO UPDATE SET
                        column_id = EXCLUDED.column_id,
                        sort_order = EXCLUDED.sort_order,
                        title = EXCLUDED.title,
                        subtitle = EXCLUDED.subtitle,
                        zone = EXCLUDED.zone,
                        protocol = EXCLUDED.protocol,
                        auth_mode = EXCLUDED.auth_mode,
                        sentinel_policy = EXCLUDED.sentinel_policy,
                        status = EXCLUDED.status,
                        tags = EXCLUDED.tags,
                        linked_ids = EXCLUDED.linked_ids,
                        graph_node_id = EXCLUDED.graph_node_id,
                        notes = EXCLUDED.notes
                    """,
                    card.id,
                    col.id,
                    idx,
                    card.title,
                    card.subtitle,
                    card.zone,
                    card.protocol,
                    card.auth_mode,
                    card.sentinel_policy,
                    card.status,
                    json.dumps(card.tags),
                    json.dumps(card.linked_ids),
                    card.graph_node_id,
                    card.notes,
                )
        for link in blueprint.links:
            await conn.execute(
                """
                INSERT INTO pam_board_links (source_card_id, target_card_id, label, protocol)
                VALUES ($1, $2, $3, $4)
                ON CONFLICT (source_card_id, target_card_id) DO UPDATE SET
                    label = EXCLUDED.label,
                    protocol = EXCLUDED.protocol
                """,
                link.source_card_id,
                link.target_card_id,
                link.label,
                link.protocol,
            )

    def get_blueprint(self) -> BoardBlueprint:
        """Return the current persisted onboarding blueprint."""
        return self._blueprint

    async def upsert_card(self, card: BoardCard) -> BoardBlueprint:
        """Create or update an onboarding card in memory and PostgreSQL."""
        updated_cols = []
        for col in self._blueprint.columns:
            filtered = [c for c in col.cards if c.id != card.id]
            if col.id != card.column:
                updated_cols.append(col.model_copy(update={"cards": filtered}))
                continue
            exists = any(c.id == card.id for c in col.cards)
            new_cards = (
                [card if c.id == card.id else c for c in col.cards]
                if exists
                else [*filtered, card]
            )
            updated_cols.append(col.model_copy(update={"cards": new_cards}))
        self._blueprint = self._blueprint.model_copy(update={"columns": updated_cols})

        if self._pool is not None:
            try:
                async with self._pool.acquire() as conn:
                    await self._write_blueprint_to_db(conn, self._blueprint)
            except Exception as exc:  # noqa: BLE001
                _logger.warning(f"[onepam-api] BoardStore upsert_card error: {exc}")
        return self._blueprint

    async def delete_card(self, card_id: str) -> BoardBlueprint:
        """Remove a card by ID from the persisted board."""
        updated_cols = [
            col.model_copy(update={"cards": [c for c in col.cards if c.id != card_id]})
            for col in self._blueprint.columns
        ]
        self._blueprint = self._blueprint.model_copy(update={"columns": updated_cols})
        if self._pool is not None:
            async with self._pool.acquire() as conn:
                await conn.execute("DELETE FROM pam_board_cards WHERE id = $1", card_id)
        return self._blueprint

    async def reset_defaults(self) -> BoardBlueprint:
        """Reset Kanban cards and links back to clean-room client defaults."""
        default_bp = build_default_onboarding_board(organization=self.organization)
        self._blueprint = default_bp.model_copy(update={"editable_mode": "persisted"})
        if self._pool is not None:
            async with self._pool.acquire() as conn:
                await conn.execute("DELETE FROM pam_board_cards")
                await conn.execute("DELETE FROM pam_board_links")
                await self._write_blueprint_to_db(conn, self._blueprint)
        return self._blueprint

    async def replace_blueprint(self, blueprint: BoardBlueprint) -> BoardBlueprint:
        """Replace current Kanban blueprint from a portable client import bundle."""
        self._blueprint = blueprint.model_copy(update={"editable_mode": "persisted"})
        if self._pool is not None:
            async with self._pool.acquire() as conn:
                await conn.execute("DELETE FROM pam_board_cards")
                await conn.execute("DELETE FROM pam_board_links")
                await self._write_blueprint_to_db(conn, self._blueprint)
        return self._blueprint
