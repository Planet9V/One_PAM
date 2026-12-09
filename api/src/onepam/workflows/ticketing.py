"""Pluggable ITSM Ticketing Providers (Builtin, GitHub Issues, Notion, Jira, ServiceNow)."""

from __future__ import annotations

import json
import re
import uuid
from datetime import UTC, datetime
from typing import Any, Protocol

import asyncpg
import httpx
from pydantic import BaseModel, Field

from onepam.core.config import AirlockSettings
from onepam.core.logging import get_logger
from onepam.core.retry import async_retry
from onepam.sentinel.session_guard import is_ot_zone

_logger = get_logger(__name__)

_BREAK_GLASS_KEYWORDS = ("emergency", "outage", "trip", "fault", "blackout", "break-glass")


class TicketVerificationResult(BaseModel):
    """Structured result from verifying a change/incident ticket before JIT grant."""

    valid: bool
    ticket_ref: str
    provider: str
    status: str
    summary: str = ""
    maintenance_window_active: bool = True
    break_glass_bypass: bool = False
    external_url: str = ""


class TicketRecord(BaseModel):
    """Standardized ITSM ticket record created via Airlock."""

    ticket_ref: str
    provider: str
    title: str
    description: str = ""
    requester: str
    asset_id: str
    zone: str
    priority: str = "normal"
    status: str
    notes: list[str] = Field(default_factory=list)
    created_at: str = Field(default_factory=lambda: datetime.now(UTC).isoformat())
    updated_at: str = Field(default_factory=lambda: datetime.now(UTC).isoformat())
    closed_at: str | None = None
    external_url: str = ""


class TicketCreateIn(BaseModel):
    """Payload to open an ITSM ticket from the Airlock console or workflow."""

    title: str = Field(min_length=3, max_length=200)
    requester: str = Field(min_length=1, max_length=120)
    asset_id: str = Field(min_length=1, max_length=120)
    zone: str = Field(min_length=1, max_length=64)
    reason: str = Field(default="OT maintenance access request", max_length=500)
    description: str = Field(default="", max_length=1000)
    priority: str = Field(default="normal", max_length=32)


class TicketCloseIn(BaseModel):
    """Payload to close an open work-order ticket with optional summary notes."""

    comment: str = Field(default="", max_length=500)
    session_summary: str = Field(default="", max_length=1000)


class TicketProvider(Protocol):
    """Protocol implemented by every pluggable ITSM ticketing integration."""

    name: str

    async def verify_ticket(
        self,
        ticket_ref: str,
        *,
        asset_id: str = "",
        zone: str = "",
        reason: str = "",
    ) -> TicketVerificationResult: ...

    async def create_ticket(
        self,
        *,
        title: str,
        requester: str,
        asset_id: str,
        zone: str,
        reason: str,
    ) -> TicketRecord: ...

    async def append_decision(
        self,
        ticket_ref: str,
        *,
        decision: str,
        approver: str,
        comment: str = "",
    ) -> bool: ...


