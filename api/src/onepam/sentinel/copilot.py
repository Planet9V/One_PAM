"""Read-only RAG Operator Copilot grounded in curated critical-infrastructure runbooks."""

from __future__ import annotations

import json
from dataclasses import dataclass
from typing import Any

from pydantic import BaseModel

from onepam.core.logging import get_logger
from onepam.search.embedder import format_pgvector, lexical_hash_embedding

_logger = get_logger(__name__)


@dataclass(frozen=True)
class RunbookDoc:
    """Approved read-only operational runbook snippet."""

    id: str
    title: str
    zone: str
    commands: tuple[str, ...]
    guidance: str


_RUNBOOKS: tuple[RunbookDoc, ...] = (
    RunbookDoc(
        id="rb-pg-locks",
        title="PostgreSQL 18 Lock Contention & Active Query Inspection",
        zone="eu-prod",
        commands=(
            "SELECT pid, state, wait_event_type, left(query, 80) "
            "FROM pg_stat_activity WHERE state != 'idle';",
            "SELECT * FROM pg_locks WHERE NOT granted;",
        ),
        guidance=(
            "Inspect blocking PIDs cleanly with read-only pg_stat_activity "
            "before any termination."
        ),
    ),
    RunbookDoc(
        id="rb-ot-scada",
        title="OT-SCADA PLC Telemetry Health & Break-Glass Verification",
        zone="ot-scada",
        commands=(
            "airlock-diag --zone ot-scada --check-plc-heartbeat",
            "journalctl -u modbus-proxy -n 50 --no-pager",
        ),
        guidance=(
            "Keep Break-Glass safe-mode enabled during substation recovery so "
            "STEP_UP freezes replace hard kills."
        ),
    ),
    RunbookDoc(
        id="rb-k8s-ingress",
        title="Kubernetes Ingress & Control-Plane Read-Only Diagnostics",
        zone="eu-prod",
        commands=(
            "kubectl get pods -n ingress-nginx -o wide",
            "kubectl describe ingress --all-namespaces",
        ),
        guidance="Verify pod health and events before requesting time-boxed write elevation.",
    ),
    RunbookDoc(
        id="rb-mfa-radius",
        title="RADIUS Challenge MFA & 6-Digit Phone TOTP Sync Check",
        zone="corp-idp",
        commands=(
            "ntpq -p",
            "timedatectl status",
        ),
        guidance=(
            "Ensure PAM node NTP clock skew stays within +/- 30s for "
            "Google/Microsoft Authenticator TOTP sync."
        ),
    ),
)


class CopilotAdviceOut(BaseModel):
    """Structured read-only guidance emitted by Operator Copilot."""

    question: str
    zone: str
    runbook_title: str
    diagnostic_commands: list[str]
    guidance: str


