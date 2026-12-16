"""Identity, IdP provider, built-in TOTP, and Passkey store backed by PostgreSQL 18."""

from __future__ import annotations

import json
import time
import uuid
from datetime import UTC, datetime
from typing import Any

import asyncpg
from pydantic import BaseModel, Field

from onepam.auth.connectors import AuthProviderConfig
from onepam.auth.passkey import PasskeyCredentialOut
from onepam.core.config import DEFAULT_DEMO_USER_PASSWORD
from onepam.core.crypto import EnvelopeCrypto, hash_password, verify_password
from onepam.core.errors import ControlPlaneStorageError
from onepam.core.logging import get_logger

_logger = get_logger(__name__)

AUTH_SCHEMA_STATEMENTS: tuple[str, ...] = (
    """
    CREATE TABLE IF NOT EXISTS pam_users (
        id UUID PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        display_name TEXT NOT NULL,
        role TEXT NOT NULL,
        zones JSONB NOT NULL DEFAULT '["*"]'::jsonb,
        password_hash TEXT NOT NULL,
        totp_encrypted_secret TEXT NOT NULL DEFAULT '',
        totp_enabled BOOLEAN NOT NULL DEFAULT FALSE,
        recovery_hashes JSONB NOT NULL DEFAULT '[]'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS pam_auth_providers (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        kind TEXT NOT NULL,
        enabled BOOLEAN NOT NULL DEFAULT TRUE,
        verify_ssl BOOLEAN NOT NULL DEFAULT TRUE,
        endpoint TEXT NOT NULL,
        failover_endpoint TEXT NOT NULL DEFAULT '',
        client_id TEXT NOT NULL DEFAULT '',
        group_role_map JSONB NOT NULL DEFAULT '{}'::jsonb,
        mfa_challenge_enabled BOOLEAN NOT NULL DEFAULT FALSE,
        idp_x509_cert_pem TEXT NOT NULL DEFAULT '',
        token_endpoint TEXT NOT NULL DEFAULT '',
        jwks_uri TEXT NOT NULL DEFAULT '',
        issuer TEXT NOT NULL DEFAULT '',
        radius_shared_secret TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    """,
    """
    ALTER TABLE pam_auth_providers
        ADD COLUMN IF NOT EXISTS idp_x509_cert_pem TEXT NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS token_endpoint TEXT NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS jwks_uri TEXT NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS issuer TEXT NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS radius_shared_secret TEXT NOT NULL DEFAULT '';
    """,
    """
    ALTER TABLE pam_users
        ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT TRUE,
        ADD COLUMN IF NOT EXISTS external_id TEXT NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS revoked_before BIGINT NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS email TEXT NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS persona TEXT NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS approval_groups JSONB NOT NULL DEFAULT '[]'::jsonb;
    """,
    """
    CREATE TABLE IF NOT EXISTS pam_runtime_state (
        key TEXT PRIMARY KEY,
        value_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS pam_password_history (
        id BIGSERIAL PRIMARY KEY,
        username TEXT NOT NULL REFERENCES pam_users(username) ON DELETE CASCADE,
        password_hash TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    """,
    """
    CREATE INDEX IF NOT EXISTS ix_pam_password_history_user_created
        ON pam_password_history (username, created_at DESC);
    """,
    """
    CREATE TABLE IF NOT EXISTS pam_passkeys (
        id UUID PRIMARY KEY,
        username TEXT NOT NULL REFERENCES pam_users(username) ON DELETE CASCADE,
        credential_id TEXT UNIQUE NOT NULL,
        public_key_pem TEXT NOT NULL,
        device_label TEXT NOT NULL,
        sign_count INT NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    """,
)


class StoredUser(BaseModel):
    """Internal user account record."""

    id: str
    username: str
    display_name: str
    role: str
    zones: list[str]
    password_hash: str
    totp_encrypted_secret: str = ""
    totp_enabled: bool = False
    recovery_hashes: list[str] = []
    must_change_password: bool = False
    active: bool = True
    external_id: str = ""
    email: str = ""
    persona: str = ""
    approval_groups: list[str] = Field(default_factory=list)
    revoked_before: int = 0


class DemoUserSeed(BaseModel):
    """A demo persona seeded only when ``AIRLOCK_SEED_DEMO_USERS=true`` (lab installs)."""

    username: str
    display_name: str
    role: str
    zones: list[str]
    email: str = ""
    persona: str = ""
    approval_groups: list[str] = Field(default_factory=list)


# Demo personas used by the lab walkthroughs, graph samples and board catalog.
# Their shared password comes from ``AIRLOCK_DEMO_USER_PASSWORD`` (README "Default accounts").
DEMO_LAB_ZONES: list[str] = [
    "ot-scada",
    "eu-prod",
    "ot-energy-ems",
    "ot-energy-dmz",
    "ot-water-wtp",
    "ot-transit-rail",
    "ot-transit-dmz",
    "ot-grfics-plant",
    "ot-substation",
    "ot-dmz",
    "ot-historian",
    "ot-l1-sis",
]

DEMO_USERS: tuple[DemoUserSeed, ...] = (
    DemoUserSeed(
        username="elena",
        display_name="Elena (Facility Manager / OT Lead)",
        role="Approver",
        zones=list(DEMO_LAB_ZONES),
        email="elena@demo.eigenia.nl",
        persona="facility_manager",
        approval_groups=["facility-manager", "ot-security"],
    ),
    DemoUserSeed(
        username="priya",
        display_name="Priya (OT Controls Lead · Stage 1 Approver)",
        role="Approver",
        zones=list(DEMO_LAB_ZONES),
        email="priya@demo.eigenia.nl",
        persona="ot_lead",
        approval_groups=["ot-lead"],
    ),
    DemoUserSeed(
        username="marcus",
        display_name="Marcus (Controls Engineer)",
        role="Operator",
        zones=list(DEMO_LAB_ZONES),
        email="marcus@demo.eigenia.nl",
        persona="controls_engineer",
    ),
    DemoUserSeed(
        username="dana",
        display_name="Dana (Ticket Desk / Dispatcher)",
        role="Dispatcher",
        zones=list(DEMO_LAB_ZONES),
        email="dana@demo.eigenia.nl",
        persona="dispatcher",
    ),
    DemoUserSeed(
        username="sam",
        display_name="Sam (Technical Support)",
        role="TechSupport",
        zones=list(DEMO_LAB_ZONES),
        email="sam@demo.eigenia.nl",
        persona="tech_support",
    ),
    DemoUserSeed(
        username="claire",
        display_name="Claire (General Manager)",
        role="Executive",
        zones=["*"],
        email="claire@demo.eigenia.nl",
        persona="executive",
    ),
    DemoUserSeed(
        username="casey",
        display_name="Casey (Compliance Auditor)",
        role="SecurityAuditor",
        zones=["*"],
        email="casey@demo.eigenia.nl",
        persona="auditor",
    ),
)

