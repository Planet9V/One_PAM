"""PostgreSQL 18 + pgvector hybrid semantic & full-text session history store."""

from __future__ import annotations

import json
import sys
import uuid
from contextlib import asynccontextmanager
from typing import Any

import asyncpg

from onepam.core.health import _to_asyncpg_dsn
from onepam.core.retry import async_retry
from onepam.search.embedder import Qwen3Embedder, format_pgvector
from onepam.search.models import (
    SearchHitOut,
    SearchQueryIn,
    SearchResponseOut,
    SearchStatusOut,
    SessionDetailOut,
    SessionEventOut,
    SessionIngestIn,
    SessionSummaryOut,
)
from onepam.search.seed import build_catalog_documents, build_seed_sessions
from onepam.sentinel.rules import evaluate_command_risk

_SCHEMA_STATEMENTS: tuple[str, ...] = (
    "CREATE EXTENSION IF NOT EXISTS vector;",
    "CREATE EXTENSION IF NOT EXISTS ltree;",
    "CREATE EXTENSION IF NOT EXISTS pgcrypto;",
    """
    CREATE TABLE IF NOT EXISTS pam_sessions (
        id UUID PRIMARY KEY,
        session_key TEXT UNIQUE NOT NULL,
        operator TEXT NOT NULL,
        identity_source TEXT NOT NULL,
        asset_name TEXT NOT NULL,
        asset_zone TEXT NOT NULL,
        protocol TEXT NOT NULL,
        account_used TEXT NOT NULL,
        approval_mode TEXT NOT NULL,
        started_at TIMESTAMPTZ NOT NULL,
        ended_at TIMESTAMPTZ,
        status TEXT NOT NULL,
        max_risk_score INT NOT NULL DEFAULT 0,
        sentinel_action TEXT NOT NULL DEFAULT 'OBSERVE',
        summary TEXT NOT NULL,
        recording_uri TEXT NOT NULL DEFAULT '',
        recording_sha256 TEXT NOT NULL DEFAULT '',
        embedding_provider TEXT NOT NULL DEFAULT 'qwen3',
        embedding vector(1024),
        tsv tsvector GENERATED ALWAYS AS (
            to_tsvector(
                'simple',
                coalesce(session_key, '') || ' ' ||
                coalesce(operator, '') || ' ' ||
                coalesce(asset_name, '') || ' ' ||
                coalesce(asset_zone, '') || ' ' ||
                coalesce(protocol, '') || ' ' ||
                coalesce(summary, '')
            )
        ) STORED
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS pam_session_events (
        id UUID PRIMARY KEY,
        session_id UUID NOT NULL REFERENCES pam_sessions(id) ON DELETE CASCADE,
        seq_num INT NOT NULL,
        event_type TEXT NOT NULL,
        occurred_at TIMESTAMPTZ NOT NULL,
        content TEXT NOT NULL,
        output_excerpt TEXT NOT NULL DEFAULT '',
        risk_score INT NOT NULL DEFAULT 0,
        mitre_tactic TEXT NOT NULL DEFAULT '',
        sentinel_action TEXT NOT NULL DEFAULT 'OBSERVE',
        embedding_provider TEXT NOT NULL DEFAULT 'qwen3',
        embedding vector(1024),
        tsv tsvector GENERATED ALWAYS AS (
            to_tsvector(
                'simple',
                coalesce(event_type, '') || ' ' ||
                coalesce(content, '') || ' ' ||
                coalesce(output_excerpt, '') || ' ' ||
                coalesce(mitre_tactic, '')
            )
        ) STORED,
        UNIQUE (session_id, seq_num)
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS pam_search_documents (
        doc_key TEXT PRIMARY KEY,
        entity_type TEXT NOT NULL,
        title TEXT NOT NULL,
        zone TEXT NOT NULL DEFAULT 'default',
        protocol TEXT NOT NULL DEFAULT '',
        body TEXT NOT NULL,
        metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
        embedding_provider TEXT NOT NULL DEFAULT 'qwen3',
        embedding vector(1024),
        tsv tsvector GENERATED ALWAYS AS (
            to_tsvector(
                'simple',
                coalesce(title, '') || ' ' ||
                coalesce(zone, '') || ' ' ||
                coalesce(protocol, '') || ' ' ||
                coalesce(body, '')
            )
        ) STORED
    );
    """,
    """
    CREATE INDEX IF NOT EXISTS idx_pam_sessions_embedding_hnsw
        ON pam_sessions USING hnsw (embedding vector_cosine_ops);
    """,
    "CREATE INDEX IF NOT EXISTS idx_pam_sessions_tsv_gin ON pam_sessions USING gin (tsv);",
    """
    CREATE INDEX IF NOT EXISTS idx_pam_session_events_embedding_hnsw
        ON pam_session_events USING hnsw (embedding vector_cosine_ops);
    """,
    """
    CREATE INDEX IF NOT EXISTS idx_pam_session_events_tsv_gin
        ON pam_session_events USING gin (tsv);
    """,
    """
    CREATE INDEX IF NOT EXISTS idx_pam_search_docs_embedding_hnsw
        ON pam_search_documents USING hnsw (embedding vector_cosine_ops);
    """,
    """
    CREATE INDEX IF NOT EXISTS idx_pam_search_docs_tsv_gin
        ON pam_search_documents USING gin (tsv);
    """,
)

