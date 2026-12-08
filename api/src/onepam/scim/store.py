"""PostgreSQL-backed SCIM 2.0 bearer token and IdP group-mapping store."""

from __future__ import annotations

import hashlib
import hmac
import json
import secrets
import uuid
from datetime import UTC, datetime
from typing import Any

import asyncpg
from pydantic import BaseModel, Field

from onepam.auth.store import AuthStore
from onepam.core.errors import ControlPlaneStorageError
from onepam.core.logging import get_logger

_logger = get_logger(__name__)

_ROLE_RANK: dict[str, int] = {
    "ReadOnly": 1,
    "Operator": 2,
    "SecurityAuditor": 3,
    "Approver": 4,
    "SystemAdmin": 5,
}

SCIM_SCHEMA_STATEMENTS: tuple[str, ...] = (
    """
    CREATE TABLE IF NOT EXISTS pam_scim_tokens (
        id TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        token_hash TEXT NOT NULL,
        enabled BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        last_used_at TIMESTAMPTZ
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS pam_scim_groups (
        id TEXT PRIMARY KEY,
        display_name TEXT UNIQUE NOT NULL,
        external_id TEXT NOT NULL DEFAULT '',
        mapped_role TEXT NOT NULL DEFAULT 'Operator',
        mapped_zones JSONB NOT NULL DEFAULT '["*"]'::jsonb,
        members JSONB NOT NULL DEFAULT '[]'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    """,
)


def _hash_scim_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


class SCIMTokenOut(BaseModel):
    """Sanitized SCIM 2.0 provisioning token record."""

    id: str
    label: str
    enabled: bool = True
    created_at: str = ""
    last_used_at: str | None = None


class SCIMTokenCreatedOut(BaseModel):
    """Response returned once when creating a SCIM 2.0 provisioning token."""

    token: SCIMTokenOut
    bearer_token: str
    scim_base_url: str


class SCIMGroupIn(BaseModel):
    """Input payload creating or updating an automated SCIM group-to-role mapping."""

    id: str = ""
    display_name: str = Field(min_length=1, max_length=128)
    external_id: str = ""
    mapped_role: str = "Operator"
    mapped_zones: list[str] = Field(default_factory=lambda: ["ot-scada"])
    members: list[str] = Field(default_factory=list)


class SCIMGroupOut(BaseModel):
    """Persisted SCIM 2.0 group with RBAC role & zone mapping."""

    id: str
    display_name: str
    external_id: str = ""
    mapped_role: str = "Operator"
    mapped_zones: list[str] = Field(default_factory=lambda: ["ot-scada"])
    members: list[str] = Field(default_factory=list)
    created_at: str = ""