class OperatorCopilot:
    """Suggests safe read-only runbook diagnostics backed by PG18 pgvector RAG."""

    def __init__(self, *, dimensions: int = 1024) -> None:
        self.dimensions = dimensions
        self._pool: Any | None = None
        self._indexed = [
            (
                rb,
                lexical_hash_embedding(
                    f"{rb.title} {rb.zone} {rb.guidance} {' '.join(rb.commands)}",
                    dimensions=dimensions,
                ),
            )
            for rb in _RUNBOOKS
        ]

    def attach_pool(self, pool: Any | None) -> None:
        """Attach shared PostgreSQL 18 + pgvector asyncpg pool."""
        self._pool = pool

    async def ensure_seeded_pgvector(self) -> None:
        """Ensure ``runbook_chunks`` table exists and upsert curated runbook vectors."""
        if self._pool is None:
            return
        async with self._pool.acquire() as conn:
            await conn.execute("CREATE EXTENSION IF NOT EXISTS vector;")
            await conn.execute(
                """
                CREATE TABLE IF NOT EXISTS runbook_chunks (
                    chunk_id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    zone TEXT NOT NULL,
                    commands JSONB NOT NULL DEFAULT '[]'::jsonb,
                    guidance TEXT NOT NULL,
                    embedding vector(1024) NOT NULL,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
                );
                """
            )
            await conn.execute(
                """
                CREATE INDEX IF NOT EXISTS idx_runbook_chunks_embedding_hnsw
                ON runbook_chunks USING hnsw (embedding vector_cosine_ops);
                """
            )
            for rb, vec in self._indexed:
                await conn.execute(
                    """
                    INSERT INTO runbook_chunks (
                        chunk_id, title, zone, commands, guidance, embedding
                    ) VALUES ($1, $2, $3, $4::jsonb, $5, $6::vector)
                    ON CONFLICT (chunk_id) DO UPDATE SET
                        title = EXCLUDED.title,
                        zone = EXCLUDED.zone,
                        commands = EXCLUDED.commands,
                        guidance = EXCLUDED.guidance,
                        embedding = EXCLUDED.embedding
                    """,
                    rb.id,
                    rb.title,
                    rb.zone,
                    json.dumps(list(rb.commands)),
                    rb.guidance,
                    format_pgvector(vec),
                )

    async def advise_async(self, *, question: str, zone: str = "eu-prod") -> CopilotAdviceOut:
        """Query PG18 ``runbook_chunks`` HNSW index when attached, else in-memory RAG."""
        if self._pool is not None:
            try:
                q_vec = lexical_hash_embedding(f"{zone} {question}", dimensions=self.dimensions)
                vec_lit = format_pgvector(q_vec)
                async with self._pool.acquire() as conn:
                    rows = await conn.fetch(
                        """
                        SELECT chunk_id, title, zone, commands, guidance,
                               1.0 - (embedding <=> $1::vector) AS similarity
                        FROM runbook_chunks
                        ORDER BY embedding <=> $1::vector
                        LIMIT 3
                        """,
                        vec_lit,
                    )
                if rows:
                    q_tokens = {
                        tok for tok in question.lower().replace(",", " ").split() if len(tok) >= 3
                    }
                    best = rows[0]
                    best_score = -1.0
                    for row in rows:
                        cmds = (
                            json.loads(row["commands"])
                            if isinstance(row["commands"], str)
                            else list(row["commands"] or [])
                        )
                        haystack = f"{row['title']} {row['guidance']} {' '.join(cmds)}".lower()
                        score = float(row["similarity"]) + 0.25 * sum(
                            1 for tok in q_tokens if tok in haystack
                        )
                        if str(row["zone"]) == zone:
                            score += 0.15
                        if score > best_score:
                            best_score = score
                            best = row
                    best_cmds = (
                        json.loads(best["commands"])
                        if isinstance(best["commands"], str)
                        else list(best["commands"] or [])
                    )
                    return CopilotAdviceOut(
                        question=question,
                        zone=zone,
                        runbook_title=str(best["title"]),
                        diagnostic_commands=[str(c) for c in best_cmds],
                        guidance=str(best["guidance"]),
                    )
            except Exception as exc:  # noqa: BLE001
                _logger.warning(f"[onepam-copilot] pgvector RAG fallback: {exc}")
        return self.advise(question=question, zone=zone)

    def advise(self, *, question: str, zone: str = "eu-prod") -> CopilotAdviceOut:
        """Retrieve the closest approved runbook and safe read-only diagnostic commands."""
        q_lower = question.lower()
        q_tokens = {tok for tok in q_lower.replace(",", " ").split() if len(tok) >= 3}
        q_vec = lexical_hash_embedding(f"{zone} {question}", dimensions=self.dimensions)
        best_rb = _RUNBOOKS[0]
        best_score = -1.0
        for rb, r_vec in self._indexed:
            haystack = f"{rb.title} {rb.guidance} {' '.join(rb.commands)}".lower()
            token_hits = sum(1 for tok in q_tokens if tok in haystack)
            sim = sum(a * b for a, b in zip(q_vec, r_vec, strict=True)) + 0.25 * token_hits
            if rb.zone == zone:
                sim += 0.15
            if sim > best_score:
                best_score = sim
                best_rb = rb

        return CopilotAdviceOut(
            question=question,
            zone=zone,
            runbook_title=best_rb.title,
            diagnostic_commands=list(best_rb.commands),
            guidance=best_rb.guidance,
        )

    def list_runbooks(self) -> list[dict[str, object]]:
        """Export indexed curated runbooks for client onboarding portability."""
        return [
            {
                "id": rb.id,
                "title": rb.title,
                "zone": rb.zone,
                "commands": list(rb.commands),
                "guidance": rb.guidance,
            }
            for rb, _ in self._indexed
        ]

    def replace_runbooks(self, items: list[dict[str, object]]) -> list[dict[str, object]]:
        """Replace curated runbook index from an imported client blueprint."""
        rebuilt: list[tuple[RunbookDoc, list[float]]] = []
        for raw in items:
            rb = RunbookDoc(
                id=str(raw.get("id", "rb-imported")),
                title=str(raw.get("title", "Imported Runbook")),
                zone=str(raw.get("zone", "eu-prod")),
                commands=tuple(str(c) for c in (raw.get("commands") or [])),
                guidance=str(raw.get("guidance", "")),
            )
            vec = lexical_hash_embedding(
                f"{rb.title} {rb.zone} {rb.guidance} {' '.join(rb.commands)}",
                dimensions=self.dimensions,
            )
            rebuilt.append((rb, vec))
        if rebuilt:
            self._indexed = rebuilt
        return self.list_runbooks()
