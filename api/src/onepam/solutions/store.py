"""PostgreSQL + memory-backed lead capture store for vertical business sites."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    import asyncpg

from onepam.core.errors import ControlPlaneStorageError
from onepam.core.logging import get_logger
from onepam.solutions.catalog import SOLUTION_DEFINITIONS
from onepam.solutions.models import LeadStatus, SolutionLeadCreateIn, SolutionLeadOut

_logger = get_logger(__name__)

_VALID_LEAD_STATUSES: frozenset[str] = frozenset(
    {"new", "contacted", "pilot_scheduled", "qualified", "archived"}
)

SOLUTION_LEAD_SCHEMA_STATEMENTS: tuple[str, ...] = (
    """
    CREATE TABLE IF NOT EXISTS pam_solution_leads (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL,
        brand_name TEXT NOT NULL,
        organization TEXT NOT NULL,
        contact_name TEXT NOT NULL,
        email TEXT NOT NULL,
        role_title TEXT NOT NULL DEFAULT '',
        site_count INT NOT NULL DEFAULT 1,
        notes TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'new',
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    """,
    "ALTER TABLE pam_solution_leads ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'new';",
)


class SolutionLeadStore:
    """Stores pilot and evaluation requests submitted via vertical business sites."""

    def __init__(self, *, strict_persistent: bool = False) -> None:
        self.strict_persistent = strict_persistent
        self._pool: asyncpg.Pool | None = None
        self._leads: list[SolutionLeadOut] = []

    def attach_pool(self, pool: asyncpg.Pool | None) -> None:
        """Attach shared PostgreSQL pool for lead persistence."""
        self._pool = pool

    async def ensure_schema_and_load(self) -> None:
        """Create ``pam_solution_leads`` table and hydrate recent leads."""
        if self._pool is None:
            return
        try:
            async with self._pool.acquire() as conn:
                for stmt in SOLUTION_LEAD_SCHEMA_STATEMENTS:
                    await conn.execute(stmt)
                rows = await conn.fetch(
                    """
                    SELECT id, slug, brand_name, organization, contact_name, email,
                           role_title, site_count, notes, status, created_at
                    FROM pam_solution_leads
                    ORDER BY created_at DESC
                    LIMIT 200
                    """
                )
            self._leads = [
                SolutionLeadOut(
                    id=str(row["id"]),
                    slug=str(row["slug"]),
                    brand_name=str(row["brand_name"]),
                    organization=str(row["organization"]),
                    contact_name=str(row["contact_name"]),
                    email=str(row["email"]),
                    role_title=str(row["role_title"] or ""),
                    site_count=int(row["site_count"] or 1),
                    notes=str(row["notes"] or ""),
                    status=(
                        str(row["status"])
                        if str(row["status"] or "") in _VALID_LEAD_STATUSES
                        else "new"
                    ),  # type: ignore[arg-type]
                    created_at=(
                        row["created_at"].astimezone(UTC).isoformat()
                        if isinstance(row["created_at"], datetime)
                        else str(row["created_at"] or "")
                    ),
                )
                for row in rows
            ]
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-solutions] PG load fallback: {exc}")
            if self.strict_persistent:
                raise ControlPlaneStorageError(
                    subsystem="solutions",
                    operation="ensure_schema_and_load",
                    cause=str(exc),
                ) from exc

    async def create_lead(self, slug: str, payload: SolutionLeadCreateIn) -> SolutionLeadOut:
        """Record a pilot/demo request from a business site."""
        meta = SOLUTION_DEFINITIONS.get(slug)
        if meta is None:
            raise KeyError(f"Unknown solution variation '{slug}'")
        lead = SolutionLeadOut(
            id=f"lead-{uuid.uuid4().hex[:10]}",
            slug=slug,
            brand_name=meta["brand_name"],
            organization=payload.organization.strip(),
            contact_name=payload.contact_name.strip(),
            email=payload.email.strip(),
            role_title=payload.role_title.strip(),
            site_count=int(payload.site_count),
            notes=payload.notes.strip(),
            status="new",
            created_at=datetime.now(UTC).isoformat(),
        )
        self._leads.insert(0, lead)
        self._leads = self._leads[:200]
        if self._pool is not None:
            try:
                async with self._pool.acquire() as conn:
                    await conn.execute(
                        """
                        INSERT INTO pam_solution_leads (
                            id, slug, brand_name, organization, contact_name, email,
                            role_title, site_count, notes, status
                        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
                        """,
                        lead.id,
                        lead.slug,
                        lead.brand_name,
                        lead.organization,
                        lead.contact_name,
                        lead.email,
                        lead.role_title,
                        lead.site_count,
                        lead.notes,
                        lead.status,
                    )
            except Exception as exc:  # noqa: BLE001
                _logger.warning(f"[onepam-solutions] PG persist fallback: {exc}")
                if self.strict_persistent:
                    raise ControlPlaneStorageError(
                        subsystem="solutions",
                        operation="create_lead",
                        cause=str(exc),
                    ) from exc
        return lead

    async def update_lead_status(
        self,
        lead_id: str,
        status: LeadStatus,
    ) -> SolutionLeadOut | None:
        """Update workflow status on an existing pilot inquiry."""
        updated_lead: SolutionLeadOut | None = None
        for idx, existing in enumerate(self._leads):
            if existing.id == lead_id:
                updated_lead = existing.model_copy(update={"status": status})
                self._leads[idx] = updated_lead
                break

        if self._pool is not None:
            try:
                async with self._pool.acquire() as conn:
                    row = await conn.fetchrow(
                        """
                        UPDATE pam_solution_leads
                        SET status = $2
                        WHERE id = $1
                        RETURNING id, slug, brand_name, organization, contact_name, email,
                                  role_title, site_count, notes, status, created_at
                        """,
                        lead_id,
                        status,
                    )
                    if row is not None and updated_lead is None:
                        updated_lead = SolutionLeadOut(
                            id=str(row["id"]),
                            slug=str(row["slug"]),
                            brand_name=str(row["brand_name"]),
                            organization=str(row["organization"]),
                            contact_name=str(row["contact_name"]),
                            email=str(row["email"]),
                            role_title=str(row["role_title"] or ""),
                            site_count=int(row["site_count"] or 1),
                            notes=str(row["notes"] or ""),
                            status=status,
                            created_at=(
                                row["created_at"].astimezone(UTC).isoformat()
                                if isinstance(row["created_at"], datetime)
                                else str(row["created_at"] or "")
                            ),
                        )
                        self._leads.insert(0, updated_lead)
            except Exception as exc:  # noqa: BLE001
                _logger.warning(f"[onepam-solutions] PG status update fallback: {exc}")
                if self.strict_persistent:
                    raise ControlPlaneStorageError(
                        subsystem="solutions",
                        operation="update_lead_status",
                        cause=str(exc),
                    ) from exc
        return updated_lead

    def list_leads(self) -> list[SolutionLeadOut]:
        """List recent captured pilot inquiries."""
        return list(self._leads)
