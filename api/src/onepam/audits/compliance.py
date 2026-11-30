"""SHA-256 hash-chained immutable audit trail and NIS2/ISO27001/SOC2 compliance exporter."""

from __future__ import annotations

import hashlib
import hmac
import json
import uuid
from datetime import UTC, datetime
from typing import Any, Literal

import asyncpg
from pydantic import BaseModel

ComplianceFramework = Literal["NIS2", "ISO27001", "SOC2"]


class AuditEventRecord(BaseModel):
    """Single tamper-evident entry inside the hash-chained ``audit_events`` ledger."""

    id: str
    occurred_at: str
    event_category: str
    actor: str
    zone: str
    action: str
    target: str
    payload: dict[str, Any]
    prev_hash: str
    event_hash: str


def _compute_event_hash(
    *,
    prev_hash: str,
    occurred_at: str,
    event_category: str,
    actor: str,
    zone: str,
    action: str,
    target: str,
    payload: dict[str, Any],
) -> str:
    """Compute canonical SHA-256 link binding event fields to ``prev_hash``."""
    canonical = json.dumps(
        {
            "prev_hash": prev_hash,
            "occurred_at": occurred_at,
            "event_category": event_category,
            "actor": actor,
            "zone": zone,
            "action": action,
            "target": target,
            "payload": payload,
        },
        sort_keys=True,
        separators=(",", ":"),
    ).encode("utf-8")
    return hashlib.sha256(canonical).hexdigest()


class AuditChainService:
    """Maintains an append-only hash-chained audit ledger with signed framework exports."""

    GENESIS_HASH = "0" * 64

    def __init__(self, *, signing_key: str) -> None:
        self._signing_key = signing_key.encode("utf-8")
        self._pool: asyncpg.Pool | None = None
        self._events: list[AuditEventRecord] = []

    def attach_pool(self, pool: asyncpg.Pool | None) -> None:
        """Attach shared PostgreSQL pool."""
        self._pool = pool

    def seed_defaults(self) -> None:
        """Populate initial audit genesis events when empty."""
        if not self._events:
            self.record_event_sync(
                event_category="system",
                actor="eigenia-airlock",
                zone="corp",
                action="airlock_boot",
                target="pg18-audit-ledger",
                payload={"single_tenant": True, "fips_cipher": "AES-256-GCM"},
            )
            self.record_event_sync(
                event_category="sentinel",
                actor="sentinel-tier1",
                zone="eu-prod",
                action="AUTO_KILL",
                target="SES-PG-2026-002",
                payload={"mitre": "T1048", "risk_score": 100},
            )

    def record_event_sync(
        self,
        *,
        event_category: str,
        actor: str,
        zone: str,
        action: str,
        target: str,
        payload: dict[str, Any] | None = None,
    ) -> AuditEventRecord:
        """Append a cryptographically linked audit event to the local chain."""
        prev = self._events[-1].event_hash if self._events else self.GENESIS_HASH
        ts = datetime.now(UTC).isoformat()
        data = payload or {}
        ev_hash = _compute_event_hash(
            prev_hash=prev,
            occurred_at=ts,
            event_category=event_category,
            actor=actor,
            zone=zone,
            action=action,
            target=target,
            payload=data,
        )
        record = AuditEventRecord(
            id=str(uuid.uuid4()),
            occurred_at=ts,
            event_category=event_category,
            actor=actor,
            zone=zone,
            action=action,
            target=target,
            payload=data,
            prev_hash=prev,
            event_hash=ev_hash,
        )
        self._events.append(record)
        return record

    async def record_event(
        self,
        *,
        event_category: str,
        actor: str,
        zone: str,
        action: str,
        target: str,
        payload: dict[str, Any] | None = None,
    ) -> AuditEventRecord:
        """Append an immutable hash-chained event and flush to PostgreSQL partitioned ledger."""
        record = self.record_event_sync(
            event_category=event_category,
            actor=actor,
            zone=zone,
            action=action,
            target=target,
            payload=payload,
        )
        if self._pool is not None:
            async with self._pool.acquire() as conn:
                await conn.execute(
                    """
                    INSERT INTO audit_events (
                        id, occurred_at, event_category, actor, zone,
                        action, target, payload, prev_hash, event_hash
                    ) VALUES (
                        $1, $2::timestamptz, $3, $4, $5, $6, $7, $8::jsonb, $9, $10
                    )
                    """,
                    uuid.UUID(record.id),
                    datetime.fromisoformat(record.occurred_at),
                    record.event_category,
                    record.actor,
                    record.zone,
                    record.action,
                    record.target,
                    json.dumps(record.payload),
                    record.prev_hash,
                    record.event_hash,
                )
        return record

    def verify_chain(self) -> dict[str, object]:
        """Recompute SHA-256 hashes across the entire chain to detect any tampering."""
        expected_prev = self.GENESIS_HASH
        for idx, ev in enumerate(self._events):
            if ev.prev_hash != expected_prev:
                return {
                    "valid": False,
                    "broken_at_index": idx,
                    "total_events": len(self._events),
                    "head_hash": ev.event_hash,
                }
            recomputed = _compute_event_hash(
                prev_hash=ev.prev_hash,
                occurred_at=ev.occurred_at,
                event_category=ev.event_category,
                actor=ev.actor,
                zone=ev.zone,
                action=ev.action,
                target=ev.target,
                payload=ev.payload,
            )
            if recomputed != ev.event_hash:
                return {
                    "valid": False,
                    "broken_at_index": idx,
                    "total_events": len(self._events),
                    "head_hash": ev.event_hash,
                }
            expected_prev = ev.event_hash

        return {
            "valid": True,
            "total_events": len(self._events),
            "head_hash": expected_prev,
        }

    def export_signed_bundle(self, *, framework: ComplianceFramework = "NIS2") -> dict[str, object]:
        """Generate an HMAC-SHA256 signed compliance evidence package."""
        verification = self.verify_chain()
        body = {
            "framework": framework,
            "exported_at": datetime.now(UTC).isoformat(),
            "chain_verified": verification["valid"],
            "total_events": verification["total_events"],
            "head_hash": verification["head_hash"],
            "events": [e.model_dump() for e in self._events],
        }
        canonical = json.dumps(body, sort_keys=True, separators=(",", ":")).encode("utf-8")
        signature = hmac.new(self._signing_key, canonical, hashlib.sha256).hexdigest()
        body["bundle_hmac_sha256"] = signature
        return body

    def list_events(self) -> list[AuditEventRecord]:
        """Return events most-recent first."""
        return list(reversed(self._events))