class SCIMStore:
    """Manages SCIM 2.0 bearer tokens and group-to-RBAC synchronization."""

    def __init__(self, *, strict_persistent: bool = False) -> None:
        self.strict_persistent = strict_persistent
        self._pool: asyncpg.Pool | None = None
        self._tokens: dict[str, tuple[SCIMTokenOut, str]] = {}
        self._groups: dict[str, SCIMGroupOut] = {}

    def attach_pool(self, pool: asyncpg.Pool | None) -> None:
        """Attach shared ``asyncpg.Pool``."""
        self._pool = pool

    async def ensure_schema_and_load(self) -> None:
        """Create SCIM tables if missing and load persisted tokens & groups."""
        if self._pool is None:
            return
        try:
            async with self._pool.acquire() as conn:
                for stmt in SCIM_SCHEMA_STATEMENTS:
                    await conn.execute(stmt)
                t_rows = await conn.fetch(
                    """
                    SELECT id, label, token_hash, enabled, created_at, last_used_at
                    FROM pam_scim_tokens
                    ORDER BY created_at DESC, id ASC
                    """
                )
                g_rows = await conn.fetch(
                    """
                    SELECT id, display_name, external_id, mapped_role, mapped_zones,
                           members, created_at
                    FROM pam_scim_groups
                    ORDER BY display_name ASC
                    """
                )
            loaded_tokens: dict[str, tuple[SCIMTokenOut, str]] = {}
            for row in t_rows:
                tok = SCIMTokenOut(
                    id=str(row["id"]),
                    label=str(row["label"]),
                    enabled=bool(row["enabled"]),
                    created_at=(
                        row["created_at"].astimezone(UTC).isoformat()
                        if isinstance(row["created_at"], datetime)
                        else str(row["created_at"] or "")
                    ),
                    last_used_at=(
                        row["last_used_at"].astimezone(UTC).isoformat()
                        if isinstance(row["last_used_at"], datetime)
                        else None
                    ),
                )
                loaded_tokens[tok.id] = (tok, str(row["token_hash"]))

            loaded_groups: dict[str, SCIMGroupOut] = {}
            for row in g_rows:
                z_raw = row["mapped_zones"]
                m_raw = row["members"]
                grp = SCIMGroupOut(
                    id=str(row["id"]),
                    display_name=str(row["display_name"]),
                    external_id=str(row["external_id"] or ""),
                    mapped_role=str(row["mapped_role"]),
                    mapped_zones=list(
                        json.loads(z_raw) if isinstance(z_raw, str) else (z_raw or [])
                    ),
                    members=list(
                        json.loads(m_raw) if isinstance(m_raw, str) else (m_raw or [])
                    ),
                    created_at=(
                        row["created_at"].astimezone(UTC).isoformat()
                        if isinstance(row["created_at"], datetime)
                        else str(row["created_at"] or "")
                    ),
                )
                loaded_groups[grp.id] = grp

            self._tokens = loaded_tokens
            self._groups = loaded_groups
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-scim] SCIMStore PG load fallback: {exc}")
            if self.strict_persistent:
                raise ControlPlaneStorageError(
                    subsystem="scim_store",
                    operation="ensure_schema_and_load",
                    cause=str(exc),
                ) from exc

    async def create_token(
        self,
        label: str,
        *,
        public_url: str = "http://localhost:4600",
    ) -> SCIMTokenCreatedOut:
        """Issue a new SCIM 2.0 provisioning bearer token (shown once)."""
        tok_id = f"scim-{uuid.uuid4().hex[:10]}"
        raw_secret = f"airlock_scim_{secrets.token_urlsafe(32)}"
        tok_hash = _hash_scim_token(raw_secret)
        tok = SCIMTokenOut(
            id=tok_id,
            label=label.strip() or "IdP Provisioning Token",
            enabled=True,
            created_at=datetime.now(UTC).isoformat(),
        )
        self._tokens[tok_id] = (tok, tok_hash)
        if self._pool is not None:
            try:
                async with self._pool.acquire() as conn:
                    await conn.execute(
                        """
                        INSERT INTO pam_scim_tokens (id, label, token_hash, enabled)
                        VALUES ($1, $2, $3, $4)
                        """,
                        tok.id,
                        tok.label,
                        tok_hash,
                        tok.enabled,
                    )
            except Exception as exc:  # noqa: BLE001
                _logger.warning(f"[onepam-scim] Token persist failed: {exc}")
                if self.strict_persistent:
                    raise ControlPlaneStorageError(
                        subsystem="scim_store",
                        operation="create_token",
                        cause=str(exc),
                    ) from exc

        return SCIMTokenCreatedOut(
            token=tok,
            bearer_token=raw_secret,
            scim_base_url=f"{public_url.rstrip('/')}/scim/v2",
        )

    def list_tokens(self) -> list[SCIMTokenOut]:
        """List configured SCIM tokens without exposing raw secrets."""
        return sorted(
            (pair[0] for pair in self._tokens.values()),
            key=lambda item: item.created_at,
            reverse=True,
        )

    async def verify_token(self, raw_token: str) -> SCIMTokenOut | None:
        """Verify an incoming SCIM Bearer token with constant-time hash comparison."""
        cleaned = raw_token.strip()
        if not cleaned:
            return None
        candidate_hash = _hash_scim_token(cleaned)
        for tok_id, (tok, expected_hash) in list(self._tokens.items()):
            if not tok.enabled or not expected_hash:
                continue
            if hmac.compare_digest(expected_hash, candidate_hash):
                updated = tok.model_copy(update={"last_used_at": datetime.now(UTC).isoformat()})
                self._tokens[tok_id] = (updated, expected_hash)
                if self._pool is not None:
                    try:
                        async with self._pool.acquire() as conn:
                            await conn.execute(
                                "UPDATE pam_scim_tokens SET last_used_at = now() WHERE id = $1",
                                tok_id,
                            )
                    except Exception as exc:  # noqa: BLE001
                        _logger.warning(f"[onepam-scim] Token last_used_at update skipped: {exc}")
                return updated
        return None

    async def delete_token(self, token_id: str) -> bool:
        """Revoke and delete a SCIM provisioning token."""
        existed = self._tokens.pop(token_id, None) is not None
        if self._pool is not None:
            try:
                async with self._pool.acquire() as conn:
                    res = await conn.execute(
                        "DELETE FROM pam_scim_tokens WHERE id = $1", token_id
                    )
                    if isinstance(res, str) and res.endswith("1"):
                        existed = True
            except Exception as exc:  # noqa: BLE001
                _logger.warning(f"[onepam-scim] Delete token error: {exc}")
                if self.strict_persistent:
                    raise ControlPlaneStorageError(
                        subsystem="scim_store",
                        operation="delete_token",
                        cause=str(exc),
                    ) from exc
        return existed

    async def upsert_group(self, payload: SCIMGroupIn) -> SCIMGroupOut:
        """Create or update a SCIM group-to-role mapping."""
        group_id = payload.id.strip() or f"grp-{uuid.uuid4().hex[:10]}"
        existing = self._groups.get(group_id)
        group = SCIMGroupOut(
            id=group_id,
            display_name=payload.display_name.strip(),
            external_id=payload.external_id.strip(),
            mapped_role=payload.mapped_role if payload.mapped_role in _ROLE_RANK else "Operator",
            mapped_zones=[z.strip() for z in payload.mapped_zones if z.strip()] or ["*"],
            members=sorted({m.strip() for m in payload.members if m.strip()}),
            created_at=existing.created_at if existing else datetime.now(UTC).isoformat(),
        )
        self._groups[group.id] = group
        if self._pool is not None:
            try:
                async with self._pool.acquire() as conn:
                    await conn.execute(
                        """
                        INSERT INTO pam_scim_groups (
                            id, display_name, external_id, mapped_role, mapped_zones, members
                        ) VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb)
                        ON CONFLICT (id) DO UPDATE SET
                            display_name = EXCLUDED.display_name,
                            external_id = EXCLUDED.external_id,
                            mapped_role = EXCLUDED.mapped_role,
                            mapped_zones = EXCLUDED.mapped_zones,
                            members = EXCLUDED.members
                        """,
                        group.id,
                        group.display_name,
                        group.external_id,
                        group.mapped_role,
                        json.dumps(group.mapped_zones),
                        json.dumps(group.members),
                    )
            except Exception as exc:  # noqa: BLE001
                _logger.warning(f"[onepam-scim] Group persist error: {exc}")
                if self.strict_persistent:
                    raise ControlPlaneStorageError(
                        subsystem="scim_store",
                        operation="upsert_group",
                        cause=str(exc),
                    ) from exc
        return group

    def list_groups(self) -> list[SCIMGroupOut]:
        """List all persisted SCIM groups."""
        return sorted(self._groups.values(), key=lambda g: g.display_name.lower())

    def get_group(self, group_id: str) -> SCIMGroupOut | None:
        """Fetch a SCIM group by ID."""
        return self._groups.get(group_id)

    async def delete_group(self, group_id: str) -> bool:
        """Delete a SCIM group mapping."""
        existed = self._groups.pop(group_id, None) is not None
        if self._pool is not None:
            try:
                async with self._pool.acquire() as conn:
                    res = await conn.execute("DELETE FROM pam_scim_groups WHERE id = $1", group_id)
                    if isinstance(res, str) and res.endswith("1"):
                        existed = True
            except Exception as exc:  # noqa: BLE001
                _logger.warning(f"[onepam-scim] Delete group error: {exc}")
                if self.strict_persistent:
                    raise ControlPlaneStorageError(
                        subsystem="scim_store",
                        operation="delete_group",
                        cause=str(exc),
                    ) from exc
        return existed

    async def sync_members_to_auth(
        self,
        auth_store: AuthStore,
        usernames: list[str] | None = None,
    ) -> list[str]:
        """Recompute effective role and zones for members from all matching SCIM groups."""
        targets = set(usernames or [])
        if not targets:
            for grp in self._groups.values():
                targets.update(grp.members)

        updated_users: list[str] = []
        for username in sorted(targets):
            matching = [g for g in self._groups.values() if username in g.members]
            if not matching:
                continue
            existing = await auth_store.get_user(username)
            if existing is None:
                continue
            best_role = max(
                (g.mapped_role for g in matching),
                key=lambda r: _ROLE_RANK.get(r, 0),
            )
            zone_union: list[str] = []
            seen_z: set[str] = set()
            for g in matching:
                for z in g.mapped_zones:
                    if z not in seen_z:
                        seen_z.add(z)
                        zone_union.append(z)
            if "*" in seen_z:
                zone_union = ["*"]
            await auth_store.update_user(
                username,
                role=best_role,
                zones=zone_union or ["ot-scada"],
            )
            updated_users.append(username)
        return updated_users

    def remove_user_from_all_groups(self, username: str) -> list[dict[str, Any]]:
        """Detach ``username`` from in-memory SCIM group membership lists."""
        changed: list[dict[str, Any]] = []
        for gid, grp in list(self._groups.items()):
            if username in grp.members:
                next_members = [m for m in grp.members if m != username]
                self._groups[gid] = grp.model_copy(update={"members": next_members})
                changed.append({"group_id": gid, "display_name": grp.display_name})
        return changed
