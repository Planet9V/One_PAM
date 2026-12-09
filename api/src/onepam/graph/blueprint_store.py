"""PostgreSQL 18 + in-memory persistence for repeatable access onboarding blueprints."""

from __future__ import annotations

import json
from datetime import UTC, datetime
from typing import TYPE_CHECKING, Literal

from pydantic import BaseModel, Field

from onepam.core.errors import ControlPlaneStorageError
from onepam.core.logging import get_logger

if TYPE_CHECKING:
    import asyncpg

_logger = get_logger(__name__)

ApprovalMode = Literal["auto", "single_approver", "dual_4eyes", "break_glass"]


class AccessOnboardingDraft(BaseModel):
    """Editable access provisioning configuration driving real stores and ACLs."""

    asset_id: str = Field(min_length=1, max_length=120)
    asset_name: str = Field(min_length=1, max_length=160)
    zone: str = Field(min_length=1, max_length=64)
    address: str = Field(default="10.20.4.15:22", max_length=200)
    protocols: list[str] = Field(default_factory=lambda: ["HTTPS OT", "SSH/SFTP"])
    criticality: int = Field(default=85, ge=0, le=100)
    subjects: list[str] = Field(default_factory=lambda: ["Operator"])
    actions: list[str] = Field(default_factory=lambda: ["connect", "download"])
    allow_vendor_guest_share: bool = True
    vault_username: str = Field(default="airlock-ops", min_length=1, max_length=64)
    create_vault_secret: str | None = Field(default=None, max_length=256)
    approval_mode: ApprovalMode = "dual_4eyes"
    approvers: list[str] = Field(default_factory=lambda: ["elena", "admin"])
    require_ticket: bool = True
    require_step_up_mfa: bool = True
    auto_rotate_after_close: bool = True
    ttl_minutes: int = Field(default=45, ge=5, le=1440)
    allow_cidrs: list[str] = Field(default_factory=lambda: ["10.0.0.0/8", "127.0.0.1/32"])
    utc_hour_start: int = Field(default=0, ge=0, le=23)
    utc_hour_end: int = Field(default=23, ge=0, le=23)
    ot_soft_exit: bool = True
    blocked_command_patterns: list[str] = Field(
        default_factory=lambda: ["breaker_trip", "rtac_reset", r"rm\s+-rf", r"DROP\s+TABLE"]
    )
    allow_copy: bool = True
    allow_paste: bool = False
    allow_upload: bool = True
    allow_download: bool = False
    read_only_sis: bool = False
    convert_standing_to_jit: bool = True
    blueprint_name: str | None = Field(default=None, max_length=100)


class OnboardingBlueprintOut(BaseModel):
    """Saved repeatable access-onboarding blueprint derived from a real configuration."""

    id: str
    name: str
    description: str
    sector_pack: str
    draft: AccessOnboardingDraft
    created_at: str


BLUEPRINT_SCHEMA_STATEMENTS: tuple[str, ...] = (
    """
    CREATE TABLE IF NOT EXISTS pam_onboarding_blueprints (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        sector_pack TEXT NOT NULL DEFAULT 'default_ci',
        draft_json JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    """,
)


class OnboardingBlueprintStore:
    """Stores repeatable graph onboarding blueprints in PG18 with memory hydration."""

    def __init__(self, *, strict_persistent: bool = False) -> None:
        self.strict_persistent = strict_persistent
        self._pool: asyncpg.Pool | None = None
        self._blueprints: dict[str, OnboardingBlueprintOut] = {}

    def attach_pool(self, pool: asyncpg.Pool | None) -> None:
        """Attach shared PostgreSQL 18 pool."""
        self._pool = pool

    async def ensure_schema_and_load(self) -> None:
        """Ensure ``pam_onboarding_blueprints`` exists and hydrate blueprints into memory."""
        if self._pool is None:
            return
        try:
            async with self._pool.acquire() as conn:
                for stmt in BLUEPRINT_SCHEMA_STATEMENTS:
                    await conn.execute(stmt)
                rows = await conn.fetch(
                    """
                    SELECT id, name, description, sector_pack, draft_json, created_at
                    FROM pam_onboarding_blueprints
                    ORDER BY created_at ASC, id ASC
                    """
                )
            loaded: dict[str, OnboardingBlueprintOut] = {}
            for row in rows:
                raw_draft = row["draft_json"]
                draft_data = (
                    json.loads(raw_draft) if isinstance(raw_draft, str) else dict(raw_draft or {})
                )
                created = (
                    row["created_at"].astimezone(UTC).isoformat()
                    if isinstance(row["created_at"], datetime)
                    else str(row["created_at"] or "")
                )
                bp = OnboardingBlueprintOut(
                    id=str(row["id"]),
                    name=str(row["name"]),
                    description=str(row["description"] or ""),
                    sector_pack=str(row["sector_pack"] or "default_ci"),
                    draft=AccessOnboardingDraft.model_validate(draft_data),
                    created_at=created,
                )
                loaded[bp.id] = bp
            self._blueprints = loaded
        except Exception as exc:  # noqa: BLE001
            if self.strict_persistent:
                raise ControlPlaneStorageError(
                    "onboarding_blueprints", "ensure_schema_and_load", str(exc)
                ) from exc
            _logger.warning(f"[onepam-api] Blueprint store init skipped: {exc}")

    def list_all(self) -> list[OnboardingBlueprintOut]:
        """Return all hydrated repeatable onboarding blueprints."""
        return list(self._blueprints.values())

    async def upsert(self, bp: OnboardingBlueprintOut) -> OnboardingBlueprintOut:
        """Persist or update a repeatable onboarding blueprint."""
        self._blueprints[bp.id] = bp
        if self._pool is not None:
            try:
                async with self._pool.acquire() as conn:
                    await conn.execute(
                        """
                        INSERT INTO pam_onboarding_blueprints
                            (id, name, description, sector_pack, draft_json)
                        VALUES ($1, $2, $3, $4, $5::jsonb)
                        ON CONFLICT (id) DO UPDATE SET
                            name = EXCLUDED.name,
                            description = EXCLUDED.description,
                            sector_pack = EXCLUDED.sector_pack,
                            draft_json = EXCLUDED.draft_json
                        """,
                        bp.id,
                        bp.name,
                        bp.description,
                        bp.sector_pack,
                        bp.draft.model_dump_json(),
                    )
            except Exception as exc:  # noqa: BLE001
                if self.strict_persistent:
                    raise ControlPlaneStorageError(
                        "onboarding_blueprints", "upsert", str(exc)
                    ) from exc
                _logger.warning(f"[onepam-api] Blueprint persist failed: {exc}")
        return bp

    async def delete(self, blueprint_id: str) -> bool:
        """Delete a repeatable onboarding blueprint from memory and PostgreSQL 18."""
        existed = self._blueprints.pop(blueprint_id, None) is not None
        if self._pool is not None:
            try:
                async with self._pool.acquire() as conn:
                    res = await conn.execute(
                        "DELETE FROM pam_onboarding_blueprints WHERE id = $1",
                        blueprint_id,
                    )
                    if isinstance(res, str) and res.endswith("1"):
                        existed = True
            except Exception as exc:  # noqa: BLE001
                if self.strict_persistent:
                    raise ControlPlaneStorageError(
                        "onboarding_blueprints", "delete", str(exc)
                    ) from exc
                _logger.warning(f"[onepam-api] Blueprint delete failed: {exc}")
        return existed
