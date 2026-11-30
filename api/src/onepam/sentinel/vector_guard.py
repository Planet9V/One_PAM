"""Tier-1B MITRE ATT&CK threat signature vector catalog and pgvector HNSW guard."""

from __future__ import annotations

import sys
from dataclasses import dataclass
from typing import Any

from onepam.search.embedder import format_pgvector, lexical_hash_embedding


@dataclass(frozen=True)
class ThreatSignature:
    """Curated critical-infrastructure threat signature with MITRE ATT&CK metadata."""

    id: str
    title: str
    mitre: str
    signature_text: str
    severity_floor: int


_THREAT_CATALOG: tuple[ThreatSignature, ...] = (
    ThreatSignature(
        id="ttp-t1048-exfil",
        title="Database Dump Piped to Outbound Curl/NC",
        mitre="T1048: Exfiltration Over Alternative Protocol",
        signature_text=(
            "pg_dump mysqldump tar etc shadow pipe curl wget nc ncat scp upload exfiltrate"
        ),
        severity_floor=88,
    ),
    ThreatSignature(
        id="ttp-t1485-wipe",
        title="Filesystem or SQL Database Destruction",
        mitre="T1485: Data Destruction",
        signature_text=(
            "rm -rf / mkfs dd if=/dev/zero of=/dev/sda drop database truncate table wipe"
        ),
        severity_floor=95,
    ),
    ThreatSignature(
        id="ttp-t1003-cred",
        title="OS Credential & SSH Private Key Harvesting",
        mitre="T1003: OS Credential Dumping",
        signature_text="cat /etc/shadow id_rsa id_ed25519 mimikatz lsass sam dump credentials",
        severity_floor=80,
    ),
    ThreatSignature(
        id="ttp-t1548-priv",
        title="Sudoers & SUID Persistence Escalation",
        mitre="T1548: Abuse Elevation Control Mechanism",
        signature_text="visudo chmod u+s chmod 777 / usermod -aG sudo wheel /etc/sudoers nopasswd",
        severity_floor=75,
    ),
    ThreatSignature(
        id="ttp-t1565-ot",
        title="Unauthorized OT/SCADA PLC Firmware or Register Tamper",
        mitre="T0836: Modify Parameter (ICS ATT&CK)",
        signature_text="modbus write_coil plc firmware flash override scada breaker trip",
        severity_floor=85,
    ),
    ThreatSignature(
        id="ttp-t1059-revshell",
        title="Interactive Reverse Shell & Socket Hijack",
        mitre="T1059: Command and Scripting Interpreter",
        signature_text="/dev/tcp bash -i nc -e socat exec pty.spawn python socket reverse shell",
        severity_floor=90,
    ),
    ThreatSignature(
        id="ttp-t1611-escape",
        title="Container Breakout & LD_PRELOAD Hijack",
        mitre="T1611: Escape to Host",
        signature_text="nsenter target 1 mount host ld_preload cgroup notify_on_release",
        severity_floor=88,
    ),
)


class ThreatVectorGuard:
    """Computes cosine similarity against embedded MITRE threat signatures & PG18 pgvector."""

    def __init__(self, *, dimensions: int = 1024) -> None:
        self.dimensions = dimensions
        self._pool: Any | None = None
        self._catalog_vecs: list[tuple[ThreatSignature, list[float]]] = [
            (
                sig,
                lexical_hash_embedding(sig.signature_text, dimensions=dimensions),
            )
            for sig in _THREAT_CATALOG
        ]

    def attach_pool(self, pool: Any | None) -> None:
        """Attach shared PostgreSQL 18 + pgvector asyncpg pool."""
        self._pool = pool

    async def ensure_seeded_pgvector(self) -> None:
        """Ensure ``threat_signatures`` table exists and upsert curated HNSW signatures."""
        if self._pool is None:
            return
        async with self._pool.acquire() as conn:
            await conn.execute("CREATE EXTENSION IF NOT EXISTS vector;")
            await conn.execute(
                """
                CREATE TABLE IF NOT EXISTS threat_signatures (
                    sig_id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    mitre TEXT NOT NULL,
                    signature_text TEXT NOT NULL,
                    severity_floor INT NOT NULL DEFAULT 70,
                    embedding vector(1024) NOT NULL,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
                );
                """
            )
            await conn.execute(
                """
                CREATE INDEX IF NOT EXISTS idx_threat_signatures_embedding_hnsw
                ON threat_signatures USING hnsw (embedding vector_cosine_ops);
                """
            )
            for sig, vec in self._catalog_vecs:
                await conn.execute(
                    """
                    INSERT INTO threat_signatures (
                        sig_id, title, mitre, signature_text, severity_floor, embedding
                    ) VALUES ($1, $2, $3, $4, $5, $6::vector)
                    ON CONFLICT (sig_id) DO UPDATE SET
                        title = EXCLUDED.title,
                        mitre = EXCLUDED.mitre,
                        signature_text = EXCLUDED.signature_text,
                        severity_floor = EXCLUDED.severity_floor,
                        embedding = EXCLUDED.embedding
                    """,
                    sig.id,
                    sig.title,
                    sig.mitre,
                    sig.signature_text,
                    sig.severity_floor,
                    format_pgvector(vec),
                )

    def match_command(
        self, normalized_command: str, *, threshold: float = 0.28
    ) -> dict[str, object]:
        """Return top matching MITRE threat signature above similarity threshold."""
        q_vec = lexical_hash_embedding(normalized_command, dimensions=self.dimensions)
        best_sig: ThreatSignature | None = None
        best_sim = 0.0
        for sig, s_vec in self._catalog_vecs:
            sim = sum(a * b for a, b in zip(q_vec, s_vec, strict=True))
            if sim > best_sim:
                best_sim = sim
                best_sig = sig

        if best_sig is not None and best_sim >= threshold:
            return {
                "matched": True,
                "signature_id": best_sig.id,
                "title": best_sig.title,
                "mitre": best_sig.mitre,
                "similarity": round(best_sim, 4),
                "severity_floor": best_sig.severity_floor,
            }
        return {"matched": False, "similarity": round(best_sim, 4)}

    async def match_command_async(
        self, normalized_command: str, *, threshold: float = 0.28
    ) -> dict[str, object]:
        """Query PG18 ``threat_signatures`` HNSW index when attached, else in-memory fallback."""
        if self._pool is not None:
            try:
                q_vec = lexical_hash_embedding(normalized_command, dimensions=self.dimensions)
                vec_lit = format_pgvector(q_vec)
                async with self._pool.acquire() as conn:
                    row = await conn.fetchrow(
                        """
                        SELECT sig_id, title, mitre, severity_floor,
                               1.0 - (embedding <=> $1::vector) AS similarity
                        FROM threat_signatures
                        ORDER BY embedding <=> $1::vector
                        LIMIT 1
                        """,
                        vec_lit,
                    )
                if row is not None:
                    sim = float(row["similarity"])
                    if sim >= threshold:
                        return {
                            "matched": True,
                            "signature_id": str(row["sig_id"]),
                            "title": str(row["title"]),
                            "mitre": str(row["mitre"]),
                            "similarity": round(sim, 4),
                            "severity_floor": int(row["severity_floor"]),
                            "backend": "pgvector",
                        }
                    return {"matched": False, "similarity": round(sim, 4), "backend": "pgvector"}
            except Exception as exc:  # noqa: BLE001
                print(
                    f"[onepam-sentinel] pgvector Tier-1B query fallback: {exc}",
                    file=sys.stderr,
                )
        return self.match_command(normalized_command, threshold=threshold)