class AirlockBuiltinTicketProvider:
    """Zero-dependency built-in sovereign ticketing store with PG18 persistence."""

    name = "builtin"

    def __init__(self) -> None:
        now_iso = datetime.now(UTC).isoformat()
        self._pool: asyncpg.Pool | None = None
        self._tickets: dict[str, TicketRecord] = {
            "INC-2026-4401": TicketRecord(
                ticket_ref="INC-2026-4401",
                provider=self.name,
                title="Scheduled relay firmware inspection",
                description="Verify relay protection settings during scheduled substation window.",
                requester="elena",
                asset_id="ast:scada-hmi",
                zone="ot-scada",
                priority="high",
                status="approved",
                created_at=now_iso,
                updated_at=now_iso,
            ),
            "CHG-OT-2026-101": TicketRecord(
                ticket_ref="CHG-OT-2026-101",
                provider=self.name,
                title="DERMS inverter volt-var curve calibration",
                description="Calibrate feeder volt-var curve parameters.",
                requester="marco",
                asset_id="ast:derms-ctrl",
                zone="ot-derms",
                priority="normal",
                status="approved",
                created_at=now_iso,
                updated_at=now_iso,
            ),
        }
        self._notes: dict[str, list[str]] = {}

    def attach_pool(self, pool: asyncpg.Pool | None) -> None:
        """Attach shared PostgreSQL pool for durable built-in ticket storage."""
        self._pool = pool

    async def ensure_schema_and_seed(self) -> None:
        """Ensure ``pam_tickets`` table exists, seed demo defaults if empty, and hydrate."""
        if self._pool is None:
            return
        try:
            async with self._pool.acquire() as conn:
                await conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS pam_tickets (
                        ticket_ref TEXT PRIMARY KEY,
                        provider TEXT NOT NULL DEFAULT 'builtin',
                        title TEXT NOT NULL,
                        description TEXT NOT NULL DEFAULT '',
                        requester TEXT NOT NULL,
                        asset_id TEXT NOT NULL DEFAULT '',
                        zone TEXT NOT NULL DEFAULT 'ot-scada',
                        priority TEXT NOT NULL DEFAULT 'normal',
                        status TEXT NOT NULL DEFAULT 'open',
                        external_url TEXT NOT NULL DEFAULT '',
                        notes_json JSONB NOT NULL DEFAULT '[]'::jsonb,
                        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                        closed_at TIMESTAMPTZ
                    );
                    """
                )
                rows = await conn.fetch(
                    """
                    SELECT ticket_ref, provider, title, description, requester, asset_id,
                           zone, priority, status, external_url, notes_json,
                           created_at, updated_at, closed_at
                    FROM pam_tickets
                    ORDER BY created_at ASC
                    """
                )
                if rows:
                    self._tickets = {}
                    self._notes = {}
                    for r in rows:
                        raw_notes = r["notes_json"]
                        notes_list = (
                            json.loads(raw_notes)
                            if isinstance(raw_notes, str)
                            else list(raw_notes or [])
                        )
                        rec = TicketRecord(
                            ticket_ref=str(r["ticket_ref"]),
                            provider=str(r["provider"]),
                            title=str(r["title"]),
                            description=str(r["description"] or ""),
                            requester=str(r["requester"]),
                            asset_id=str(r["asset_id"] or ""),
                            zone=str(r["zone"] or "ot-scada"),
                            priority=str(r["priority"] or "normal"),
                            status=str(r["status"]),
                            notes=[str(x) for x in notes_list],
                            external_url=str(r["external_url"] or ""),
                            created_at=r["created_at"].astimezone(UTC).isoformat(),
                            updated_at=r["updated_at"].astimezone(UTC).isoformat(),
                            closed_at=(
                                r["closed_at"].astimezone(UTC).isoformat()
                                if r["closed_at"]
                                else None
                            ),
                        )
                        self._tickets[rec.ticket_ref] = rec
                        self._notes[rec.ticket_ref] = list(rec.notes)
                else:
                    for rec in self._tickets.values():
                        await self._persist_ticket(rec)
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-ticket] PG18 pam_tickets load skipped: {exc}")

    async def _persist_ticket(self, rec: TicketRecord) -> None:
        """Upsert a built-in ticket row into PostgreSQL."""
        if self._pool is None:
            return
        try:
            async with self._pool.acquire() as conn:
                await conn.execute(
                    """
                    INSERT INTO pam_tickets (
                        ticket_ref, provider, title, description, requester, asset_id,
                        zone, priority, status, external_url, notes_json,
                        created_at, updated_at, closed_at
                    ) VALUES (
                        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb,
                        $12::timestamptz, $13::timestamptz, $14::timestamptz
                    )
                    ON CONFLICT (ticket_ref) DO UPDATE SET
                        title = EXCLUDED.title,
                        description = EXCLUDED.description,
                        priority = EXCLUDED.priority,
                        status = EXCLUDED.status,
                        notes_json = EXCLUDED.notes_json,
                        updated_at = now(),
                        closed_at = EXCLUDED.closed_at
                    """,
                    rec.ticket_ref,
                    rec.provider,
                    rec.title,
                    rec.description,
                    rec.requester,
                    rec.asset_id,
                    rec.zone,
                    rec.priority,
                    rec.status,
                    rec.external_url,
                    json.dumps(self._notes.get(rec.ticket_ref, rec.notes)),
                    datetime.fromisoformat(rec.created_at),
                    datetime.fromisoformat(rec.updated_at),
                    datetime.fromisoformat(rec.closed_at) if rec.closed_at else None,
                )
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-ticket] PG18 persist skipped: {exc}")

    def list_tickets(self, *, status: str | None = None, query: str = "") -> list[TicketRecord]:
        """Return built-in Airlock tickets most recent first with optional filtering."""
        q = query.strip().lower()
        items = list(reversed(self._tickets.values()))
        out: list[TicketRecord] = []
        for rec in items:
            if status and status != "all" and rec.status.lower() != status.lower():
                continue
            if q and not (
                q in rec.ticket_ref.lower()
                or q in rec.title.lower()
                or q in rec.requester.lower()
                or q in rec.asset_id.lower()
                or q in rec.zone.lower()
            ):
                continue
            notes = list(self._notes.get(rec.ticket_ref, rec.notes))
            out.append(rec.model_copy(update={"notes": notes}))
        return out

    async def verify_ticket(
        self,
        ticket_ref: str,
        *,
        asset_id: str = "",
        zone: str = "",
        reason: str = "",
    ) -> TicketVerificationResult:
        """Verify ticket reference against internal store or valid formatted change prefix."""
        clean_ref = ticket_ref.strip()
        if not clean_ref:
            return TicketVerificationResult(
                valid=False,
                ticket_ref="",
                provider=self.name,
                status="not_found",
                summary="Empty ticket reference",
            )
        rec = self._tickets.get(clean_ref)
        if rec is not None:
            is_open = rec.status.lower() not in {"closed", "rejected", "cancelled"}
            return TicketVerificationResult(
                valid=is_open,
                ticket_ref=rec.ticket_ref,
                provider=self.name,
                status=rec.status,
                summary=rec.title,
            )
        if re.match(r"^(INC|CHG|WO|AIR|RITM)-?[A-Za-z0-9-]+$", clean_ref):
            return TicketVerificationResult(
                valid=True,
                ticket_ref=clean_ref,
                provider=self.name,
                status="accepted",
                summary=f"Accepted sovereign change reference {clean_ref}",
            )
        return TicketVerificationResult(
            valid=False,
            ticket_ref=clean_ref,
            provider=self.name,
            status="not_found",
            summary=f"Ticket {clean_ref} not found",
        )

    async def create_ticket(
        self,
        *,
        title: str,
        requester: str,
        asset_id: str,
        zone: str,
        reason: str,
        description: str = "",
        priority: str = "normal",
    ) -> TicketRecord:
        """Create and persist a built-in Airlock change ticket."""
        ref = f"AIR-{str(uuid.uuid4())[:8].upper()}"
        now_iso = datetime.now(UTC).isoformat()
        record = TicketRecord(
            ticket_ref=ref,
            provider=self.name,
            title=title,
            description=description or reason,
            requester=requester,
            asset_id=asset_id,
            zone=zone,
            priority=priority or "normal",
            status="open",
            notes=[f"Opened by {requester}: {reason}"],
            created_at=now_iso,
            updated_at=now_iso,
        )
        self._tickets[ref] = record
        self._notes[ref] = list(record.notes)
        await self._persist_ticket(record)
        return record

    async def close_ticket(
        self,
        ticket_ref: str,
        *,
        actor: str,
        comment: str = "",
        session_summary: str = "",
    ) -> TicketRecord:
        """Close a built-in Airlock ticket with closing comment and optional session summary."""
        rec = self._tickets.get(ticket_ref.strip())
        if rec is None:
            raise KeyError(f"Ticket '{ticket_ref}' not found")
        now_iso = datetime.now(UTC).isoformat()
        note_parts = [f"Closed by {actor}"]
        if comment.strip():
            note_parts.append(comment.strip())
        if session_summary.strip():
            note_parts.append(f"Session summary: {session_summary.strip()}")
        notes = list(self._notes.get(rec.ticket_ref, rec.notes))
        notes.append(" — ".join(note_parts))
        self._notes[rec.ticket_ref] = notes
        updated = rec.model_copy(
            update={
                "status": "closed",
                "notes": notes,
                "updated_at": now_iso,
                "closed_at": now_iso,
            }
        )
        self._tickets[rec.ticket_ref] = updated
        await self._persist_ticket(updated)
        return updated

    async def append_decision(
        self,
        ticket_ref: str,
        *,
        decision: str,
        approver: str,
        comment: str = "",
    ) -> bool:
        """Attach an approval/denial audit note to an Airlock built-in ticket."""
        note = f"{decision} by {approver}: {comment}".strip()
        notes = self._notes.setdefault(ticket_ref, [])
        notes.append(note)
        if ticket_ref in self._tickets:
            rec = self._tickets[ticket_ref]
            next_status = rec.status
            if decision in {"approve", "approved", "deny", "denied"}:
                next_status = "approved" if decision.startswith("approve") else "rejected"
            updated = rec.model_copy(
                update={
                    "status": next_status,
                    "notes": list(notes),
                    "updated_at": datetime.now(UTC).isoformat(),
                }
            )
            self._tickets[ticket_ref] = updated
            await self._persist_ticket(updated)
        return True


class GitHubIssuesTicketProvider:
    """Open-source reference ITSM ticketing via GitHub Issues REST API."""

    name = "github"

    def __init__(self, *, repo: str, token: str = "", verify_ssl: bool = True) -> None:
        self.repo = repo.strip().strip("/")
        self.token = token.strip()
        self.verify_ssl = verify_ssl

    def _headers(self) -> dict[str, str]:
        headers = {"Accept": "application/vnd.github+json"}
        if self.token:
            headers["Authorization"] = f"Bearer {self.token}"
        return headers

    @staticmethod
    def _extract_issue_number(ticket_ref: str) -> str | None:
        match = re.search(r"(\d+)$", ticket_ref.strip())
        return match.group(1) if match else None

    async def verify_ticket(
        self,
        ticket_ref: str,
        *,
        asset_id: str = "",
        zone: str = "",
        reason: str = "",
    ) -> TicketVerificationResult:
        """Verify an open GitHub Issue in `repo` matching `ticket_ref`."""
        issue_num = self._extract_issue_number(ticket_ref)
        if not self.repo or not issue_num:
            return TicketVerificationResult(
                valid=False,
                ticket_ref=ticket_ref,
                provider=self.name,
                status="not_found",
                summary="GitHub repo or numeric issue reference missing",
            )
        url = f"https://api.github.com/repos/{self.repo}/issues/{issue_num}"

        async def _get() -> dict[str, Any]:
            async with httpx.AsyncClient(timeout=6.0, verify=self.verify_ssl) as client:
                resp = await client.get(url, headers=self._headers())
                if resp.status_code == 404:
                    return {"_not_found": True}
                resp.raise_for_status()
                return resp.json()

        data = await async_retry(_get, max_attempts=3, base_delay=0.2, operation_name="gh_verify")
        if data.get("_not_found"):
            return TicketVerificationResult(
                valid=False,
                ticket_ref=ticket_ref,
                provider=self.name,
                status="not_found",
            )
        state = str(data.get("state", "closed")).lower()
        return TicketVerificationResult(
            valid=state == "open",
            ticket_ref=f"GH-{issue_num}",
            provider=self.name,
            status=state,
            summary=str(data.get("title", "")),
            external_url=str(data.get("html_url", "")),
        )

    async def create_ticket(
        self,
        *,
        title: str,
        requester: str,
        asset_id: str,
        zone: str,
        reason: str,
    ) -> TicketRecord:
        """Create a GitHub Issue representing a privileged access request."""
        if not self.repo:
            raise ValueError("AIRLOCK_TICKET_GITHUB_REPO must be set for GitHub ticketing.")
        url = f"https://api.github.com/repos/{self.repo}/issues"
        payload = {
            "title": title,
            "body": (
                f"Requester: `{requester}`\n"
                f"Asset: `{asset_id}`\nZone: `{zone}`\n\nReason:\n{reason}"
            ),
            "labels": ["airlock-jit", zone],
        }

        async def _post() -> dict[str, Any]:
            async with httpx.AsyncClient(timeout=6.0, verify=self.verify_ssl) as client:
                resp = await client.post(url, json=payload, headers=self._headers())
                resp.raise_for_status()
                return resp.json()

        data = await async_retry(_post, max_attempts=3, base_delay=0.2, operation_name="gh_create")
        return TicketRecord(
            ticket_ref=f"GH-{data['number']}",
            provider=self.name,
            title=str(data.get("title", title)),
            requester=requester,
            asset_id=asset_id,
            zone=zone,
            status=str(data.get("state", "open")),
            external_url=str(data.get("html_url", "")),
        )

    async def append_decision(
        self,
        ticket_ref: str,
        *,
        decision: str,
        approver: str,
        comment: str = "",
    ) -> bool:
        """Post JIT approval decision comment onto the linked GitHub Issue."""
        issue_num = self._extract_issue_number(ticket_ref)
        if not self.repo or not issue_num:
            return False
        url = f"https://api.github.com/repos/{self.repo}/issues/{issue_num}/comments"
        body = f"**Airlock JIT Decision:** `{decision}` by `{approver}`. {comment}".strip()

        async def _post() -> bool:
            async with httpx.AsyncClient(timeout=6.0, verify=self.verify_ssl) as client:
                resp = await client.post(url, json={"body": body}, headers=self._headers())
                resp.raise_for_status()
            return True

        try:
            return await async_retry(
                _post, max_attempts=3, base_delay=0.2, operation_name="gh_comment"
            )
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-ticket] GitHub comment failed: {exc}")
            return False


class NotionTicketProvider:
    """Notion Database REST integration compatible with the Notion Free Plan."""

    name = "notion"
    api_base = "https://api.notion.com/v1"
    notion_version = "2022-06-28"

    def __init__(self, *, token: str, database_id: str, verify_ssl: bool = True) -> None:
        self.token = token.strip()
        self.database_id = database_id.strip()
        self.verify_ssl = verify_ssl

    def _headers(self) -> dict[str, str]:
        return {
            "Authorization": f"Bearer {self.token}",
            "Notion-Version": self.notion_version,
            "Content-Type": "application/json",
        }

    @staticmethod
    def _extract_status_from_page(page: dict[str, Any]) -> tuple[str, str]:
        props = page.get("properties", {})
        status = "open"
        title = ""
        for prop in props.values():
            if not isinstance(prop, dict):
                continue
            ptype = prop.get("type")
            if ptype == "status" and isinstance(prop.get("status"), dict):
                status = str(prop["status"].get("name", status))
            elif ptype == "select" and isinstance(prop.get("select"), dict):
                status = str(prop["select"].get("name", status))
            elif ptype == "title" and isinstance(prop.get("title"), list):
                title = "".join(t.get("plain_text", "") for t in prop["title"])
        return status, title

    async def verify_ticket(
        self,
        ticket_ref: str,
        *,
        asset_id: str = "",
        zone: str = "",
        reason: str = "",
    ) -> TicketVerificationResult:
        """Query Notion database or retrieve page directly to validate status."""
        if not self.token or not self.database_id:
            return TicketVerificationResult(
                valid=False,
                ticket_ref=ticket_ref,
                provider=self.name,
                status="unconfigured",
            )
        query_url = f"{self.api_base}/databases/{self.database_id}/query"
        body = {
            "filter": {"property": "Name", "title": {"contains": ticket_ref.strip()}},
            "page_size": 1,
        }

        async def _query() -> dict[str, Any]:
            async with httpx.AsyncClient(timeout=6.0, verify=self.verify_ssl) as client:
                resp = await client.post(query_url, json=body, headers=self._headers())
                resp.raise_for_status()
                return resp.json()

        data = await async_retry(_query, max_attempts=3, base_delay=0.2, operation_name="notion_q")
        results = data.get("results", [])
        if not results:
            return TicketVerificationResult(
                valid=False,
                ticket_ref=ticket_ref,
                provider=self.name,
                status="not_found",
            )
        page = results[0]
        status, title = self._extract_status_from_page(page)
        valid = status.lower() not in {"done", "closed", "rejected", "archived"}
        return TicketVerificationResult(
            valid=valid,
            ticket_ref=ticket_ref,
            provider=self.name,
            status=status,
            summary=title,
            external_url=str(page.get("url", "")),
        )

    async def create_ticket(
        self,
        *,
        title: str,
        requester: str,
        asset_id: str,
        zone: str,
        reason: str,
    ) -> TicketRecord:
        """Create a Notion database page tracking the Airlock JIT request."""
        if not self.token or not self.database_id:
            raise ValueError("Notion token and database_id are required.")
        ref = f"NOTION-{str(uuid.uuid4())[:6].upper()}"
        payload = {
            "parent": {"database_id": self.database_id},
            "properties": {
                "Name": {"title": [{"text": {"content": f"[{ref}] {title}"}}]},
            },
            "children": [
                {
                    "object": "block",
                    "type": "paragraph",
                    "paragraph": {
                        "rich_text": [
                            {
                                "type": "text",
                                "text": {
                                    "content": (
                                        f"Requester: {requester} | Asset: {asset_id} | "
                                        f"Zone: {zone} | Reason: {reason}"
                                    )
                                },
                            }
                        ]
                    },
                }
            ],
        }

        async def _post() -> dict[str, Any]:
            async with httpx.AsyncClient(timeout=6.0, verify=self.verify_ssl) as client:
                resp = await client.post(
                    f"{self.api_base}/pages", json=payload, headers=self._headers()
                )
                resp.raise_for_status()
                return resp.json()

        data = await async_retry(_post, max_attempts=3, base_delay=0.2, operation_name="notion_c")
        return TicketRecord(
            ticket_ref=ref,
            provider=self.name,
            title=title,
            requester=requester,
            asset_id=asset_id,
            zone=zone,
            status="open",
            external_url=str(data.get("url", "")),
        )

    async def append_decision(
        self,
        ticket_ref: str,
        *,
        decision: str,
        approver: str,
        comment: str = "",
    ) -> bool:
        """Find matching Notion page and append a JIT approval comment."""
        if not self.token or not self.database_id:
            return False
        try:
            ver = await self.verify_ticket(ticket_ref)
            if not ver.external_url:
                return False
            page_id = ver.external_url.rstrip("/").split("-")[-1]
            payload = {
                "parent": {"page_id": page_id},
                "rich_text": [
                    {
                        "type": "text",
                        "text": {
                            "content": f"Airlock decision={decision} approver={approver} {comment}"
                        },
                    }
                ],
            }
            async with httpx.AsyncClient(timeout=6.0, verify=self.verify_ssl) as client:
                resp = await client.post(
                    f"{self.api_base}/comments", json=payload, headers=self._headers()
                )
                resp.raise_for_status()
            return True
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-ticket] Notion decision append failed: {exc}")
            return False


class JiraTicketProvider:
    """Atlassian Jira REST API v3 provider."""

    name = "jira"

    def __init__(self, *, base_url: str, token: str, verify_ssl: bool = True) -> None:
        self.base_url = base_url.strip().rstrip("/")
        self.token = token.strip()
        self.verify_ssl = verify_ssl

    def _headers(self) -> dict[str, str]:
        return {
            "Authorization": f"Bearer {self.token}",
            "Accept": "application/json",
            "Content-Type": "application/json",
        }

    async def verify_ticket(
        self,
        ticket_ref: str,
        *,
        asset_id: str = "",
        zone: str = "",
        reason: str = "",
    ) -> TicketVerificationResult:
        """Verify Jira issue exists and is not closed/done."""
        if not self.base_url:
            return TicketVerificationResult(
                valid=False, ticket_ref=ticket_ref, provider=self.name, status="unconfigured"
            )
        url = f"{self.base_url}/rest/api/3/issue/{ticket_ref.strip()}"

        async def _get() -> dict[str, Any]:
            async with httpx.AsyncClient(timeout=6.0, verify=self.verify_ssl) as client:
                resp = await client.get(url, headers=self._headers())
                if resp.status_code == 404:
                    return {"_not_found": True}
                resp.raise_for_status()
                return resp.json()

        data = await async_retry(_get, max_attempts=3, base_delay=0.2, operation_name="jira_get")
        if data.get("_not_found"):
            return TicketVerificationResult(
                valid=False, ticket_ref=ticket_ref, provider=self.name, status="not_found"
            )
        fields = data.get("fields", {})
        status_obj = fields.get("status", {})
        status_name = str(status_obj.get("name", "unknown"))
        cat_key = str(status_obj.get("statusCategory", {}).get("key", "")).lower()
        return TicketVerificationResult(
            valid=cat_key != "done" and status_name.lower() not in {"closed", "rejected"},
            ticket_ref=str(data.get("key", ticket_ref)),
            provider=self.name,
            status=status_name,
            summary=str(fields.get("summary", "")),
            external_url=f"{self.base_url}/browse/{data.get('key', ticket_ref)}",
        )

    async def create_ticket(
        self,
        *,
        title: str,
        requester: str,
        asset_id: str,
        zone: str,
        reason: str,
    ) -> TicketRecord:
        """Create a Jira Change/Access task linked to the requested OT/IT asset."""
        if not self.base_url:
            raise ValueError("AIRLOCK_TICKET_JIRA_URL is required.")
        payload = {
            "fields": {
                "project": {"key": "OT"},
                "summary": title,
                "issuetype": {"name": "Task"},
                "description": f"Requester={requester}, Asset={asset_id}, Zone={zone}: {reason}",
            }
        }

        async def _post() -> dict[str, Any]:
            async with httpx.AsyncClient(timeout=6.0, verify=self.verify_ssl) as client:
                resp = await client.post(
                    f"{self.base_url}/rest/api/3/issue", json=payload, headers=self._headers()
                )
                resp.raise_for_status()
                return resp.json()

        data = await async_retry(
            _post, max_attempts=3, base_delay=0.2, operation_name="jira_create"
        )
        key = str(data.get("key", "OT-0"))
        return TicketRecord(
            ticket_ref=key,
            provider=self.name,
            title=title,
            requester=requester,
            asset_id=asset_id,
            zone=zone,
            status="open",
            external_url=f"{self.base_url}/browse/{key}",
        )

    async def append_decision(
        self,
        ticket_ref: str,
        *,
        decision: str,
        approver: str,
        comment: str = "",
    ) -> bool:
        """Add an approval comment onto a Jira issue."""
        if not self.base_url:
            return False
        url = f"{self.base_url}/rest/api/3/issue/{ticket_ref.strip()}/comment"
        try:
            async with httpx.AsyncClient(timeout=6.0, verify=self.verify_ssl) as client:
                resp = await client.post(
                    url,
                    json={"body": f"Airlock JIT {decision} by {approver}: {comment}".strip()},
                    headers=self._headers(),
                )
                resp.raise_for_status()
            return True
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-ticket] Jira comment failed: {exc}")
            return False


class ServiceNowTicketProvider:
    """ServiceNow Change Request / Incident Table API provider with maintenance window check."""

    name = "servicenow"

    def __init__(self, *, base_url: str, token: str, verify_ssl: bool = True) -> None:
        self.base_url = base_url.strip().rstrip("/")
        self.token = token.strip()
        self.verify_ssl = verify_ssl

    def _headers(self) -> dict[str, str]:
        return {
            "Authorization": f"Bearer {self.token}",
            "Accept": "application/json",
            "Content-Type": "application/json",
        }

    @staticmethod
    def _window_active(record: dict[str, Any]) -> bool:
        start_raw = str(record.get("start_date", "")).strip()
        end_raw = str(record.get("end_date", "")).strip()
        if not start_raw or not end_raw:
            return True
        try:
            now = datetime.now(UTC)
            start = datetime.fromisoformat(start_raw.replace("Z", "+00:00"))
            end = datetime.fromisoformat(end_raw.replace("Z", "+00:00"))
            if start.tzinfo is None:
                start = start.replace(tzinfo=UTC)
            if end.tzinfo is None:
                end = end.replace(tzinfo=UTC)
            return start <= now <= end
        except ValueError:
            return True

    async def verify_ticket(
        self,
        ticket_ref: str,
        *,
        asset_id: str = "",
        zone: str = "",
        reason: str = "",
    ) -> TicketVerificationResult:
        """Query ServiceNow `change_request` or `incident` and validate state + window."""
        if not self.base_url:
            return TicketVerificationResult(
                valid=False, ticket_ref=ticket_ref, provider=self.name, status="unconfigured"
            )
        ref = ticket_ref.strip()
        table = "incident" if ref.upper().startswith("INC") else "change_request"
        url = f"{self.base_url}/api/now/table/{table}"
        params = {"sysparm_query": f"number={ref}", "sysparm_limit": "1"}

        async def _get() -> dict[str, Any]:
            async with httpx.AsyncClient(timeout=6.0, verify=self.verify_ssl) as client:
                resp = await client.get(url, params=params, headers=self._headers())
                resp.raise_for_status()
                return resp.json()

        data = await async_retry(_get, max_attempts=3, base_delay=0.2, operation_name="snow_get")
        results = data.get("result", [])
        if not results:
            return TicketVerificationResult(
                valid=False, ticket_ref=ref, provider=self.name, status="not_found"
            )
        rec = results[0]
        state_str = str(rec.get("state", "1")).lower()
        window_ok = self._window_active(rec)
        closed_states = {"3", "4", "7", "closed", "cancelled", "resolved"}
        valid = state_str not in closed_states and window_ok
        return TicketVerificationResult(
            valid=valid,
            ticket_ref=str(rec.get("number", ref)),
            provider=self.name,
            status=state_str if window_ok else "outside_maintenance_window",
            summary=str(rec.get("short_description", "")),
            maintenance_window_active=window_ok,
            external_url=f"{self.base_url}/nav_to.do?uri={table}.do?sys_id={rec.get('sys_id', '')}",
        )

    async def create_ticket(
        self,
        *,
        title: str,
        requester: str,
        asset_id: str,
        zone: str,
        reason: str,
    ) -> TicketRecord:
        """Open a ServiceNow Change Request for OT/IT privileged maintenance."""
        if not self.base_url:
            raise ValueError("AIRLOCK_TICKET_SERVICENOW_URL is required.")
        url = f"{self.base_url}/api/now/table/change_request"
        payload = {
            "short_description": title,
            "description": f"Requester={requester} Asset={asset_id} Zone={zone} Reason={reason}",
            "category": "OT Infrastructure",
        }

        async def _post() -> dict[str, Any]:
            async with httpx.AsyncClient(timeout=6.0, verify=self.verify_ssl) as client:
                resp = await client.post(url, json=payload, headers=self._headers())
                resp.raise_for_status()
                return resp.json()

        data = await async_retry(
            _post, max_attempts=3, base_delay=0.2, operation_name="snow_create"
        )
        rec = data.get("result", {})
        return TicketRecord(
            ticket_ref=str(rec.get("number", f"CHG-{str(uuid.uuid4())[:6].upper()}")),
            provider=self.name,
            title=title,
            requester=requester,
            asset_id=asset_id,
            zone=zone,
            status=str(rec.get("state", "open")),
        )

    async def append_decision(
        self,
        ticket_ref: str,
        *,
        decision: str,
        approver: str,
        comment: str = "",
    ) -> bool:
        """Append JIT approval/denial note into ServiceNow `work_notes`."""
        if not self.base_url:
            return False
        ref = ticket_ref.strip()
        table = "incident" if ref.upper().startswith("INC") else "change_request"
        try:
            async with httpx.AsyncClient(timeout=6.0, verify=self.verify_ssl) as client:
                resp = await client.get(
                    f"{self.base_url}/api/now/table/{table}",
                    params={"sysparm_query": f"number={ref}", "sysparm_limit": "1"},
                    headers=self._headers(),
                )
                resp.raise_for_status()
                rows = resp.json().get("result", [])
                if not rows:
                    return False
                sys_id = rows[0].get("sys_id")
                patch_resp = await client.patch(
                    f"{self.base_url}/api/now/table/{table}/{sys_id}",
                    json={"work_notes": f"Airlock JIT {decision} by {approver}: {comment}".strip()},
                    headers=self._headers(),
                )
                patch_resp.raise_for_status()
            return True
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-ticket] ServiceNow work_notes update failed: {exc}")
            return False


async def verify_with_ot_break_glass(
    provider: TicketProvider,
    *,
    ticket_ref: str,
    asset_id: str,
    zone: str,
    reason: str,
    enforce: bool,
    extra_ot_zones: tuple[str, ...] = (),
) -> TicketVerificationResult:
    """Validate ticket with OT break-glass fail-open protection during unreachable ITSM outage."""
    emergency = any(kw in reason.lower() for kw in _BREAK_GLASS_KEYWORDS)
    try:
        result = await provider.verify_ticket(
            ticket_ref,
            asset_id=asset_id,
            zone=zone,
            reason=reason,
        )
    except Exception as exc:  # noqa: BLE001
        _logger.warning(f"[onepam-ticket] Provider {provider.name} error: {exc}")
        if is_ot_zone(zone, extra_ot_zones) and emergency:
            return TicketVerificationResult(
                valid=True,
                ticket_ref=ticket_ref,
                provider=provider.name,
                status="break_glass_bypass",
                summary=f"OT break-glass fail-open allowed ({exc})",
                break_glass_bypass=True,
            )
        if enforce:
            raise
        return TicketVerificationResult(
            valid=True,
            ticket_ref=ticket_ref,
            provider=provider.name,
            status="unverified_non_enforcing",
            summary=str(exc),
        )

    if enforce and not result.valid:
        raise ValueError(
            f"Ticket '{ticket_ref}' failed {provider.name} verification ({result.status})"
        )
    return result


def build_ticket_provider(settings: AirlockSettings) -> TicketProvider:
    """Instantiate the configured ITSM ticket provider from settings."""
    choice = settings.ticket_provider.strip().lower()
    if choice == "github":
        return GitHubIssuesTicketProvider(
            repo=settings.ticket_github_repo,
            token=settings.ticket_github_token,
            verify_ssl=settings.verify_ssl,
        )
    if choice == "notion":
        return NotionTicketProvider(
            token=settings.ticket_notion_token,
            database_id=settings.ticket_notion_database_id,
            verify_ssl=settings.verify_ssl,
        )
    if choice == "jira":
        return JiraTicketProvider(
            base_url=settings.ticket_jira_url,
            token=settings.ticket_jira_token,
            verify_ssl=settings.verify_ssl,
        )
    if choice == "servicenow":
        return ServiceNowTicketProvider(
            base_url=settings.ticket_servicenow_url,
            token=settings.ticket_servicenow_token,
            verify_ssl=settings.verify_ssl,
        )
    return AirlockBuiltinTicketProvider()
