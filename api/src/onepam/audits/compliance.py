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

ComplianceFramework = Literal[
    "NIS2",
    "ISO27001",
    "SOC2",
    "NERC_CIP",
    "IEC62443",
    "AWIA_EPA",
]

_DEFAULT_FRAMEWORK_CONTROLS: dict[str, list[dict[str, str]]] = {
    "NIS2": [
        {
            "control_id": "Art.21(2)(i)-(j)",
            "title": "Access control policies, MFA & privileged asset segregation",
            "evidence_source": "audit_chain + single_use_tokens",
        }
    ],
    "ISO27001": [
        {
            "control_id": "A.8.2",
            "title": "Privileged access rights management & time-boxed elevation",
            "evidence_source": "jit_workflows + ssh_ca",
        }
    ],
    "SOC2": [
        {
            "control_id": "CC6.1",
            "title": "Logical access security & tamper-evident audit ledger",
            "evidence_source": "audit_chain + cdt_merkle_root",
        }
    ],
    "NERC_CIP": [
        {
            "control_id": "CIP-003-9 R2",
            "title": "Low-Impact BES vendor interactive remote access authentication",
            "evidence_source": "jit_workflows + ssh_ca",
        },
        {
            "control_id": "CIP-005-7 R2",
            "title": "Intermediate System interactive remote access, encryption & MFA",
            "evidence_source": "totp_fido2 + native_ssh_gateway + guacd_rdp",
        },
        {
            "control_id": "CIP-010-4 R1",
            "title": "Baseline integrity & SFTP relay transfer SHA-256 hashing",
            "evidence_source": "sftp_sha256_quarantine + audit_chain",
        },
    ],
    "IEC62443": [
        {
            "control_id": "SR 1.1",
            "title": "Human user identification & multifactor authentication across Purdue zones",
            "evidence_source": "totp_fido2 + oidc_saml_auth",
        },
        {
            "control_id": "SR 2.8",
            "title": "Auditable security events & session replay integrity",
            "evidence_source": "audit_chain + asciinema_sha256",
        },
    ],
    "AWIA_EPA": [
        {
            "control_id": "AWIA §1433 / RRA-ERP",
            "title": "MFA-gated vendor remote access to water treatment & dosing controllers",
            "evidence_source": "jit_4eyes + totp_fido2 + ot_soft_exit",
        }
    ],
}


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
        self._siem: Any | None = None
        self._events: list[AuditEventRecord] = []
        self._compliance_controls: list[dict[str, str]] = []

    def attach_compliance_controls(self, controls: list[Any]) -> None:
        """Store Sector Pack compliance control mappings for signed evidence exports."""
        normalized: list[dict[str, str]] = []
        for ctrl in controls:
            if hasattr(ctrl, "model_dump"):
                data = ctrl.model_dump()
            elif isinstance(ctrl, dict):
                data = dict(ctrl)
            else:
                continue
            normalized.append({k: str(v) for k, v in data.items()})
        self._compliance_controls = normalized

    def attach_pool(self, pool: asyncpg.Pool | None) -> None:
        """Attach shared PostgreSQL pool."""
        self._pool = pool

    def attach_siem(self, siem: Any | None) -> None:
        """Attach optional SIEM forwarder for outbound event shipping."""
        self._siem = siem

    async def ensure_loaded_or_seed(self) -> None:
        """Hydrate hash-chained audit events from PostgreSQL or seed initial genesis links."""
        if self._pool is None:
            self.seed_defaults()
            return
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                """
                SELECT id, occurred_at, event_category, actor, zone,
                       action, target, payload, prev_hash, event_hash
                FROM audit_events
                ORDER BY occurred_at ASC, id ASC
                """
            )
        if not rows:
            self._events = []
            await self.record_event(
                event_category="system",
                actor="eigenia-airlock",
                zone="corp",
                action="airlock_boot",
                target="pg18-audit-ledger",
                payload={"single_tenant": True, "fips_cipher": "AES-256-GCM"},
            )
            await self.record_event(
                event_category="sentinel",
                actor="sentinel-tier1",
                zone="eu-prod",
                action="AUTO_KILL",
                target="SES-PG-2026-002",
                payload={"mitre": "T1048", "risk_score": 100},
            )
            return

        records: list[AuditEventRecord] = []
        for row in rows:
            raw_payload = row["payload"]
            payload_dict = (
                json.loads(raw_payload)
                if isinstance(raw_payload, str)
                else dict(raw_payload or {})
            )
            records.append(
                AuditEventRecord(
                    id=str(row["id"]),
                    occurred_at=row["occurred_at"].astimezone(UTC).isoformat(),
                    event_category=row["event_category"],
                    actor=row["actor"],
                    zone=row["zone"],
                    action=row["action"],
                    target=row["target"],
                    payload=payload_dict,
                    prev_hash=row["prev_hash"],
                    event_hash=row["event_hash"],
                )
            )
        # Reorder strictly along prev_hash -> event_hash chain so verify_chain() holds
        by_prev: dict[str, AuditEventRecord] = {rec.prev_hash: rec for rec in records}
        ordered: list[AuditEventRecord] = []
        seen_ids: set[str] = set()
        cursor = self.GENESIS_HASH
        while cursor in by_prev:
            nxt = by_prev[cursor]
            if nxt.id in seen_ids:
                break
            ordered.append(nxt)
            seen_ids.add(nxt.id)
            cursor = nxt.event_hash
        for rec in records:
            if rec.id not in seen_ids:
                ordered.append(rec)
        self._events = ordered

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
        if self._siem is not None:
            payload = record.model_dump()
            if hasattr(self._siem, "enqueue"):
                await self._siem.enqueue(payload)
            else:
                await self._siem.forward_event(payload)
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
        pack_controls = [
            {
                "control_id": c.get("control_id", ""),
                "title": c.get("title", ""),
                "evidence_source": c.get("evidence_source", ""),
                "status": "verified" if verification["valid"] else "review_required",
            }
            for c in self._compliance_controls
            if c.get("framework", "").upper() == framework
        ]
        if not pack_controls:
            pack_controls = [
                {
                    **item,
                    "status": "verified" if verification["valid"] else "review_required",
                }
                for item in _DEFAULT_FRAMEWORK_CONTROLS.get(framework, [])
            ]
        body = {
            "framework": framework,
            "exported_at": datetime.now(UTC).isoformat(),
            "chain_verified": verification["valid"],
            "total_events": verification["total_events"],
            "head_hash": verification["head_hash"],
            "control_coverage": pack_controls,
            "events": [e.model_dump() for e in self._events],
        }
        canonical = json.dumps(body, sort_keys=True, separators=(",", ":")).encode("utf-8")
        signature = hmac.new(self._signing_key, canonical, hashlib.sha256).hexdigest()
        body["bundle_hmac_sha256"] = signature
        return body

    def list_events(self) -> list[AuditEventRecord]:
        """Return events most-recent first."""
        return list(reversed(self._events))