DEMO_USERNAMES: frozenset[str] = frozenset(d.username for d in DEMO_USERS)

_DEMO_SEED_STATE_KEY = "demo_users_seeded"


class UserOut(BaseModel):
    """Sanitized user metadata exposed by Admin CRUD endpoints (zero secrets)."""

    id: str
    username: str
    display_name: str
    role: str
    zones: list[str]
    totp_enabled: bool = False
    must_change_password: bool = False
    active: bool = True
    external_id: str = ""
    email: str = ""
    persona: str = ""
    approval_groups: list[str] = Field(default_factory=list)
    created_at: str | None = None


def _default_providers() -> list[AuthProviderConfig]:
    """Return representative enterprise IdP connector presets for EU critical infrastructure."""
    return [
        AuthProviderConfig(
            id="idp-entra-oidc",
            name="Microsoft Entra ID (EU OIDC + PKCE)",
            kind="oidc",
            verify_ssl=True,
            endpoint="https://login.microsoftonline.com/eigenia-tenant/v2.0",
            client_id="eigenia-airlock-sp",
            group_role_map={"Airlock-Admins": "SystemAdmin", "OT-Leads": "Approver"},
        ),
        AuthProviderConfig(
            id="idp-corp-ldap",
            name="Corp Active Directory (LDAPS)",
            kind="ldap",
            verify_ssl=True,
            endpoint="ldaps://dc01.corp.eigenia.internal:636",
            failover_endpoint="ldaps://dc02.corp.eigenia.internal:636",
            group_role_map={"CN=PAM-Admins": "SystemAdmin", "CN=SRE-Ops": "Operator"},
        ),
        AuthProviderConfig(
            id="idp-ot-radius",
            name="OT-SCADA RADIUS Challenge MFA",
            kind="radius",
            verify_ssl=True,
            endpoint="radius01.ot.eigenia.internal:1812",
            failover_endpoint="radius02.ot.eigenia.internal:1812",
            mfa_challenge_enabled=True,
        ),
        AuthProviderConfig(
            id="idp-eu-saml",
            name="Enterprise Okta / ADFS (SAML 2.0)",
            kind="saml",
            verify_ssl=True,
            endpoint="https://sso.eigenia.internal/idp/saml2",
            client_id="urn:eigenia:airlock:sp",
        ),
        AuthProviderConfig(
            id="idp-legacy-cas",
            name="Campus / Utility CAS 3.0",
            kind="cas",
            verify_ssl=True,
            endpoint="https://cas.utility.eigenia.internal/cas",
        ),
    ]