_ACTION_PRIORITY: dict[str, int] = {
    "OBSERVE": 0,
    "WARN": 1,
    "STEP_UP": 2,
    "AUTO_KILL": 3,
}


def _session_doc_text(payload: SessionIngestIn, max_risk: int, action: str) -> str:
    """Build rich indexable text for a full session embedding."""
    event_lines = " | ".join(f"[{e.event_type}] {e.content}" for e in payload.events)
    return (
        f"Session {payload.session_key} by {payload.operator} ({payload.identity_source}) "
        f"on {payload.asset_name} in zone {payload.asset_zone} via {payload.protocol}. "
        f"Approval: {payload.approval_mode}. Account: {payload.account_used}. "
        f"Risk: {max_risk} ({action}). Summary: {payload.summary}. Events: {event_lines}"
    )


def _event_doc_text(
    payload: SessionIngestIn,
    event_type: str,
    content: str,
    output: str,
    mitre: str,
) -> str:
    """Build rich indexable text for a single session event embedding."""
    return (
        f"{payload.session_key} {payload.operator} {payload.asset_name} "
        f"zone:{payload.asset_zone} protocol:{payload.protocol} "
        f"[{event_type}] {content} {output} {mitre}"
    )


class SessionSearchStore:
    """Async PostgreSQL 18 + pgvector store for full session history and semantic search."""

    def __init__(self, database_url: str, embedder: Qwen3Embedder) -> None:
        """Initialize the PostgreSQL search store.

        Args:
            database_url: Async SQLAlchemy/asyncpg PostgreSQL connection URL.
            embedder: Configured ``Qwen3Embedder`` instance.
        """
        self._dsn = _to_asyncpg_dsn(database_url)
        self.embedder = embedder

    @asynccontextmanager
    async def _connect(self):
        """Open a single asyncpg connection with 3x retry and stderr logging."""
        conn = await async_retry(
            lambda: asyncpg.connect(dsn=self._dsn, timeout=5.0),
            max_attempts=3,
            operation_name="postgres_search_connect",
        )
        try:
            yield conn
        finally:
            await conn.close()

    async def ensure_schema(self) -> None:
        """Create required PostgreSQL extensions, tables, and HNSW/GIN indexes idempotently."""
        async with self._connect() as conn:
            for stmt in _SCHEMA_STATEMENTS:
                await conn.execute(stmt)

    async def seed_if_empty(self, organization: str) -> dict[str, int]:
        """Populate representative critical-infrastructure sessions and catalog on first boot.

        Args:
            organization: Single-tenant organization name for catalog docs.

        Returns:
            dict[str, int]: Counts of newly seeded ``sessions`` and ``catalog_docs``.
        """
        async with self._connect() as conn:
            session_count = int(await conn.fetchval("SELECT count(*) FROM pam_sessions"))
            doc_count = int(await conn.fetchval("SELECT count(*) FROM pam_search_documents"))

        seeded_sessions = 0
        if session_count == 0:
            for sess in build_seed_sessions():
                await self.ingest_session(sess)
                seeded_sessions += 1

        seeded_docs = 0
        if doc_count == 0:
            seeded_docs = await self._upsert_catalog_docs(organization)

        return {"sessions": seeded_sessions, "catalog_docs": seeded_docs}

    async def _upsert_catalog_docs(self, organization: str) -> int:
        """Embed and upsert Kanban + NetworkX catalog entries into ``pam_search_documents``."""
        docs = build_catalog_documents(organization)
        async with self._connect() as conn:
            for doc in docs:
                emb = await self.embedder.embed(
                    f"{doc['title']} ({doc['zone']} / {doc['protocol']}): {doc['body']}",
                    is_query=False,
                )
                await conn.execute(
                    """
                    INSERT INTO pam_search_documents (
                        doc_key, entity_type, title, zone, protocol, body,
                        metadata, embedding_provider, embedding
                    ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9::vector)
                    ON CONFLICT (doc_key) DO UPDATE SET
                        entity_type = EXCLUDED.entity_type,
                        title = EXCLUDED.title,
                        zone = EXCLUDED.zone,
                        protocol = EXCLUDED.protocol,
                        body = EXCLUDED.body,
                        metadata = EXCLUDED.metadata,
                        embedding_provider = EXCLUDED.embedding_provider,
                        embedding = EXCLUDED.embedding
                    """,
                    doc["doc_key"],
                    doc["entity_type"],
                    doc["title"],
                    doc["zone"],
                    doc["protocol"],
                    doc["body"],
                    json.dumps(doc["metadata"]),
                    emb.provider,
                    format_pgvector(emb.vector),
                )
        return len(docs)

    async def ingest_session(self, payload: SessionIngestIn) -> SessionDetailOut:
        """Score, embed with Qwen3, and persist a full PAM session and its events.

        Args:
            payload: Session metadata and ordered chronological events.

        Returns:
            SessionDetailOut: Persisted session including scored events.
        """
        scored_events: list[dict[str, Any]] = []
        max_risk = 0
        max_action = "OBSERVE"

        for ev in sorted(payload.events, key=lambda item: item.seq_num):
            risk = ev.risk_score
            mitre = ev.mitre_tactic
            action = ev.sentinel_action
            if risk is None or action is None:
                assessment = evaluate_command_risk(ev.content, zone=payload.asset_zone)
                risk = assessment.risk_score if risk is None else risk
                action = assessment.recommended_action if action is None else action
                if not mitre and assessment.mitre_tactics:
                    mitre = assessment.mitre_tactics[0]

            max_risk = max(max_risk, risk)
            if _ACTION_PRIORITY.get(action, 0) > _ACTION_PRIORITY.get(max_action, 0):
                max_action = action

            ev_text = _event_doc_text(payload, ev.event_type, ev.content, ev.output_excerpt, mitre)
            ev_emb = await self.embedder.embed(ev_text, is_query=False)
            scored_events.append(
                {
                    "id": uuid.uuid4(),
                    "seq_num": ev.seq_num,
                    "event_type": ev.event_type,
                    "occurred_at": ev.occurred_at,
                    "content": ev.content,
                    "output_excerpt": ev.output_excerpt,
                    "risk_score": risk,
                    "mitre_tactic": mitre,
                    "sentinel_action": action,
                    "embedding_provider": ev_emb.provider,
                    "embedding_literal": format_pgvector(ev_emb.vector),
                }
            )

        sess_text = _session_doc_text(payload, max_risk, max_action)
        sess_emb = await self.embedder.embed(sess_text, is_query=False)
        session_id = uuid.uuid4()

        async with self._connect() as conn:
            async with conn.transaction():
                row = await conn.fetchrow(
                    """
                    INSERT INTO pam_sessions (
                        id, session_key, operator, identity_source, asset_name, asset_zone,
                        protocol, account_used, approval_mode, started_at, ended_at, status,
                        max_risk_score, sentinel_action, summary, recording_uri,
                        recording_sha256, embedding_provider, embedding
                    ) VALUES (
                        $1, $2, $3, $4, $5, $6,
                        $7, $8, $9, $10, $11, $12,
                        $13, $14, $15, $16,
                        $17, $18, $19::vector
                    )
                    ON CONFLICT (session_key) DO UPDATE SET
                        operator = EXCLUDED.operator,
                        identity_source = EXCLUDED.identity_source,
                        asset_name = EXCLUDED.asset_name,
                        asset_zone = EXCLUDED.asset_zone,
                        protocol = EXCLUDED.protocol,
                        account_used = EXCLUDED.account_used,
                        approval_mode = EXCLUDED.approval_mode,
                        started_at = EXCLUDED.started_at,
                        ended_at = EXCLUDED.ended_at,
                        status = EXCLUDED.status,
                        max_risk_score = EXCLUDED.max_risk_score,
                        sentinel_action = EXCLUDED.sentinel_action,
                        summary = EXCLUDED.summary,
                        recording_uri = EXCLUDED.recording_uri,
                        recording_sha256 = EXCLUDED.recording_sha256,
                        embedding_provider = EXCLUDED.embedding_provider,
                        embedding = EXCLUDED.embedding
                    RETURNING id
                    """,
                    session_id,
                    payload.session_key,
                    payload.operator,
                    payload.identity_source,
                    payload.asset_name,
                    payload.asset_zone,
                    payload.protocol,
                    payload.account_used,
                    payload.approval_mode,
                    payload.started_at,
                    payload.ended_at,
                    payload.status,
                    max_risk,
                    max_action,
                    payload.summary,
                    payload.recording_uri,
                    payload.recording_sha256,
                    sess_emb.provider,
                    format_pgvector(sess_emb.vector),
                )
                persisted_id = row["id"]
                await conn.execute(
                    "DELETE FROM pam_session_events WHERE session_id = $1", persisted_id
                )
                for ev in scored_events:
                    await conn.execute(
                        """
                        INSERT INTO pam_session_events (
                            id, session_id, seq_num, event_type, occurred_at, content,
                            output_excerpt, risk_score, mitre_tactic, sentinel_action,
                            embedding_provider, embedding
                        ) VALUES (
                            $1, $2, $3, $4, $5, $6,
                            $7, $8, $9, $10,
                            $11, $12::vector
                        )
                        """,
                        ev["id"],
                        persisted_id,
                        ev["seq_num"],
                        ev["event_type"],
                        ev["occurred_at"],
                        ev["content"],
                        ev["output_excerpt"],
                        ev["risk_score"],
                        ev["mitre_tactic"],
                        ev["sentinel_action"],
                        ev["embedding_provider"],
                        ev["embedding_literal"],
                    )

        detail = await self.get_session_detail(str(persisted_id))
        assert detail is not None
        return detail

    async def list_sessions(
        self,
        *,
        zone: str | None = None,
        protocol: str | None = None,
        min_risk: int = 0,
        limit: int = 25,
    ) -> list[SessionSummaryOut]:
        """List stored PAM sessions ordered chronologically descending.

        Args:
            zone: Optional asset zone filter.
            protocol: Optional protocol filter.
            min_risk: Minimum ``max_risk_score`` threshold.
            limit: Maximum number of sessions to return.

        Returns:
            list[SessionSummaryOut]: Matching session summaries with event counts.
        """
        async with self._connect() as conn:
            rows = await conn.fetch(
                """
                SELECT s.id, s.session_key, s.operator, s.identity_source, s.asset_name,
                       s.asset_zone, s.protocol, s.account_used, s.approval_mode,
                       s.started_at, s.ended_at, s.status, s.max_risk_score,
                       s.sentinel_action, s.summary, s.recording_uri, s.recording_sha256,
                       s.embedding_provider,
                       count(e.id)::int AS event_count
                FROM pam_sessions s
                LEFT JOIN pam_session_events e ON e.session_id = s.id
                WHERE ($1::text IS NULL OR s.asset_zone = $1)
                  AND ($2::text IS NULL OR s.protocol = $2)
                  AND s.max_risk_score >= $3
                GROUP BY s.id
                ORDER BY s.started_at DESC
                LIMIT $4
                """,
                zone,
                protocol,
                min_risk,
                limit,
            )
        return [
            SessionSummaryOut(
                id=str(r["id"]),
                session_key=r["session_key"],
                operator=r["operator"],
                identity_source=r["identity_source"],
                asset_name=r["asset_name"],
                asset_zone=r["asset_zone"],
                protocol=r["protocol"],
                account_used=r["account_used"],
                approval_mode=r["approval_mode"],
                started_at=r["started_at"],
                ended_at=r["ended_at"],
                status=r["status"],
                max_risk_score=r["max_risk_score"],
                sentinel_action=r["sentinel_action"],
                summary=r["summary"],
                recording_uri=r["recording_uri"],
                recording_sha256=r["recording_sha256"],
                embedding_provider=r["embedding_provider"],
                event_count=r["event_count"],
            )
            for r in rows
        ]

    async def get_session_detail(self, session_id: str) -> SessionDetailOut | None:
        """Fetch a single session and its full ordered transcript of events.

        Args:
            session_id: UUID string or ``session_key``.

        Returns:
            SessionDetailOut | None: Full session detail, or ``None`` if missing.
        """
        async with self._connect() as conn:
            try:
                parsed_uuid = uuid.UUID(session_id)
                row = await conn.fetchrow(
                    "SELECT * FROM pam_sessions WHERE id = $1", parsed_uuid
                )
            except ValueError:
                row = await conn.fetchrow(
                    "SELECT * FROM pam_sessions WHERE session_key = $1", session_id
                )

            if row is None:
                return None

            ev_rows = await conn.fetch(
                """
                SELECT id, seq_num, event_type, occurred_at, content, output_excerpt,
                       risk_score, mitre_tactic, sentinel_action
                FROM pam_session_events
                WHERE session_id = $1
                ORDER BY seq_num ASC
                """,
                row["id"],
            )

        events = [
            SessionEventOut(
                id=str(e["id"]),
                seq_num=e["seq_num"],
                event_type=e["event_type"],
                occurred_at=e["occurred_at"],
                content=e["content"],
                output_excerpt=e["output_excerpt"],
                risk_score=e["risk_score"],
                mitre_tactic=e["mitre_tactic"],
                sentinel_action=e["sentinel_action"],
            )
            for e in ev_rows
        ]
        return SessionDetailOut(
            id=str(row["id"]),
            session_key=row["session_key"],
            operator=row["operator"],
            identity_source=row["identity_source"],
            asset_name=row["asset_name"],
            asset_zone=row["asset_zone"],
            protocol=row["protocol"],
            account_used=row["account_used"],
            approval_mode=row["approval_mode"],
            started_at=row["started_at"],
            ended_at=row["ended_at"],
            status=row["status"],
            max_risk_score=row["max_risk_score"],
            sentinel_action=row["sentinel_action"],
            summary=row["summary"],
            recording_uri=row["recording_uri"],
            recording_sha256=row["recording_sha256"],
            embedding_provider=row["embedding_provider"],
            event_count=len(events),
            events=events,
        )

    async def reindex_all(self, organization: str) -> dict[str, int | str]:
        """Recompute Qwen3 embeddings across all stored sessions, events, and catalog docs.

        Args:
            organization: Single-tenant organization name for catalog docs.

        Returns:
            dict[str, int | str]: Reindexed counts and active embedding provider.
        """
        await self.ensure_schema()
        sessions = await self.list_sessions(limit=500)
        sessions_updated = 0
        events_updated = 0
        last_provider = "qwen3"

        async with self._connect() as conn:
            for s in sessions:
                detail = await self.get_session_detail(s.id)
                if detail is None:
                    continue
                event_lines = " | ".join(f"[{e.event_type}] {e.content}" for e in detail.events)
                sess_text = (
                    f"Session {detail.session_key} by {detail.operator} "
                    f"({detail.identity_source}) on {detail.asset_name} in zone "
                    f"{detail.asset_zone} via {detail.protocol}. Approval: {detail.approval_mode}. "
                    f"Account: {detail.account_used}. Risk: {detail.max_risk_score} "
                    f"({detail.sentinel_action}). Summary: {detail.summary}. Events: {event_lines}"
                )
                s_emb = await self.embedder.embed(sess_text, is_query=False)
                last_provider = s_emb.provider
                await conn.execute(
                    """
                    UPDATE pam_sessions
                    SET embedding = $1::vector, embedding_provider = $2
                    WHERE id = $3
                    """,
                    format_pgvector(s_emb.vector),
                    s_emb.provider,
                    uuid.UUID(detail.id),
                )
                sessions_updated += 1

                for ev in detail.events:
                    ev_text = (
                        f"{detail.session_key} {detail.operator} {detail.asset_name} "
                        f"zone:{detail.asset_zone} protocol:{detail.protocol} "
                        f"[{ev.event_type}] {ev.content} {ev.output_excerpt} {ev.mitre_tactic}"
                    )
                    e_emb = await self.embedder.embed(ev_text, is_query=False)
                    last_provider = e_emb.provider
                    await conn.execute(
                        """
                        UPDATE pam_session_events
                        SET embedding = $1::vector, embedding_provider = $2
                        WHERE id = $3
                        """,
                        format_pgvector(e_emb.vector),
                        e_emb.provider,
                        uuid.UUID(ev.id),
                    )
                    events_updated += 1

        docs_updated = await self._upsert_catalog_docs(organization)
        return {
            "sessions_reindexed": sessions_updated,
            "events_reindexed": events_updated,
            "catalog_docs_reindexed": docs_updated,
            "provider": last_provider,
        }

    async def search(self, query_in: SearchQueryIn) -> SearchResponseOut:
        """Execute hybrid Qwen3 pgvector cosine + PostgreSQL full-text search.

        Args:
            query_in: Structured search query and filter criteria.

        Returns:
            SearchResponseOut: Ranked hits fused across requested scopes.
        """
        emb = await self.embedder.embed(query_in.query, is_query=True)
        vec_literal = format_pgvector(emb.vector)
        raw_hits: list[SearchHitOut] = []

        async with self._connect() as conn:
            if query_in.scope in ("all", "sessions"):
                rows = await conn.fetch(
                    """
                    SELECT id, session_key, operator, asset_name, asset_zone, protocol,
                           max_risk_score, sentinel_action, summary, started_at,
                           GREATEST(0.0, 1.0 - (embedding <=> $1::vector)) AS vector_score,
                           ts_rank_cd(tsv, plainto_tsquery('simple', $2)) AS lexical_score
                    FROM pam_sessions
                    WHERE embedding IS NOT NULL
                      AND ($3::text IS NULL OR asset_zone = $3)
                      AND ($4::text IS NULL OR protocol = $4)
                      AND max_risk_score >= $5
                    ORDER BY (
                        0.75 * GREATEST(0.0, 1.0 - (embedding <=> $1::vector))
                        + 0.25 * LEAST(1.0, ts_rank_cd(tsv, plainto_tsquery('simple', $2)))
                    ) DESC
                    LIMIT $6
                    """,
                    vec_literal,
                    query_in.query,
                    query_in.zone,
                    query_in.protocol,
                    query_in.min_risk,
                    query_in.limit,
                )
                for r in rows:
                    v_score = float(r["vector_score"])
                    l_score = min(1.0, float(r["lexical_score"]))
                    raw_hits.append(
                        SearchHitOut(
                            hit_type="session",
                            id=str(r["id"]),
                            session_id=str(r["id"]),
                            session_key=r["session_key"],
                            title=f"{r['session_key']} · {r['operator']} → {r['asset_name']}",
                            snippet=r["summary"],
                            zone=r["asset_zone"],
                            protocol=r["protocol"],
                            risk_score=r["max_risk_score"],
                            sentinel_action=r["sentinel_action"],
                            occurred_at=r["started_at"],
                            vector_score=round(v_score, 4),
                            lexical_score=round(l_score, 4),
                            combined_score=round(0.75 * v_score + 0.25 * l_score, 4),
                        )
                    )

            if query_in.scope in ("all", "events"):
                rows = await conn.fetch(
                    """
                    SELECT e.id, e.session_id, s.session_key, s.operator, s.asset_name,
                           s.asset_zone, s.protocol, e.event_type, e.occurred_at,
                           e.content, e.output_excerpt, e.risk_score, e.mitre_tactic,
                           e.sentinel_action,
                           GREATEST(0.0, 1.0 - (e.embedding <=> $1::vector)) AS vector_score,
                           ts_rank_cd(e.tsv, plainto_tsquery('simple', $2)) AS lexical_score
                    FROM pam_session_events e
                    JOIN pam_sessions s ON s.id = e.session_id
                    WHERE e.embedding IS NOT NULL
                      AND ($3::text IS NULL OR s.asset_zone = $3)
                      AND ($4::text IS NULL OR s.protocol = $4)
                      AND e.risk_score >= $5
                    ORDER BY (
                        0.75 * GREATEST(0.0, 1.0 - (e.embedding <=> $1::vector))
                        + 0.25 * LEAST(1.0, ts_rank_cd(e.tsv, plainto_tsquery('simple', $2)))
                    ) DESC
                    LIMIT $6
                    """,
                    vec_literal,
                    query_in.query,
                    query_in.zone,
                    query_in.protocol,
                    query_in.min_risk,
                    query_in.limit,
                )
                for r in rows:
                    v_score = float(r["vector_score"])
                    l_score = min(1.0, float(r["lexical_score"]))
                    snippet = r["content"]
                    if r["output_excerpt"]:
                        snippet = f"{snippet} — {r['output_excerpt']}"
                    raw_hits.append(
                        SearchHitOut(
                            hit_type="event",
                            id=str(r["id"]),
                            session_id=str(r["session_id"]),
                            session_key=r["session_key"],
                            title=f"[{r['event_type']}] {r['operator']} @ {r['asset_name']}",
                            snippet=snippet,
                            zone=r["asset_zone"],
                            protocol=r["protocol"],
                            risk_score=r["risk_score"],
                            sentinel_action=r["sentinel_action"],
                            mitre_tactic=r["mitre_tactic"],
                            occurred_at=r["occurred_at"],
                            vector_score=round(v_score, 4),
                            lexical_score=round(l_score, 4),
                            combined_score=round(0.75 * v_score + 0.25 * l_score, 4),
                        )
                    )

            if query_in.scope in ("all", "catalog") and query_in.min_risk == 0:
                rows = await conn.fetch(
                    """
                    SELECT doc_key, entity_type, title, zone, protocol, body,
                           GREATEST(0.0, 1.0 - (embedding <=> $1::vector)) AS vector_score,
                           ts_rank_cd(tsv, plainto_tsquery('simple', $2)) AS lexical_score
                    FROM pam_search_documents
                    WHERE embedding IS NOT NULL
                      AND ($3::text IS NULL OR zone = $3)
                      AND ($4::text IS NULL OR protocol = $4)
                    ORDER BY (
                        0.75 * GREATEST(0.0, 1.0 - (embedding <=> $1::vector))
                        + 0.25 * LEAST(1.0, ts_rank_cd(tsv, plainto_tsquery('simple', $2)))
                    ) DESC
                    LIMIT $5
                    """,
                    vec_literal,
                    query_in.query,
                    query_in.zone,
                    query_in.protocol,
                    query_in.limit,
                )
                for r in rows:
                    v_score = float(r["vector_score"])
                    l_score = min(1.0, float(r["lexical_score"]))
                    raw_hits.append(
                        SearchHitOut(
                            hit_type="catalog",
                            id=r["doc_key"],
                            title=f"[{r['entity_type']}] {r['title']}",
                            snippet=r["body"],
                            zone=r["zone"],
                            protocol=r["protocol"],
                            vector_score=round(v_score, 4),
                            lexical_score=round(l_score, 4),
                            combined_score=round(0.75 * v_score + 0.25 * l_score, 4),
                        )
                    )

        raw_hits.sort(key=lambda item: item.combined_score, reverse=True)
        limited = raw_hits[: query_in.limit]
        return SearchResponseOut(
            query=query_in.query,
            scope=query_in.scope,
            provider=emb.provider,
            model=emb.model,
            dimensions=emb.dimensions,
            total_hits=len(limited),
            hits=limited,
        )

    async def status(self) -> SearchStatusOut:
        """Return PostgreSQL 18 pgvector index counts and Qwen3 provider status."""
        try:
            async with self._connect() as conn:
                sessions_idx = int(
                    await conn.fetchval(
                        "SELECT count(*) FROM pam_sessions WHERE embedding IS NOT NULL"
                    )
                )
                events_idx = int(
                    await conn.fetchval(
                        "SELECT count(*) FROM pam_session_events WHERE embedding IS NOT NULL"
                    )
                )
                docs_idx = int(
                    await conn.fetchval(
                        "SELECT count(*) FROM pam_search_documents WHERE embedding IS NOT NULL"
                    )
                )
                qwen_count = int(
                    await conn.fetchval(
                        """
                        SELECT (
                            (SELECT count(*) FROM pam_sessions
                             WHERE embedding_provider = 'qwen3') +
                            (SELECT count(*) FROM pam_session_events
                             WHERE embedding_provider = 'qwen3') +
                            (SELECT count(*) FROM pam_search_documents
                             WHERE embedding_provider = 'qwen3')
                        )
                        """
                    )
                )
                fallback_count = int(
                    await conn.fetchval(
                        """
                        SELECT (
                            (SELECT count(*) FROM pam_sessions
                             WHERE embedding_provider != 'qwen3') +
                            (SELECT count(*) FROM pam_session_events
                             WHERE embedding_provider != 'qwen3') +
                            (SELECT count(*) FROM pam_search_documents
                             WHERE embedding_provider != 'qwen3')
                        )
                        """
                    )
                )
        except Exception as exc:  # noqa: BLE001
            print(f"[onepam-api] Search status query failed: {exc}", file=sys.stderr)
            return SearchStatusOut(
                model=self.embedder.model,
                dimensions=self.embedder.dimensions,
                base_url=self.embedder.base_url,
                sessions_indexed=0,
                events_indexed=0,
                catalog_docs_indexed=0,
                qwen3_vectors=0,
                fallback_vectors=0,
            )

        return SearchStatusOut(
            model=self.embedder.model,
            dimensions=self.embedder.dimensions,
            base_url=self.embedder.base_url,
            sessions_indexed=sessions_idx,
            events_indexed=events_idx,
            catalog_docs_indexed=docs_idx,
            qwen3_vectors=qwen_count,
            fallback_vectors=fallback_count,
        )
