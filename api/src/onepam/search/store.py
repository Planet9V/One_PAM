"""PostgreSQL 18 + pgvector pooled store for session history, audit partitions, and RRF search."""

from __future__ import annotations

import json
import uuid
from collections import defaultdict
from contextlib import asynccontextmanager
from typing import Any

import asyncpg

from onepam.core.db import create_asyncpg_pool, ensure_monthly_partition
from onepam.core.logging import get_logger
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

_logger = get_logger(__name__)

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
    CREATE TABLE IF NOT EXISTS audit_events (
        id UUID NOT NULL DEFAULT gen_random_uuid(),
        occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        event_category TEXT NOT NULL,
        actor TEXT NOT NULL,
        zone TEXT NOT NULL DEFAULT 'default',
        action TEXT NOT NULL,
        target TEXT NOT NULL DEFAULT '',
        payload JSONB NOT NULL DEFAULT '{}'::jsonb,
        prev_hash TEXT NOT NULL DEFAULT '',
        event_hash TEXT NOT NULL,
        PRIMARY KEY (id, occurred_at)
    ) PARTITION BY RANGE (occurred_at);
    """,
    """
    CREATE TABLE IF NOT EXISTS audit_events_default
        PARTITION OF audit_events DEFAULT;
    """,
    """
    CREATE INDEX IF NOT EXISTS idx_pam_sessions_embedding_hnsw
        ON pam_sessions USING hnsw (embedding vector_cosine_ops)
        WHERE embedding IS NOT NULL;
    """,
    "CREATE INDEX IF NOT EXISTS idx_pam_sessions_tsv_gin ON pam_sessions USING gin (tsv);",
    """
    CREATE INDEX IF NOT EXISTS idx_pam_sessions_zone_proto_risk_started
        ON pam_sessions (asset_zone, protocol, max_risk_score, started_at DESC);
    """,
    """
    CREATE INDEX IF NOT EXISTS idx_pam_session_events_embedding_hnsw
        ON pam_session_events USING hnsw (embedding vector_cosine_ops)
        WHERE embedding IS NOT NULL;
    """,
    """
    CREATE INDEX IF NOT EXISTS idx_pam_session_events_tsv_gin
        ON pam_session_events USING gin (tsv);
    """,
    """
    CREATE INDEX IF NOT EXISTS idx_pam_session_events_occurred_at
        ON pam_session_events (occurred_at DESC);
    """,
    """
    CREATE INDEX IF NOT EXISTS idx_pam_session_events_risk_occurred
        ON pam_session_events (risk_score DESC, occurred_at DESC);
    """,
    """
    CREATE INDEX IF NOT EXISTS idx_pam_search_docs_embedding_hnsw
        ON pam_search_documents USING hnsw (embedding vector_cosine_ops)
        WHERE embedding IS NOT NULL;
    """,
    """
    CREATE INDEX IF NOT EXISTS idx_pam_search_docs_tsv_gin
        ON pam_search_documents USING gin (tsv);
    """,
    """
    CREATE INDEX IF NOT EXISTS idx_pam_search_docs_zone_proto
        ON pam_search_documents (zone, protocol);
    """,
    """
    CREATE INDEX IF NOT EXISTS idx_audit_events_occurred_cat
        ON audit_events (occurred_at DESC, event_category);
    """,
)

_ACTION_PRIORITY: dict[str, int] = {
    "OBSERVE": 0,
    "WARN": 1,
    "STEP_UP": 2,
    "AUTO_KILL": 3,
}

_RRF_K = 60
_CANDIDATE_POOL = 50


def _session_doc_text(
    *,
    session_key: str,
    operator: str,
    identity_source: str,
    asset_name: str,
    asset_zone: str,
    protocol: str,
    approval_mode: str,
    account_used: str,
    max_risk: int,
    action: str,
    summary: str,
    event_lines: str,
) -> str:
    """Build rich indexable text for a full session embedding."""
    return (
        f"Session {session_key} by {operator} ({identity_source}) "
        f"on {asset_name} in zone {asset_zone} via {protocol}. "
        f"Approval: {approval_mode}. Account: {account_used}. "
        f"Risk: {max_risk} ({action}). Summary: {summary}. Events: {event_lines}"
    )


def _event_doc_text(
    *,
    session_key: str,
    operator: str,
    asset_name: str,
    asset_zone: str,
    protocol: str,
    event_type: str,
    content: str,
    output: str,
    mitre: str,
) -> str:
    """Build rich indexable text for a single session event embedding."""
    return (
        f"{session_key} {operator} {asset_name} "
        f"zone:{asset_zone} protocol:{protocol} "
        f"[{event_type}] {content} {output} {mitre}"
    )


class SessionSearchStore:
    """Pooled PostgreSQL 18 + pgvector store for session history and RRF hybrid search."""

    def __init__(self, database_url: str, embedder: Qwen3Embedder) -> None:
        """Initialize the PostgreSQL search store.

        Args:
            database_url: Async SQLAlchemy/asyncpg PostgreSQL connection URL.
            embedder: Configured ``Qwen3Embedder`` instance.
        """
        self.database_url = database_url
        self.embedder = embedder
        self._pool: asyncpg.Pool | None = None
        self._redis_url: str = ""

    def attach_redis(self, redis_url: str) -> None:
        """Attach optional Redis URL for background embedding stream jobs."""
        self._redis_url = redis_url

    async def start(self) -> None:
        """Initialize the shared ``asyncpg`` connection pool if not already started."""
        if self._pool is None:
            self._pool = await create_asyncpg_pool(self.database_url)

    async def close(self) -> None:
        """Close the ``asyncpg`` pool and underlying Qwen3 HTTP client cleanly."""
        if self._pool is not None:
            await self._pool.close()
            self._pool = None
        await self.embedder.close()

    @asynccontextmanager
    async def _acquire(self):
        """Acquire a pooled PostgreSQL connection, lazily starting the pool if needed."""
        if self._pool is None:
            await self.start()
        assert self._pool is not None
        async with self._pool.acquire() as conn:
            yield conn

    async def ensure_schema(self) -> None:
        """Create required PostgreSQL extensions, tables, partitions, and indexes idempotently."""
        async with self._acquire() as conn:
            for stmt in _SCHEMA_STATEMENTS:
                await conn.execute(stmt)
            await ensure_monthly_partition(conn, "audit_events")

    async def seed_if_empty(self, organization: str) -> dict[str, int]:
        """Populate representative critical-infrastructure sessions and catalog on first boot.

        Args:
            organization: Single-tenant organization name for catalog docs.

        Returns:
            dict[str, int]: Counts of newly seeded ``sessions`` and ``catalog_docs``.
        """
        async with self._acquire() as conn:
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
        """Batch-embed and upsert Kanban + NetworkX catalog entries."""
        docs = build_catalog_documents(organization)
        if not docs:
            return 0
        texts = [
            f"{doc['title']} ({doc['zone']} / {doc['protocol']}): {doc['body']}"
            for doc in docs
        ]
        embeddings = await self.embedder.embed_batch(texts, is_query=False)
        records = [
            (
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
            for doc, emb in zip(docs, embeddings, strict=True)
        ]
        async with self._acquire() as conn:
            await conn.executemany(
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
                records,
            )
        return len(docs)

    async def ingest_session(self, payload: SessionIngestIn) -> SessionDetailOut:
        """Score, batch-embed with Qwen3, and persist a full PAM session and its events.

        Args:
            payload: Session metadata and ordered chronological events.

        Returns:
            SessionDetailOut: Persisted session including scored events.
        """
        ordered_events = sorted(payload.events, key=lambda item: item.seq_num)
        scored_rows: list[dict[str, Any]] = []
        max_risk = 0
        max_action = "OBSERVE"
        texts_to_embed: list[str] = []

        for ev in ordered_events:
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

            texts_to_embed.append(
                _event_doc_text(
                    session_key=payload.session_key,
                    operator=payload.operator,
                    asset_name=payload.asset_name,
                    asset_zone=payload.asset_zone,
                    protocol=payload.protocol,
                    event_type=ev.event_type,
                    content=ev.content,
                    output=ev.output_excerpt,
                    mitre=mitre,
                )
            )
            scored_rows.append(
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
                }
            )

        event_lines = " | ".join(f"[{e.event_type}] {e.content}" for e in ordered_events)
        sess_text = _session_doc_text(
            session_key=payload.session_key,
            operator=payload.operator,
            identity_source=payload.identity_source,
            asset_name=payload.asset_name,
            asset_zone=payload.asset_zone,
            protocol=payload.protocol,
            approval_mode=payload.approval_mode,
            account_used=payload.account_used,
            max_risk=max_risk,
            action=max_action,
            summary=payload.summary,
            event_lines=event_lines,
        )
        texts_to_embed.append(sess_text)

        embeddings = await self.embedder.embed_batch(texts_to_embed, is_query=False)
        sess_emb = embeddings[-1]
        event_embs = embeddings[:-1]
        session_id = uuid.uuid4()

        async with self._acquire() as conn:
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
                if scored_rows:
                    event_records = [
                        (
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
                            emb.provider,
                            format_pgvector(emb.vector),
                        )
                        for ev, emb in zip(scored_rows, event_embs, strict=True)
                    ]
                    await conn.executemany(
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
                        event_records,
                    )

        detail = await self.get_session_detail(str(persisted_id))
        assert detail is not None
        if self._redis_url:
            from onepam.search.worker import enqueue_embedding_job

            await enqueue_embedding_job(
                self._redis_url,
                entity_type="session",
                entity_id=str(persisted_id),
                text=sess_text,
            )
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
        async with self._acquire() as conn:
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
        async with self._acquire() as conn:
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
        """Recompute batched Qwen3 embeddings across sessions, events, and catalog docs.

        Args:
            organization: Single-tenant organization name for catalog docs.

        Returns:
            dict[str, int | str]: Reindexed counts and active embedding provider.
        """
        await self.ensure_schema()

        async with self._acquire() as conn:
            sess_rows = await conn.fetch(
                """
                SELECT id, session_key, operator, identity_source, asset_name,
                       asset_zone, protocol, approval_mode, account_used,
                       max_risk_score, sentinel_action, summary
                FROM pam_sessions
                ORDER BY started_at DESC
                LIMIT 500
                """
            )
            sess_ids = [r["id"] for r in sess_rows]
            ev_rows = (
                await conn.fetch(
                    """
                    SELECT id, session_id, seq_num, event_type, content,
                           output_excerpt, mitre_tactic
                    FROM pam_session_events
                    WHERE session_id = ANY($1::uuid[])
                    ORDER BY session_id, seq_num ASC
                    """,
                    sess_ids,
                )
                if sess_ids
                else []
            )

        events_by_session: dict[uuid.UUID, list[Any]] = defaultdict(list)
        for ev in ev_rows:
            events_by_session[ev["session_id"]].append(ev)

        sess_by_id = {s["id"]: s for s in sess_rows}
        sess_texts: list[str] = []
        for s in sess_rows:
            ev_lines = " | ".join(
                f"[{e['event_type']}] {e['content']}" for e in events_by_session[s["id"]]
            )
            sess_texts.append(
                _session_doc_text(
                    session_key=s["session_key"],
                    operator=s["operator"],
                    identity_source=s["identity_source"],
                    asset_name=s["asset_name"],
                    asset_zone=s["asset_zone"],
                    protocol=s["protocol"],
                    approval_mode=s["approval_mode"],
                    account_used=s["account_used"],
                    max_risk=s["max_risk_score"],
                    action=s["sentinel_action"],
                    summary=s["summary"],
                    event_lines=ev_lines,
                )
            )

        ev_texts: list[str] = []
        for ev in ev_rows:
            parent = sess_by_id[ev["session_id"]]
            ev_texts.append(
                _event_doc_text(
                    session_key=parent["session_key"],
                    operator=parent["operator"],
                    asset_name=parent["asset_name"],
                    asset_zone=parent["asset_zone"],
                    protocol=parent["protocol"],
                    event_type=ev["event_type"],
                    content=ev["content"],
                    output=ev["output_excerpt"],
                    mitre=ev["mitre_tactic"],
                )
            )

        combined_embs = await self.embedder.embed_batch(sess_texts + ev_texts, is_query=False)
        sess_embs = combined_embs[: len(sess_rows)]
        ev_embs = combined_embs[len(sess_rows) :]
        last_provider = combined_embs[-1].provider if combined_embs else "qwen3"

        async with self._acquire() as conn:
            async with conn.transaction():
                if sess_rows:
                    await conn.executemany(
                        """
                        UPDATE pam_sessions
                        SET embedding = $1::vector, embedding_provider = $2
                        WHERE id = $3
                        """,
                        [
                            (format_pgvector(emb.vector), emb.provider, s["id"])
                            for s, emb in zip(sess_rows, sess_embs, strict=True)
                        ],
                    )
                if ev_rows:
                    await conn.executemany(
                        """
                        UPDATE pam_session_events
                        SET embedding = $1::vector, embedding_provider = $2
                        WHERE id = $3
                        """,
                        [
                            (format_pgvector(emb.vector), emb.provider, ev["id"])
                            for ev, emb in zip(ev_rows, ev_embs, strict=True)
                        ],
                    )

        docs_updated = await self._upsert_catalog_docs(organization)
        return {
            "sessions_reindexed": len(sess_rows),
            "events_reindexed": len(ev_rows),
            "catalog_docs_reindexed": docs_updated,
            "provider": last_provider,
        }

    async def search(self, query_in: SearchQueryIn) -> SearchResponseOut:
        """Execute true SQL CTE Reciprocal Rank Fusion (RRF) over Qwen3 pgvector + FTS.

        Args:
            query_in: Structured search query and filter criteria.

        Returns:
            SearchResponseOut: Ranked hits fused across requested scopes.
        """
        emb = await self.embedder.embed(query_in.query, is_query=True)
        vec_literal = format_pgvector(emb.vector)
        raw_hits: list[SearchHitOut] = []

        async with self._acquire() as conn:
            if query_in.scope in ("all", "sessions"):
                rows = await conn.fetch(
                    """
                    WITH vec_candidates AS (
                        SELECT id,
                               ROW_NUMBER() OVER (
                                   ORDER BY embedding <=> $1::vector ASC
                               ) AS vec_rank,
                               GREATEST(0.0, 1.0 - (embedding <=> $1::vector)) AS vector_score
                        FROM pam_sessions
                        WHERE embedding IS NOT NULL
                          AND ($3::text IS NULL OR asset_zone = $3)
                          AND ($4::text IS NULL OR protocol = $4)
                          AND max_risk_score >= $5
                        ORDER BY embedding <=> $1::vector ASC
                        LIMIT $7
                    ),
                    fts_candidates AS (
                        SELECT id,
                               ROW_NUMBER() OVER (
                                   ORDER BY ts_rank_cd(tsv, plainto_tsquery('simple', $2)) DESC
                               ) AS fts_rank,
                               ts_rank_cd(tsv, plainto_tsquery('simple', $2)) AS lexical_score
                        FROM pam_sessions
                        WHERE tsv @@ plainto_tsquery('simple', $2)
                          AND ($3::text IS NULL OR asset_zone = $3)
                          AND ($4::text IS NULL OR protocol = $4)
                          AND max_risk_score >= $5
                        ORDER BY lexical_score DESC
                        LIMIT $7
                    )
                    SELECT s.id, s.session_key, s.operator, s.asset_name, s.asset_zone,
                           s.protocol, s.max_risk_score, s.sentinel_action, s.summary,
                           s.started_at,
                           COALESCE(v.vector_score, 0.0) AS vector_score,
                           COALESCE(f.lexical_score, 0.0) AS lexical_score,
                           (
                               COALESCE(1.0 / ($8::float8 + v.vec_rank), 0.0) +
                               COALESCE(1.0 / ($8::float8 + f.fts_rank), 0.0)
                           ) AS rrf_score
                    FROM vec_candidates v
                    FULL OUTER JOIN fts_candidates f ON v.id = f.id
                    JOIN pam_sessions s ON s.id = COALESCE(v.id, f.id)
                    ORDER BY rrf_score DESC, vector_score DESC
                    LIMIT $6
                    """,
                    vec_literal,
                    query_in.query,
                    query_in.zone,
                    query_in.protocol,
                    query_in.min_risk,
                    query_in.limit,
                    _CANDIDATE_POOL,
                    float(_RRF_K),
                )
                for r in rows:
                    v_score = float(r["vector_score"])
                    l_score = min(1.0, float(r["lexical_score"]))
                    rrf = float(r["rrf_score"])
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
                            rrf_score=round(rrf, 5),
                            combined_score=round(rrf, 5),
                        )
                    )

            if query_in.scope in ("all", "events"):
                rows = await conn.fetch(
                    """
                    WITH vec_candidates AS (
                        SELECT e.id,
                               ROW_NUMBER() OVER (
                                   ORDER BY e.embedding <=> $1::vector ASC
                               ) AS vec_rank,
                               GREATEST(0.0, 1.0 - (e.embedding <=> $1::vector)) AS vector_score
                        FROM pam_session_events e
                        JOIN pam_sessions s ON s.id = e.session_id
                        WHERE e.embedding IS NOT NULL
                          AND ($3::text IS NULL OR s.asset_zone = $3)
                          AND ($4::text IS NULL OR s.protocol = $4)
                          AND e.risk_score >= $5
                        ORDER BY e.embedding <=> $1::vector ASC
                        LIMIT $7
                    ),
                    fts_candidates AS (
                        SELECT e.id,
                               ROW_NUMBER() OVER (
                                   ORDER BY ts_rank_cd(e.tsv, plainto_tsquery('simple', $2)) DESC
                               ) AS fts_rank,
                               ts_rank_cd(e.tsv, plainto_tsquery('simple', $2)) AS lexical_score
                        FROM pam_session_events e
                        JOIN pam_sessions s ON s.id = e.session_id
                        WHERE e.tsv @@ plainto_tsquery('simple', $2)
                          AND ($3::text IS NULL OR s.asset_zone = $3)
                          AND ($4::text IS NULL OR s.protocol = $4)
                          AND e.risk_score >= $5
                        ORDER BY lexical_score DESC
                        LIMIT $7
                    )
                    SELECT e.id, e.session_id, s.session_key, s.operator, s.asset_name,
                           s.asset_zone, s.protocol, e.event_type, e.occurred_at,
                           e.content, e.output_excerpt, e.risk_score, e.mitre_tactic,
                           e.sentinel_action,
                           COALESCE(v.vector_score, 0.0) AS vector_score,
                           COALESCE(f.lexical_score, 0.0) AS lexical_score,
                           (
                               COALESCE(1.0 / ($8::float8 + v.vec_rank), 0.0) +
                               COALESCE(1.0 / ($8::float8 + f.fts_rank), 0.0)
                           ) AS rrf_score
                    FROM vec_candidates v
                    FULL OUTER JOIN fts_candidates f ON v.id = f.id
                    JOIN pam_session_events e ON e.id = COALESCE(v.id, f.id)
                    JOIN pam_sessions s ON s.id = e.session_id
                    ORDER BY rrf_score DESC, vector_score DESC
                    LIMIT $6
                    """,
                    vec_literal,
                    query_in.query,
                    query_in.zone,
                    query_in.protocol,
                    query_in.min_risk,
                    query_in.limit,
                    _CANDIDATE_POOL,
                    float(_RRF_K),
                )
                for r in rows:
                    v_score = float(r["vector_score"])
                    l_score = min(1.0, float(r["lexical_score"]))
                    rrf = float(r["rrf_score"])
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
                            rrf_score=round(rrf, 5),
                            combined_score=round(rrf, 5),
                        )
                    )

            if query_in.scope in ("all", "catalog") and query_in.min_risk == 0:
                rows = await conn.fetch(
                    """
                    WITH vec_candidates AS (
                        SELECT doc_key,
                               ROW_NUMBER() OVER (
                                   ORDER BY embedding <=> $1::vector ASC
                               ) AS vec_rank,
                               GREATEST(0.0, 1.0 - (embedding <=> $1::vector)) AS vector_score
                        FROM pam_search_documents
                        WHERE embedding IS NOT NULL
                          AND ($3::text IS NULL OR zone = $3)
                          AND ($4::text IS NULL OR protocol = $4)
                        ORDER BY embedding <=> $1::vector ASC
                        LIMIT $6
                    ),
                    fts_candidates AS (
                        SELECT doc_key,
                               ROW_NUMBER() OVER (
                                   ORDER BY ts_rank_cd(tsv, plainto_tsquery('simple', $2)) DESC
                               ) AS fts_rank,
                               ts_rank_cd(tsv, plainto_tsquery('simple', $2)) AS lexical_score
                        FROM pam_search_documents
                        WHERE tsv @@ plainto_tsquery('simple', $2)
                          AND ($3::text IS NULL OR zone = $3)
                          AND ($4::text IS NULL OR protocol = $4)
                        ORDER BY lexical_score DESC
                        LIMIT $6
                    )
                    SELECT d.doc_key, d.entity_type, d.title, d.zone, d.protocol, d.body,
                           COALESCE(v.vector_score, 0.0) AS vector_score,
                           COALESCE(f.lexical_score, 0.0) AS lexical_score,
                           (
                               COALESCE(1.0 / ($7::float8 + v.vec_rank), 0.0) +
                               COALESCE(1.0 / ($7::float8 + f.fts_rank), 0.0)
                           ) AS rrf_score
                    FROM vec_candidates v
                    FULL OUTER JOIN fts_candidates f ON v.doc_key = f.doc_key
                    JOIN pam_search_documents d ON d.doc_key = COALESCE(v.doc_key, f.doc_key)
                    ORDER BY rrf_score DESC, vector_score DESC
                    LIMIT $5
                    """,
                    vec_literal,
                    query_in.query,
                    query_in.zone,
                    query_in.protocol,
                    query_in.limit,
                    _CANDIDATE_POOL,
                    float(_RRF_K),
                )
                for r in rows:
                    v_score = float(r["vector_score"])
                    l_score = min(1.0, float(r["lexical_score"]))
                    rrf = float(r["rrf_score"])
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
                            rrf_score=round(rrf, 5),
                            combined_score=round(rrf, 5),
                        )
                    )

        raw_hits.sort(
            key=lambda item: (item.rrf_score, item.vector_score),
            reverse=True,
        )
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
        """Return PostgreSQL 18 pgvector index counts via a single aggregate query."""
        try:
            async with self._acquire() as conn:
                row = await conn.fetchrow(
                    """
                    WITH s_agg AS (
                        SELECT
                            count(*) FILTER (WHERE embedding IS NOT NULL) AS idx,
                            count(*) FILTER (WHERE embedding_provider = 'qwen3') AS qwen,
                            count(*) FILTER (WHERE embedding_provider != 'qwen3') AS fb
                        FROM pam_sessions
                    ),
                    e_agg AS (
                        SELECT
                            count(*) FILTER (WHERE embedding IS NOT NULL) AS idx,
                            count(*) FILTER (WHERE embedding_provider = 'qwen3') AS qwen,
                            count(*) FILTER (WHERE embedding_provider != 'qwen3') AS fb
                        FROM pam_session_events
                    ),
                    d_agg AS (
                        SELECT
                            count(*) FILTER (WHERE embedding IS NOT NULL) AS idx,
                            count(*) FILTER (WHERE embedding_provider = 'qwen3') AS qwen,
                            count(*) FILTER (WHERE embedding_provider != 'qwen3') AS fb
                        FROM pam_search_documents
                    )
                    SELECT
                        s_agg.idx AS sessions_idx,
                        e_agg.idx AS events_idx,
                        d_agg.idx AS docs_idx,
                        (s_agg.qwen + e_agg.qwen + d_agg.qwen) AS qwen_count,
                        (s_agg.fb + e_agg.fb + d_agg.fb) AS fallback_count
                    FROM s_agg, e_agg, d_agg
                    """
                )
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-api] Search status query failed: {exc}")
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
            sessions_indexed=int(row["sessions_idx"]) if row else 0,
            events_indexed=int(row["events_idx"]) if row else 0,
            catalog_docs_indexed=int(row["docs_idx"]) if row else 0,
            qwen3_vectors=int(row["qwen_count"]) if row else 0,
            fallback_vectors=int(row["fallback_count"]) if row else 0,
        )