class AuthStore:
    """Pooled PostgreSQL 18 identity store with seamless test-mode memory backing."""

    def __init__(self, *, crypto: EnvelopeCrypto, strict_persistent: bool = False) -> None:
        """Initialize the identity store.

        Args:
            crypto: Deployment envelope encryption engine.
            strict_persistent: When ``True``, DB query/write errors fail closed by
                raising ``ControlPlaneStorageError`` instead of falling back to memory.
        """
        self.crypto = crypto
        self.strict_persistent = strict_persistent
        self._pool: asyncpg.Pool | None = None
        self._users: dict[str, StoredUser] = {}
        self._providers: dict[str, AuthProviderConfig] = {p.id: p for p in _default_providers()}
        self._passkeys: list[PasskeyCredentialOut] = []
        self._passkey_cose: dict[str, tuple[str, int]] = {}
        self._password_history: dict[str, list[str]] = {}
        # Passwords a demo persona may not sign in with while demo seeding is off. v2.2.0
        # seeded ``elena`` with the published default on every install, production
        # included; an upgraded install keeps that row, but it can no longer sign in.
        self._refused_demo_passwords: tuple[str, ...] = (DEFAULT_DEMO_USER_PASSWORD,)

    def attach_pool(self, pool: asyncpg.Pool | None) -> None:
        """Attach a shared lifespan-managed ``asyncpg.Pool``."""
        self._pool = pool

    async def ensure_schema_and_seed(
        self,
        *,
        bootstrap_username: str,
        bootstrap_password: str,
        seed_demo_users: bool = False,
        demo_user_password: str = "",
        force_password_change: bool = False,
    ) -> None:
        """Ensure PostgreSQL tables exist and seed the first account and IdP connectors.

        The bootstrap ``SystemAdmin`` from ``AIRLOCK_BOOTSTRAP_ADMIN_*`` is created only
        when there are no local users yet, so renaming or deleting it later sticks.
        Demo personas (``DEMO_USERS``) are created only when ``seed_demo_users`` is on,
        once per database (a marker row in ``pam_runtime_state`` records it).

        Args:
            bootstrap_username: Username of the first ``SystemAdmin``.
            bootstrap_password: Initial password of the first ``SystemAdmin``.
            seed_demo_users: Seed the lab demo personas (never in production).
            demo_user_password: Shared password of the demo personas.
            force_password_change: Flag the bootstrap admin to change its password at
                first sign-in (set when the documented default password is in use).
        """
        admin_seed = StoredUser(
            id=str(uuid.uuid4()),
            username=bootstrap_username,
            display_name="Airlock System Administrator",
            role="SystemAdmin",
            zones=["*"],
            password_hash=hash_password(bootstrap_password),
            must_change_password=force_password_change,
            approval_groups=["*"],
        )
        demo_seeds: list[StoredUser] = []
        self._refused_demo_passwords = (
            ()
            if seed_demo_users
            else tuple(p for p in {DEFAULT_DEMO_USER_PASSWORD, demo_user_password} if p)
        )
        if seed_demo_users:
            if not demo_user_password:
                raise ValueError("AIRLOCK_DEMO_USER_PASSWORD must be set to seed demo users")
            demo_hash = hash_password(demo_user_password)
            demo_seeds = [
                StoredUser(
                    id=str(uuid.uuid4()),
                    username=d.username,
                    display_name=d.display_name,
                    role=d.role,
                    zones=list(d.zones),
                    password_hash=demo_hash,
                    email=d.email,
                    persona=d.persona,
                    approval_groups=list(d.approval_groups),
                )
                for d in DEMO_USERS
            ]

        if self._pool is None:
            if not self._users:
                self._users[admin_seed.username] = admin_seed
                self._password_history[admin_seed.username] = [admin_seed.password_hash]
            for demo in demo_seeds:
                self._users.setdefault(demo.username, demo)
            return

        async with self._pool.acquire() as conn:
            for stmt in AUTH_SCHEMA_STATEMENTS:
                await conn.execute(stmt)
            to_insert: list[StoredUser] = []
            existing_users = int(await conn.fetchval("SELECT COUNT(*) FROM pam_users") or 0)
            if existing_users == 0:
                to_insert.append(admin_seed)
                # A fresh database: record "setup not complete" before any user exists,
                # so the setup-state check never mistakes the seeded admin for an upgrade.
                await conn.execute(
                    """
                    INSERT INTO pam_runtime_state (key, value_json, updated_at)
                    VALUES ('setup_complete', '{"complete": false}'::jsonb, now())
                    ON CONFLICT (key) DO NOTHING
                    """
                )
            if demo_seeds:
                marker_raw = await conn.fetchval(
                    "SELECT value_json FROM pam_runtime_state WHERE key = $1",
                    _DEMO_SEED_STATE_KEY,
                )
                recorded_usernames: set[str] = set()
                if marker_raw is not None:
                    parsed_marker: dict[str, Any] = {}
                    if isinstance(marker_raw, str):
                        try:
                            loaded = json.loads(marker_raw)
                            if isinstance(loaded, dict):
                                parsed_marker = loaded
                        except ValueError:
                            parsed_marker = {}
                    elif isinstance(marker_raw, dict):
                        parsed_marker = marker_raw
                    raw_names = parsed_marker.get("usernames")
                    if isinstance(raw_names, list):
                        recorded_usernames = {str(u) for u in raw_names}
                missing_demos = [
                    d for d in demo_seeds if d.username not in recorded_usernames
                ]
                to_insert.extend(missing_demos)
            for user in to_insert:
                await conn.execute(
                    """
                    INSERT INTO pam_users (
                        id, username, display_name, role, zones, password_hash,
                        totp_encrypted_secret, totp_enabled, recovery_hashes,
                        must_change_password, email, persona, approval_groups
                    ) VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9::jsonb, $10, $11, $12, $13::jsonb)
                    ON CONFLICT (username) DO NOTHING
                    """,
                    uuid.UUID(user.id),
                    user.username,
                    user.display_name,
                    user.role,
                    json.dumps(user.zones),
                    user.password_hash,
                    user.totp_encrypted_secret,
                    user.totp_enabled,
                    json.dumps(user.recovery_hashes),
                    user.must_change_password,
                    user.email,
                    user.persona,
                    json.dumps(user.approval_groups),
                )
            if demo_seeds:
                for demo in demo_seeds:
                    if demo.zones != ["*"]:
                        await conn.execute(
                            """
                            UPDATE pam_users
                            SET zones = $2::jsonb
                            WHERE username = $1
                              AND NOT (zones ? 'ot-l1-sis')
                            """,
                            demo.username,
                            json.dumps(demo.zones),
                        )
                    if demo.approval_groups:
                        await conn.execute(
                            """
                            UPDATE pam_users
                            SET approval_groups = $2::jsonb
                            WHERE username = $1
                              AND (approval_groups IS NULL OR approval_groups = '[]'::jsonb)
                            """,
                            demo.username,
                            json.dumps(demo.approval_groups),
                        )
                await conn.execute(
                    """
                    INSERT INTO pam_runtime_state (key, value_json, updated_at)
                    VALUES ($1, $2::jsonb, now())
                    ON CONFLICT (key) DO UPDATE SET
                        value_json = EXCLUDED.value_json,
                        updated_at = now()
                    """,
                    _DEMO_SEED_STATE_KEY,
                    json.dumps({"usernames": sorted(d.username for d in demo_seeds)}),
                )
            if not seed_demo_users:
                legacy = await conn.fetch(
                    "SELECT username, password_hash FROM pam_users "
                    "WHERE username = ANY($1::text[])",
                    sorted(DEMO_USERNAMES),
                )
                for row in legacy:
                    if any(
                        verify_password(pw, str(row["password_hash"]))
                        for pw in self._refused_demo_passwords
                    ):
                        _logger.warning(
                            f"[onepam-api] WARNING: demo account '{row['username']}' exists "
                            "with a published demo password; its sign-in is refused while "
                            "AIRLOCK_SEED_DEMO_USERS is off. Delete it or set it a new "
                            "password in Admin > Users."
                        )
            for prov in self._providers.values():
                await conn.execute(
                    """
                    INSERT INTO pam_auth_providers (
                        id, name, kind, enabled, verify_ssl, endpoint,
                        failover_endpoint, client_id, group_role_map, mfa_challenge_enabled,
                        idp_x509_cert_pem, token_endpoint, jwks_uri, issuer, radius_shared_secret
                    ) VALUES (
                        $1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, $12, $13, $14, $15
                    )
                    ON CONFLICT (id) DO NOTHING
                    """,
                    prov.id,
                    prov.name,
                    prov.kind,
                    prov.enabled,
                    prov.verify_ssl,
                    prov.endpoint,
                    prov.failover_endpoint,
                    prov.client_id,
                    json.dumps(prov.group_role_map),
                    prov.mfa_challenge_enabled,
                    prov.idp_x509_cert_pem,
                    prov.token_endpoint,
                    prov.jwks_uri,
                    prov.issuer,
                    prov.radius_shared_secret,
                )

    async def get_user(self, username: str) -> StoredUser | None:
        """Fetch a user account by username."""
        if self._pool is not None:
            try:
                async with self._pool.acquire() as conn:
                    row = await conn.fetchrow(
                        "SELECT * FROM pam_users WHERE username = $1", username
                    )
                if row is not None:
                    row_map = dict(row)
                    zones_raw = row_map["zones"]
                    rec_raw = row_map["recovery_hashes"]
                    return StoredUser(
                        id=str(row_map["id"]),
                        username=row_map["username"],
                        display_name=row_map["display_name"],
                        role=row_map["role"],
                        zones=list(
                            json.loads(zones_raw) if isinstance(zones_raw, str) else zones_raw
                        ),
                        password_hash=row_map["password_hash"],
                        totp_encrypted_secret=row_map["totp_encrypted_secret"],
                        totp_enabled=row_map["totp_enabled"],
                        recovery_hashes=list(
                            json.loads(rec_raw) if isinstance(rec_raw, str) else rec_raw
                        ),
                        must_change_password=bool(row_map.get("must_change_password", False)),
                        active=bool(row_map.get("active", True)),
                        external_id=str(row_map.get("external_id") or ""),
                        email=str(row_map.get("email") or ""),
                        persona=str(row_map.get("persona") or ""),
                        approval_groups=list(
                            json.loads(row_map["approval_groups"])
                            if isinstance(row_map.get("approval_groups"), str)
                            else (row_map.get("approval_groups") or [])
                        ),
                        revoked_before=int(row_map.get("revoked_before") or 0),
                    )
                # The database answered: a missing row means the user does not exist.
                return None
            except Exception as exc:  # noqa: BLE001
                _logger.warning(f"[onepam-api] AuthStore get_user DB fallback: {exc}")
                if self.strict_persistent:
                    raise ControlPlaneStorageError(
                        subsystem="auth_store",
                        operation="get_user",
                        cause=str(exc),
                    ) from exc
        return self._users.get(username)

    def _is_refused_demo_login(self, username: str, password: str) -> bool:
        """Return ``True`` for a demo persona signing in with a published demo password."""
        if username not in DEMO_USERNAMES:
            return False
        return password in self._refused_demo_passwords

    async def verify_local_credentials(self, username: str, password: str) -> StoredUser | None:
        """Verify Argon2id password for a local user account.

        A demo persona (``DEMO_USERS``) is refused while demo seeding is off if it still
        uses a published demo password; an admin can set it a new password to keep it.
        """
        user = await self.get_user(username)
        if user is None or not user.active or not verify_password(password, user.password_hash):
            return None
        if self._is_refused_demo_login(username, password):
            _logger.warning(
                f"[onepam-api] Sign-in refused: demo account '{username}' still uses a "
                "published demo password and AIRLOCK_SEED_DEMO_USERS is off"
            )
            return None
        return user

    async def save_totp_enrollment(
        self,
        *,
        username: str,
        encrypted_secret: str,
        recovery_hashes: list[str],
        enabled: bool,
    ) -> None:
        """Persist encrypted TOTP secret and recovery hashes for an existing account.

        Raises:
            KeyError: If no local account with ``username`` exists.
        """
        if username not in self._users:
            existing = await self.get_user(username)
            if existing is None:
                raise KeyError(f"User '{username}' not found")
            self._users[username] = existing
        self._users[username].totp_encrypted_secret = encrypted_secret
        self._users[username].recovery_hashes = list(recovery_hashes)
        self._users[username].totp_enabled = enabled

        if self._pool is not None:
            async with self._pool.acquire() as conn:
                await conn.execute(
                    """
                    UPDATE pam_users
                    SET totp_encrypted_secret = $2,
                        recovery_hashes = $3::jsonb,
                        totp_enabled = $4
                    WHERE username = $1
                    """,
                    username,
                    encrypted_secret,
                    json.dumps(recovery_hashes),
                    enabled,
                )

    async def activate_totp(self, username: str) -> None:
        """Mark TOTP second factor active once the operator confirms a live 6-digit code."""
        if username in self._users:
            self._users[username].totp_enabled = True
        if self._pool is not None:
            async with self._pool.acquire() as conn:
                await conn.execute(
                    "UPDATE pam_users SET totp_enabled = TRUE WHERE username = $1",
                    username,
                )

    async def list_providers(self) -> list[AuthProviderConfig]:
        """List all configured enterprise identity connectors."""
        if self._pool is not None:
            try:
                async with self._pool.acquire() as conn:
                    rows = await conn.fetch("SELECT * FROM pam_auth_providers ORDER BY kind, name")
                if rows:
                    results: list[AuthProviderConfig] = []
                    for r in rows:
                        row_map = dict(r)
                        gmap = row_map["group_role_map"]
                        results.append(
                            AuthProviderConfig(
                                id=row_map["id"],
                                name=row_map["name"],
                                kind=row_map["kind"],
                                enabled=row_map["enabled"],
                                verify_ssl=row_map["verify_ssl"],
                                endpoint=row_map["endpoint"],
                                failover_endpoint=row_map["failover_endpoint"],
                                client_id=row_map["client_id"],
                                group_role_map=dict(
                                    json.loads(gmap) if isinstance(gmap, str) else gmap
                                ),
                                mfa_challenge_enabled=row_map["mfa_challenge_enabled"],
                                idp_x509_cert_pem=str(row_map.get("idp_x509_cert_pem") or ""),
                                token_endpoint=str(row_map.get("token_endpoint") or ""),
                                jwks_uri=str(row_map.get("jwks_uri") or ""),
                                issuer=str(row_map.get("issuer") or ""),
                                radius_shared_secret=str(row_map.get("radius_shared_secret") or ""),
                            )
                        )
                    return results
            except Exception as exc:  # noqa: BLE001
                _logger.warning(f"[onepam-api] AuthStore list_providers DB fallback: {exc}")
                if self.strict_persistent:
                    raise ControlPlaneStorageError(
                        subsystem="auth_store",
                        operation="list_providers",
                        cause=str(exc),
                    ) from exc
        return list(self._providers.values())

    async def upsert_provider(self, config: AuthProviderConfig) -> AuthProviderConfig:
        """Create or update an enterprise authentication connector."""
        self._providers[config.id] = config
        if self._pool is not None:
            async with self._pool.acquire() as conn:
                await conn.execute(
                    """
                    INSERT INTO pam_auth_providers (
                        id, name, kind, enabled, verify_ssl, endpoint,
                        failover_endpoint, client_id, group_role_map, mfa_challenge_enabled,
                        idp_x509_cert_pem, token_endpoint, jwks_uri, issuer, radius_shared_secret
                    ) VALUES (
                        $1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, $12, $13, $14, $15
                    )
                    ON CONFLICT (id) DO UPDATE SET
                        name = EXCLUDED.name,
                        kind = EXCLUDED.kind,
                        enabled = EXCLUDED.enabled,
                        verify_ssl = EXCLUDED.verify_ssl,
                        endpoint = EXCLUDED.endpoint,
                        failover_endpoint = EXCLUDED.failover_endpoint,
                        client_id = EXCLUDED.client_id,
                        group_role_map = EXCLUDED.group_role_map,
                        mfa_challenge_enabled = EXCLUDED.mfa_challenge_enabled,
                        idp_x509_cert_pem = EXCLUDED.idp_x509_cert_pem,
                        token_endpoint = EXCLUDED.token_endpoint,
                        jwks_uri = EXCLUDED.jwks_uri,
                        issuer = EXCLUDED.issuer,
                        radius_shared_secret = EXCLUDED.radius_shared_secret
                    """,
                    config.id,
                    config.name,
                    config.kind,
                    config.enabled,
                    config.verify_ssl,
                    config.endpoint,
                    config.failover_endpoint,
                    config.client_id,
                    json.dumps(config.group_role_map),
                    config.mfa_challenge_enabled,
                    config.idp_x509_cert_pem,
                    config.token_endpoint,
                    config.jwks_uri,
                    config.issuer,
                    config.radius_shared_secret,
                )
        return config

    async def add_passkey(
        self,
        *,
        username: str,
        credential_id: str,
        public_key_pem: str,
        device_label: str,
        cose_key_b64: str = "",
    ) -> PasskeyCredentialOut:
        """Persist a verified WebAuthn Passkey credential and optional COSE key for a user."""
        pk_id = uuid.uuid4()
        now_iso = datetime.now(UTC).isoformat()
        cred = PasskeyCredentialOut(
            id=str(pk_id),
            username=username,
            credential_id=credential_id,
            device_label=device_label,
            sign_count=0,
            created_at=now_iso,
        )
        self._passkeys.append(cred)
        stored_pub = cose_key_b64 or public_key_pem
        self._passkey_cose[credential_id] = (stored_pub, 0)
        if self._pool is not None:
            async with self._pool.acquire() as conn:
                await conn.execute(
                    """
                    INSERT INTO pam_passkeys (
                        id, username, credential_id, public_key_pem, device_label, sign_count
                    ) VALUES ($1, $2, $3, $4, $5, 0)
                    ON CONFLICT (credential_id) DO NOTHING
                    """,
                    pk_id,
                    username,
                    credential_id,
                    stored_pub,
                    device_label,
                )
        return cred

    async def get_passkey_key_and_count(
        self, *, username: str, credential_id: str
    ) -> tuple[str, int] | None:
        """Return ``(cose_key_b64, sign_count)`` for an enrolled FIDO2 Passkey."""
        if self._pool is not None:
            try:
                async with self._pool.acquire() as conn:
                    row = await conn.fetchrow(
                        "SELECT public_key_pem, sign_count FROM pam_passkeys "
                        "WHERE username = $1 AND credential_id = $2",
                        username,
                        credential_id,
                    )
                if row is not None:
                    return str(row["public_key_pem"]), int(row["sign_count"])
            except Exception as exc:  # noqa: BLE001
                _logger.warning(f"[onepam-api] AuthStore passkey fetch fallback: {exc}")
                if self.strict_persistent:
                    raise ControlPlaneStorageError(
                        subsystem="auth_store",
                        operation="get_passkey_key_and_count",
                        cause=str(exc),
                    ) from exc
        return self._passkey_cose.get(credential_id)

    async def update_passkey_sign_count(self, credential_id: str, new_count: int) -> None:
        """Persist monotonic WebAuthn authenticator signature counter."""
        if credential_id in self._passkey_cose:
            pub, _ = self._passkey_cose[credential_id]
            self._passkey_cose[credential_id] = (pub, new_count)
        for idx, item in enumerate(self._passkeys):
            if item.credential_id == credential_id:
                self._passkeys[idx] = item.model_copy(update={"sign_count": new_count})
        if self._pool is not None:
            try:
                async with self._pool.acquire() as conn:
                    await conn.execute(
                        "UPDATE pam_passkeys SET sign_count = $2 WHERE credential_id = $1",
                        credential_id,
                        new_count,
                    )
            except Exception as exc:  # noqa: BLE001
                _logger.warning(f"[onepam-api] AuthStore sign_count update skipped: {exc}")

    @staticmethod
    def validate_password_complexity(password: str) -> None:
        """Enforce enterprise password complexity (min 12 chars, upper, lower, digit, symbol)."""
        if (
            len(password) < 12
            or not any(c.isupper() for c in password)
            or not any(c.islower() for c in password)
            or not any(c.isdigit() for c in password)
            or not any(not c.isalnum() for c in password)
        ):
            raise ValueError(
                "Password must be >=12 chars with uppercase, lowercase, digit, and symbol"
            )

    async def rotate_local_password(self, username: str, new_password: str) -> None:
        """Rotate a local account password while blocking reuse of the last 5 passwords."""
        self.validate_password_complexity(new_password)
        user = await self.get_user(username)
        if user is None:
            raise KeyError(f"User '{username}' not found")

        recent_hashes = list(self._password_history.get(username, [user.password_hash]))
        if self._pool is not None:
            try:
                async with self._pool.acquire() as conn:
                    rows = await conn.fetch(
                        "SELECT password_hash FROM pam_password_history "
                        "WHERE username = $1 ORDER BY created_at DESC LIMIT 5",
                        username,
                    )
                    if rows:
                        recent_hashes = [str(r["password_hash"]) for r in rows]
            except Exception as exc:  # noqa: BLE001
                _logger.warning(f"[onepam-api] Password history query fallback: {exc}")
                if self.strict_persistent:
                    raise ControlPlaneStorageError(
                        subsystem="auth_store",
                        operation="rotate_local_password.history_read",
                        cause=str(exc),
                    ) from exc

        for old_hash in recent_hashes[:5]:
            if verify_password(new_password, old_hash):
                raise ValueError("Password cannot reuse any of the last 5 passwords")

        new_hash = hash_password(new_password)
        if username in self._users:
            self._users[username].password_hash = new_hash
            self._users[username].must_change_password = False
        updated_hist = [new_hash, *recent_hashes][:5]
        self._password_history[username] = updated_hist
        if self._pool is not None:
            try:
                async with self._pool.acquire() as conn:
                    await conn.execute(
                        "UPDATE pam_users SET password_hash = $2, must_change_password = FALSE "
                        "WHERE username = $1",
                        username,
                        new_hash,
                    )
                    await conn.execute(
                        "INSERT INTO pam_password_history (username, password_hash) "
                        "VALUES ($1, $2)",
                        username,
                        new_hash,
                    )
            except Exception as exc:  # noqa: BLE001
                _logger.warning(f"[onepam-api] Password history persist skipped: {exc}")
                if self.strict_persistent:
                    raise ControlPlaneStorageError(
                        subsystem="auth_store",
                        operation="rotate_local_password.persist",
                        cause=str(exc),
                    ) from exc

    async def list_passkeys(self, username: str) -> list[PasskeyCredentialOut]:
        """List registered WebAuthn Passkeys for a user."""
        if self._pool is not None:
            try:
                async with self._pool.acquire() as conn:
                    rows = await conn.fetch(
                        "SELECT * FROM pam_passkeys WHERE username = $1 ORDER BY created_at DESC",
                        username,
                    )
                if rows:
                    return [
                        PasskeyCredentialOut(
                            id=str(r["id"]),
                            username=r["username"],
                            credential_id=r["credential_id"],
                            device_label=r["device_label"],
                            sign_count=r["sign_count"],
                            created_at=r["created_at"].isoformat(),
                        )
                        for r in rows
                    ]
            except Exception as exc:  # noqa: BLE001
                _logger.warning(f"[onepam-api] AuthStore list_passkeys DB fallback: {exc}")
                if self.strict_persistent:
                    raise ControlPlaneStorageError(
                        subsystem="auth_store",
                        operation="list_passkeys",
                        cause=str(exc),
                    ) from exc
        return [p for p in self._passkeys if p.username == username]

    def summary(self) -> dict[str, Any]:
        """Return compact identity status counts."""
        return {
            "users_count": len(self._users),
            "providers_count": len(self._providers),
            "passkeys_count": len(self._passkeys),
        }

    @staticmethod
    def _to_user_out(user: StoredUser, *, created_at: str | None = None) -> UserOut:
        return UserOut(
            id=user.id,
            username=user.username,
            display_name=user.display_name,
            role=user.role,
            zones=list(user.zones),
            totp_enabled=bool(user.totp_enabled),
            must_change_password=bool(user.must_change_password),
            active=bool(user.active),
            external_id=str(user.external_id),
            email=str(user.email),
            persona=str(user.persona),
            approval_groups=list(user.approval_groups),
            created_at=created_at,
        )

    async def count_users(self) -> int:
        """Return total local user count from PG18 ``pam_users`` or in-memory store."""
        if self._pool is not None:
            try:
                async with self._pool.acquire() as conn:
                    val = await conn.fetchval("SELECT COUNT(*) FROM pam_users")
                if val is not None:
                    return int(val)
            except Exception as exc:  # noqa: BLE001
                _logger.warning(f"[onepam-api] AuthStore count_users DB fallback: {exc}")
                if self.strict_persistent:
                    raise ControlPlaneStorageError(
                        subsystem="auth_store",
                        operation="count_users",
                        cause=str(exc),
                    ) from exc
        return len(self._users)

    async def list_users(self) -> list[UserOut]:
        """List all local users without ever returning password hashes or TOTP secrets."""
        if self._pool is not None:
            try:
                async with self._pool.acquire() as conn:
                    rows = await conn.fetch(
                        """
                        SELECT id, username, display_name, role, zones, totp_enabled,
                               must_change_password, active, external_id, email, persona,
                               approval_groups, created_at
                        FROM pam_users
                        ORDER BY username ASC
                        """
                    )
                if rows is not None:
                    results: list[UserOut] = []
                    for r in rows:
                        r_map = dict(r)
                        zones_raw = r_map["zones"]
                        zones_list = list(
                            json.loads(zones_raw) if isinstance(zones_raw, str) else zones_raw
                        )
                        groups_raw = r_map.get("approval_groups")
                        groups_list = list(
                            json.loads(groups_raw)
                            if isinstance(groups_raw, str)
                            else (groups_raw or [])
                        )
                        created_raw = r_map["created_at"]
                        created_iso = (
                            created_raw.astimezone(UTC).isoformat()
                            if isinstance(created_raw, datetime)
                            else (str(created_raw) if created_raw is not None else None)
                        )
                        results.append(
                            UserOut(
                                id=str(r_map["id"]),
                                username=str(r_map["username"]),
                                display_name=str(r_map["display_name"]),
                                role=str(r_map["role"]),
                                zones=zones_list,
                                totp_enabled=bool(r_map["totp_enabled"]),
                                must_change_password=bool(r_map.get("must_change_password", False)),
                                active=bool(r_map.get("active", True)),
                                external_id=str(r_map.get("external_id") or ""),
                                email=str(r_map.get("email") or ""),
                                persona=str(r_map.get("persona") or ""),
                                approval_groups=groups_list,
                                created_at=created_iso,
                            )
                        )
                    return results
            except Exception as exc:  # noqa: BLE001
                _logger.warning(f"[onepam-api] AuthStore list_users DB fallback: {exc}")
                if self.strict_persistent:
                    raise ControlPlaneStorageError(
                        subsystem="auth_store",
                        operation="list_users",
                        cause=str(exc),
                    ) from exc
        return [
            self._to_user_out(u)
            for u in sorted(self._users.values(), key=lambda item: item.username)
        ]

    async def create_user(
        self,
        *,
        username: str,
        display_name: str,
        role: str,
        zones: list[str],
        password: str,
        external_id: str = "",
        email: str = "",
        persona: str = "",
        active: bool = True,
    ) -> UserOut:
        """Create a local user account with Argon2id password hashing and history."""
        clean_user = username.strip()
        if not clean_user:
            raise ValueError("Username must not be empty")
        if await self.get_user(clean_user) is not None:
            raise FileExistsError(f"User '{clean_user}' already exists")
        self.validate_password_complexity(password)
        pw_hash = hash_password(password)
        user = StoredUser(
            id=str(uuid.uuid4()),
            username=clean_user,
            display_name=display_name.strip() or clean_user,
            role=role,
            zones=list(zones or ["*"]),
            password_hash=pw_hash,
            active=active,
            external_id=external_id.strip(),
            email=email.strip(),
            persona=persona.strip(),
        )
        self._users[clean_user] = user
        self._password_history[clean_user] = [pw_hash]
        if self._pool is not None:
            async with self._pool.acquire() as conn:
                await conn.execute(
                    """
                    INSERT INTO pam_users (
                        id, username, display_name, role, zones, password_hash,
                        totp_encrypted_secret, totp_enabled, recovery_hashes,
                        active, external_id, email, persona, revoked_before
                    ) VALUES (
                        $1, $2, $3, $4, $5::jsonb, $6, '', FALSE, '[]'::jsonb,
                        $7, $8, $9, $10, 0
                    )
                    """,
                    uuid.UUID(user.id),
                    user.username,
                    user.display_name,
                    user.role,
                    json.dumps(user.zones),
                    user.password_hash,
                    user.active,
                    user.external_id,
                    user.email,
                    user.persona,
                )
                await conn.execute(
                    "INSERT INTO pam_password_history (username, password_hash) VALUES ($1, $2)",
                    user.username,
                    user.password_hash,
                )
        return self._to_user_out(user)

    async def upsert_bootstrap_admin(
        self,
        *,
        username: str,
        password: str,
        display_name: str = "Airlock System Administrator",
    ) -> UserOut:
        """Create or update the initial ``SystemAdmin`` account during first-boot setup."""
        self.validate_password_complexity(password)
        existing = await self.get_user(username)
        if existing is None:
            return await self.create_user(
                username=username,
                display_name=display_name,
                role="SystemAdmin",
                zones=["*"],
                password=password,
            )
        new_hash = hash_password(password)
        updated = existing.model_copy(
            update={
                "role": "SystemAdmin",
                "zones": ["*"],
                "password_hash": new_hash,
                "must_change_password": False,
            }
        )
        self._users[username] = updated
        self._password_history[username] = [new_hash]
        if self._pool is not None:
            async with self._pool.acquire() as conn:
                await conn.execute(
                    """
                    UPDATE pam_users
                    SET password_hash = $2, role = 'SystemAdmin', zones = '["*"]'::jsonb,
                        must_change_password = FALSE
                    WHERE username = $1
                    """,
                    username,
                    new_hash,
                )
                await conn.execute(
                    "INSERT INTO pam_password_history (username, password_hash) VALUES ($1, $2)",
                    username,
                    new_hash,
                )
        return self._to_user_out(updated)

    async def update_user(
        self,
        username: str,
        *,
        display_name: str | None = None,
        role: str | None = None,
        zones: list[str] | None = None,
        password: str | None = None,
        active: bool | None = None,
        external_id: str | None = None,
        email: str | None = None,
        persona: str | None = None,
    ) -> UserOut:
        """Update mutable user profile attributes and optionally rotate password."""
        existing = await self.get_user(username)
        if existing is None:
            raise KeyError(f"User '{username}' not found")
        if password is not None and password != "":
            await self.rotate_local_password(username, password)
            existing = await self.get_user(username) or existing

        new_display = display_name.strip() if display_name is not None else existing.display_name
        new_role = role if role is not None else existing.role
        new_zones = list(zones) if zones is not None else list(existing.zones)
        new_active = existing.active if active is None else bool(active)
        new_ext = external_id.strip() if external_id is not None else existing.external_id
        new_email = email.strip() if email is not None else existing.email
        new_persona = persona.strip() if persona is not None else existing.persona
        new_revoked = existing.revoked_before
        if active is False:
            new_revoked = max(existing.revoked_before, int(time.time()) + 1)

        updated = existing.model_copy(
            update={
                "display_name": new_display,
                "role": new_role,
                "zones": new_zones,
                "active": new_active,
                "external_id": new_ext,
                "email": new_email,
                "persona": new_persona,
                "revoked_before": new_revoked,
            }
        )
        self._users[username] = updated
        if self._pool is not None:
            async with self._pool.acquire() as conn:
                await conn.execute(
                    """
                    UPDATE pam_users
                    SET display_name = $2, role = $3, zones = $4::jsonb,
                        active = $5, external_id = $6, email = $7, persona = $8,
                        revoked_before = $9
                    WHERE username = $1
                    """,
                    username,
                    new_display,
                    new_role,
                    json.dumps(new_zones),
                    new_active,
                    new_ext,
                    new_email,
                    new_persona,
                    new_revoked,
                )
        return self._to_user_out(updated)

    async def get_user_by_id(self, user_id: str) -> StoredUser | None:
        """Fetch a user account by UUID string."""
        for user in self._users.values():
            if user.id == user_id or user.username == user_id:
                return user
        if self._pool is not None:
            try:
                async with self._pool.acquire() as conn:
                    row = await conn.fetchrow(
                        "SELECT username FROM pam_users WHERE id::text = $1 OR username = $1",
                        user_id,
                    )
                if row is not None:
                    return await self.get_user(str(row["username"]))
            except Exception as exc:  # noqa: BLE001
                _logger.warning(f"[onepam-api] AuthStore get_user_by_id DB fallback: {exc}")
                if self.strict_persistent:
                    raise ControlPlaneStorageError(
                        subsystem="auth_store",
                        operation="get_user_by_id",
                        cause=str(exc),
                    ) from exc
        return None

    async def get_user_by_external_id(self, external_id: str) -> StoredUser | None:
        """Fetch a user account by external SCIM IdP identifier."""
        clean_ext = external_id.strip()
        if not clean_ext:
            return None
        for user in self._users.values():
            if user.external_id == clean_ext:
                return user
        if self._pool is not None:
            try:
                async with self._pool.acquire() as conn:
                    row = await conn.fetchrow(
                        "SELECT username FROM pam_users WHERE external_id = $1",
                        clean_ext,
                    )
                if row is not None:
                    return await self.get_user(str(row["username"]))
            except Exception as exc:  # noqa: BLE001
                _logger.warning(
                    f"[onepam-api] AuthStore get_user_by_external_id DB fallback: {exc}"
                )
                if self.strict_persistent:
                    raise ControlPlaneStorageError(
                        subsystem="auth_store",
                        operation="get_user_by_external_id",
                        cause=str(exc),
                    ) from exc
        return None

    async def deactivate_user(
        self,
        username: str,
        *,
        revoked_before: int | None = None,
    ) -> StoredUser | None:
        """Deactivate a user and stamp ``revoked_before`` to invalidate active tokens."""
        existing = await self.get_user(username)
        if existing is None:
            return None
        cutoff = (
            revoked_before
            if revoked_before is not None
            else max(existing.revoked_before, int(time.time()) + 1)
        )
        updated = existing.model_copy(update={"active": False, "revoked_before": cutoff})
        self._users[username] = updated
        if self._pool is not None:
            try:
                async with self._pool.acquire() as conn:
                    await conn.execute(
                        "UPDATE pam_users SET active = FALSE, revoked_before = $2 "
                        "WHERE username = $1",
                        username,
                        cutoff,
                    )
            except Exception as exc:  # noqa: BLE001
                _logger.warning(f"[onepam-api] AuthStore deactivate_user failed: {exc}")
                if self.strict_persistent:
                    raise ControlPlaneStorageError(
                        subsystem="auth_store",
                        operation="deactivate_user",
                        cause=str(exc),
                    ) from exc
        return updated

    async def reactivate_user(self, username: str) -> StoredUser | None:
        """Re-enable a deactivated user account."""
        existing = await self.get_user(username)
        if existing is None:
            return None
        updated = existing.model_copy(update={"active": True})
        self._users[username] = updated
        if self._pool is not None:
            try:
                async with self._pool.acquire() as conn:
                    await conn.execute(
                        "UPDATE pam_users SET active = TRUE WHERE username = $1",
                        username,
                    )
            except Exception as exc:  # noqa: BLE001
                _logger.warning(f"[onepam-api] AuthStore reactivate_user failed: {exc}")
                if self.strict_persistent:
                    raise ControlPlaneStorageError(
                        subsystem="auth_store",
                        operation="reactivate_user",
                        cause=str(exc),
                    ) from exc
        return updated

    async def delete_user(self, username: str) -> bool:
        """Delete a local user account from memory and PG18 ``pam_users``."""
        existed = self._users.pop(username, None) is not None
        self._password_history.pop(username, None)
        self._passkeys = [p for p in self._passkeys if p.username != username]
        if self._pool is not None:
            async with self._pool.acquire() as conn:
                res = await conn.execute("DELETE FROM pam_users WHERE username = $1", username)
                if isinstance(res, str) and res.endswith("1"):
                    existed = True
        return existed

    async def reset_mfa(self, username: str) -> bool:
        """Clear TOTP secret, recovery hashes, and disable MFA for a user."""
        user = await self.get_user(username)
        if user is None:
            return False
        if username in self._users:
            self._users[username].totp_encrypted_secret = ""
            self._users[username].totp_enabled = False
            self._users[username].recovery_hashes = []
        if self._pool is not None:
            async with self._pool.acquire() as conn:
                await conn.execute(
                    """
                    UPDATE pam_users
                    SET totp_encrypted_secret = '',
                        totp_enabled = FALSE,
                        recovery_hashes = '[]'::jsonb
                    WHERE username = $1
                    """,
                    username,
                )
        return True

    async def get_passkey_owner(self, cred_id: str) -> str | None:
        """Resolve the owning username of a FIDO2 passkey by credential_id or UUID."""
        for p in self._passkeys:
            if p.credential_id == cred_id or p.id == cred_id:
                return p.username
        if self._pool is not None:
            try:
                async with self._pool.acquire() as conn:
                    row = await conn.fetchrow(
                        """
                        SELECT username FROM pam_passkeys
                        WHERE credential_id = $1 OR id::text = $1
                        """,
                        cred_id,
                    )
                if row is not None:
                    return str(row["username"])
            except Exception as exc:  # noqa: BLE001
                _logger.warning(f"[onepam-api] AuthStore passkey owner lookup fallback: {exc}")
                if self.strict_persistent:
                    raise ControlPlaneStorageError(
                        subsystem="auth_store",
                        operation="get_passkey_owner",
                        cause=str(exc),
                    ) from exc
        return None

    async def delete_passkey(self, cred_id: str) -> bool:
        """Delete a registered FIDO2 passkey by credential_id or UUID."""
        before = len(self._passkeys)
        removed_cred_ids = {
            p.credential_id for p in self._passkeys if p.credential_id == cred_id or p.id == cred_id
        }
        self._passkeys = [
            p for p in self._passkeys if p.credential_id != cred_id and p.id != cred_id
        ]
        existed = len(self._passkeys) < before
        for cid in removed_cred_ids or {cred_id}:
            self._passkey_cose.pop(cid, None)
        if self._pool is not None:
            async with self._pool.acquire() as conn:
                res = await conn.execute(
                    "DELETE FROM pam_passkeys WHERE credential_id = $1 OR id::text = $1",
                    cred_id,
                )
                if isinstance(res, str) and res.endswith("1"):
                    existed = True
        return existed
