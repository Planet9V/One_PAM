"""PG18-backed runtime configuration and demo profile store for virtual OT labs."""

from __future__ import annotations

import json
from datetime import UTC, datetime
from typing import Any, Literal

import asyncpg
from pydantic import BaseModel, Field

from onepam.core.errors import ControlPlaneStorageError
from onepam.labs.catalog import (
    LAB_DEFINITIONS,
    LabConfigProfile,
    default_lab_parameters,
)

LAB_STATE_KEY = "lab_control_configs_v1"

LAB_STORE_SCHEMA_STATEMENTS: tuple[str, ...] = (
    """
    CREATE TABLE IF NOT EXISTS pam_runtime_state (
        key TEXT PRIMARY KEY,
        value_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    """,
)


class LabPamOverrides(BaseModel):
    """Per-lab Airlock PAM guardrail overrides applied when the lab is active."""

    approval_mode: Literal["single_approver", "dual_4eyes"] = "dual_4eyes"
    ttl_minutes: int = Field(default=45, ge=5, le=480)
    require_ticket: bool = True
    ot_soft_exit: bool = True
    read_only_sis: bool = False
    malcolm_forwarding_enabled: bool = True


class LabRuntimeConfig(BaseModel):
    """Current activation state, tuned parameters, and PAM overrides for one lab."""

    lab_id: str
    active: bool = False
    active_preset_id: str = ""
    endpoint_url: str
    parameters: dict[str, Any] = Field(default_factory=dict)
    pam_overrides: LabPamOverrides = Field(default_factory=LabPamOverrides)
    last_sync_status: Literal["unconfigured", "live_synced", "sandbox_virtual", "deactivated"] = (
        "unconfigured"
    )
    updated_by: str = "system"
    updated_at: str = ""


class LabEnvironmentStore:
    """Persists virtual lab runtime configs and custom demo profiles in PG18."""

    def __init__(self, *, strict_persistent: bool = False) -> None:
        """Initialize the in-memory store and default configs for all catalog labs."""
        self._pool: asyncpg.Pool | None = None
        self._strict_persistent = strict_persistent
        self._labs: dict[str, LabRuntimeConfig] = {}
        self._profiles: dict[str, LabConfigProfile] = {}
        self._seed_defaults()

    def attach_pool(self, pool: asyncpg.Pool | None) -> None:
        """Attach the shared lifespan-managed PostgreSQL connection pool."""
        self._pool = pool

    def _seed_defaults(self) -> None:
        now = datetime.now(UTC).isoformat()
        for defn in LAB_DEFINITIONS:
            if defn.id not in self._labs:
                first_preset = defn.presets[0].id if defn.presets else ""
                self._labs[defn.id] = LabRuntimeConfig(
                    lab_id=defn.id,
                    active=False,
                    active_preset_id=first_preset,
                    endpoint_url=defn.default_endpoint_url,
                    parameters=default_lab_parameters(defn),
                    pam_overrides=LabPamOverrides(**defn.default_pam_overrides),
                    last_sync_status="unconfigured",
                    updated_by="system",
                    updated_at=now,
                )

    def _require_pool(self, operation: str) -> asyncpg.Pool | None:
        if self._pool is None and self._strict_persistent:
            raise ControlPlaneStorageError("lab_control", operation)
        return self._pool

    async def ensure_schema_and_load(self) -> None:
        """Ensure PG18 storage exists and restore saved lab configurations."""
        pool = self._require_pool("ensure_schema_and_load")
        if pool is None:
            self._seed_defaults()
            return
        async with pool.acquire() as conn:
            for stmt in LAB_STORE_SCHEMA_STATEMENTS:
                await conn.execute(stmt)
            row = await conn.fetchrow(
                "SELECT value_json FROM pam_runtime_state WHERE key = $1",
                LAB_STATE_KEY,
            )
            if row is not None:
                raw = row["value_json"]
                parsed = json.loads(raw) if isinstance(raw, str) else raw
                if isinstance(parsed, dict):
                    for lab_id, item in (parsed.get("labs") or {}).items():
                        if isinstance(item, dict):
                            cfg = LabRuntimeConfig.model_validate(item)
                            self._labs[lab_id] = cfg
                    for prof_id, item in (parsed.get("profiles") or {}).items():
                        if isinstance(item, dict):
                            prof = LabConfigProfile.model_validate({**item, "builtin": False})
                            self._profiles[prof_id] = prof
        self._seed_defaults()

    async def _persist(self, operation: str) -> None:
        pool = self._require_pool(operation)
        if pool is None:
            return
        payload = {
            "labs": {k: v.model_dump() for k, v in self._labs.items()},
            "profiles": {k: v.model_dump() for k, v in self._profiles.items()},
        }
        async with pool.acquire() as conn:
            await conn.execute(
                """
                INSERT INTO pam_runtime_state (key, value_json, updated_at)
                VALUES ($1, $2::jsonb, now())
                ON CONFLICT (key) DO UPDATE SET
                    value_json = EXCLUDED.value_json,
                    updated_at = now()
                """,
                LAB_STATE_KEY,
                json.dumps(payload),
            )

    def get_lab_config(self, lab_id: str) -> LabRuntimeConfig:
        """Return runtime configuration for *lab_id* or raise ``KeyError``."""
        if lab_id not in self._labs:
            raise KeyError(f"Unknown virtual lab '{lab_id}'")
        return self._labs[lab_id]

    async def upsert_lab_config(self, cfg: LabRuntimeConfig) -> LabRuntimeConfig:
        """Save updated lab configuration in memory and PG18."""
        stamped = cfg.model_copy(update={"updated_at": datetime.now(UTC).isoformat()})
        self._labs[stamped.lab_id] = stamped
        await self._persist("upsert_lab_config")
        return stamped

    def list_saved_profiles(self) -> list[LabConfigProfile]:
        """List user-saved multi-lab configuration profiles sorted by name."""
        return sorted(self._profiles.values(), key=lambda p: p.name.lower())

    def get_saved_profile(self, profile_id: str) -> LabConfigProfile | None:
        """Look up one user-saved profile by ID."""
        return self._profiles.get(profile_id)

    async def save_profile(self, profile: LabConfigProfile) -> LabConfigProfile:
        """Persist a custom multi-lab configuration profile."""
        clean = profile.model_copy(
            update={"builtin": False, "updated_at": datetime.now(UTC).isoformat()}
        )
        self._profiles[clean.id] = clean
        await self._persist("save_profile")
        return clean

    async def delete_profile(self, profile_id: str) -> bool:
        """Delete a user-saved multi-lab configuration profile."""
        existed = self._profiles.pop(profile_id, None) is not None
        if existed:
            await self._persist("delete_profile")
        return existed
