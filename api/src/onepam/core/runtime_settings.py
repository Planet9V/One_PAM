"""PG18-backed runtime settings, CA trust store, and hot-reload engine for Airlock."""

from __future__ import annotations

import hashlib
import json
import uuid
from datetime import UTC, datetime
from typing import TYPE_CHECKING, Any

import asyncpg
from cryptography import x509
from pydantic import BaseModel

from onepam.accounts.vault import build_vault_backend
from onepam.ai.providers import (
    EMBED_PROVIDER_PRESETS,
    LLM_PROVIDER_PRESETS,
    parse_extra_headers,
)
from onepam.core.crypto import EnvelopeCrypto
from onepam.core.logging import get_logger
from onepam.core.telemetry import build_telemetry_shipper, configure_opentelemetry
from onepam.workflows.ticketing import build_ticket_provider

_logger = get_logger(__name__)

if TYPE_CHECKING:
    from fastapi import FastAPI

    from onepam.core.config import AirlockSettings
    from onepam.core.state import AirlockState

SETTINGS_SCHEMA_STATEMENTS: tuple[str, ...] = (
    """
    CREATE TABLE IF NOT EXISTS pam_settings (
        key TEXT PRIMARY KEY,
        category TEXT NOT NULL,
        value_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        secret_encrypted TEXT NOT NULL DEFAULT '',
        updated_by TEXT NOT NULL DEFAULT 'system',
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS pam_ca_certs (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        pem_bundle TEXT NOT NULL,
        sha256 TEXT NOT NULL,
        enabled BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS pam_runtime_state (
        key TEXT PRIMARY KEY,
        value_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    """,
)

# Mapping of setting key -> (category, expected value type)
CONFIGURABLE_SETTINGS: dict[str, tuple[str, type[Any]]] = {
    # General
    "organization_name": ("general", str),
    "brand_name": ("general", str),
    "public_url": ("general", str),
    "verify_ssl": ("general", bool),
    "hsts_enabled": ("general", bool),
    "log_level": ("general", str),
    "ot_zones": ("general", list),
    # Auth / Rate Limiter
    "login_max_attempts": ("auth", int),
    "login_window_seconds": ("auth", int),
    # OpenBao / Vault
    "openbao_url": ("vault", str),
    "openbao_token": ("vault", str),
    "openbao_mount": ("vault", str),
    # SIEM / Telemetry / CDT
    "siem_webhook_url": ("siem", str),
    "siem_syslog_host": ("siem", str),
    "siem_syslog_port": ("siem", int),
    "siem_syslog_format": ("siem", str),
    "siem_syslog_tls": ("siem", bool),
    "siem_splunk_hec_url": ("siem", str),
    "siem_splunk_hec_token": ("siem", str),
    "siem_elastic_url": ("siem", str),
    "siem_elastic_api_key": ("siem", str),
    "siem_sentinel_workspace_id": ("siem", str),
    "siem_sentinel_shared_key": ("siem", str),
    "siem_chronicle_endpoint": ("siem", str),
    "siem_chronicle_api_key": ("siem", str),
    "cdt_provenance_url": ("siem", str),
    "cdt_provenance_token": ("siem", str),
    "cdt_signing_key_pem": ("siem", str),
    "cdt_batch_size": ("siem", int),
    # ITSM & ChatOps
    "ticket_provider": ("itsm", str),
    "ticket_enforce_validation": ("itsm", bool),
    "ticket_github_repo": ("itsm", str),
    "ticket_github_token": ("itsm", str),
    "ticket_notion_token": ("itsm", str),
    "ticket_notion_database_id": ("itsm", str),
    "ticket_jira_url": ("itsm", str),
    "ticket_jira_token": ("itsm", str),
    "ticket_servicenow_url": ("itsm", str),
    "ticket_servicenow_token": ("itsm", str),
    "chatops_webhook_url": ("itsm", str),
    "lead_webhook_url": ("itsm", str),
    # Email, Self-Hosted ntfy Mobile Push & Notifications
    "email_provider": ("notifications", str),
    "email_from": ("notifications", str),
    "smtp_host": ("notifications", str),
    "smtp_port": ("notifications", int),
    "smtp_username": ("notifications", str),
    "smtp_password": ("notifications", str),
    "smtp_use_tls": ("notifications", bool),
    "email_api_key": ("notifications", str),
    "ntfy_enabled": ("notifications", bool),
    "ntfy_url": ("notifications", str),
    "ntfy_topic": ("notifications", str),
    "ntfy_token": ("notifications", str),
    "ntfy_priority": ("notifications", str),
    # AI (LLM & Embedder + Concierge)
    "ai_concierge_enabled": ("ai", bool),
    "llm_provider": ("ai", str),
    "llm_base_url": ("ai", str),
    "llm_model": ("ai", str),
    "llm_api_key": ("ai", str),
    "llm_api_version": ("ai", str),
    "llm_extra_headers": ("ai", str),
    "llm_site_url": ("ai", str),
    "llm_app_name": ("ai", str),
    "llm_timeout_seconds": ("ai", float),
    "embed_provider": ("ai", str),
    "embed_base_url": ("ai", str),
    "embed_model": ("ai", str),
    "embed_api_key": ("ai", str),
    "embed_api_version": ("ai", str),
    "embed_extra_headers": ("ai", str),
    "embed_query_instruct": ("ai", str),
    "embed_timeout_seconds": ("ai", float),
    # OpenTelemetry
    "otel_endpoint": ("otel", str),
    "otel_logs_endpoint": ("otel", str),
    # Gateways & Storage
    "https_proxy_allowed_hosts": ("gateways", list),
    "serial_console_timeout_seconds": ("gateways", float),
    "ssh_connect_timeout_seconds": ("gateways", float),
    "rotator_interval_seconds": ("gateways", int),
    "guacd_host": ("gateways", str),
    "guacd_port": ("gateways", int),
    # Workstation Glass Canvas & Background Generator
    "ui_background_preset": ("workstation", str),
    "ui_background_custom_data_url": ("workstation", str),
    "ui_glass_alpha": ("workstation", float),
    "ui_glass_blur_px": ("workstation", int),
    "ui_wireframe_enabled": ("workstation", bool),
    "ui_parallax_enabled": ("workstation", bool),
    "ui_image_gen_provider": ("workstation", str),
    "ui_image_gen_base_url": ("workstation", str),
    "ui_image_gen_model": ("workstation", str),
    "ui_image_gen_api_key": ("workstation", str),
}

_SECRET_SUFFIXES: tuple[str, ...] = (
    "_token",
    "_api_key",
    "_password",
    "_shared_key",
    "_webhook_url",
)

# Categories whose defaults are explicitly seeded into PG18 ``pam_settings`` on first boot
# so Admin Settings (Email & AI/API keys) are database-backed by default rather than relying
# on container environment variables. Existing DB rows always win (ON CONFLICT DO NOTHING).
_DB_DEFAULT_SEED_CATEGORIES: frozenset[str] = frozenset({"notifications", "ai"})


def is_secret_key(key: str) -> bool:
    """Return ``True`` if a configuration key holds sensitive secret material.

    Args:
        key: Configuration key name.

    Returns:
        bool: ``True`` when the key should be encrypted at rest and masked on reads.
    """
    return key.endswith(_SECRET_SUFFIXES) or "_signing_key" in key


def _coerce_value(key: str, raw: Any, expected_type: type[Any]) -> Any:
    """Validate and coerce an incoming runtime setting value to its expected type."""
    if expected_type is bool:
        if isinstance(raw, bool):
            return raw
        if isinstance(raw, str):
            lowered = raw.strip().lower()
            if lowered in {"true", "1", "yes"}:
                return True
            if lowered in {"false", "0", "no"}:
                return False
        raise ValueError(f"Setting '{key}' expects a boolean value")
    if expected_type is int:
        if isinstance(raw, bool):
            raise ValueError(f"Setting '{key}' expects an integer value")
        return int(raw)
    if expected_type is float:
        if isinstance(raw, bool):
            raise ValueError(f"Setting '{key}' expects a numeric value")
        fval = float(raw)
        if key == "ui_glass_alpha" and not (0.15 <= fval <= 0.75):
            raise ValueError("ui_glass_alpha must be between 0.15 and 0.75")
        return fval
    if key == "ui_glass_blur_px":
        if isinstance(raw, bool):
            raise ValueError("Setting 'ui_glass_blur_px' expects an integer value")
        ival = int(raw)
        if not (0 <= ival <= 32):
            raise ValueError("ui_glass_blur_px must be between 0 and 32")
        return ival
    if expected_type is list:
        if isinstance(raw, list):
            return [str(item).strip() for item in raw if str(item).strip()]
        if isinstance(raw, str):
            return [item.strip() for item in raw.split(",") if item.strip()]
        raise ValueError(f"Setting '{key}' expects a list of strings")
    coerced_str = str(raw)
    if key == "ui_background_custom_data_url":
        stripped = coerced_str.strip()
        if len(stripped) > 2_000_000:
            raise ValueError("ui_background_custom_data_url exceeds 2 MB limit")
        if stripped and not stripped.startswith("data:image/"):
            raise ValueError("ui_background_custom_data_url must start with 'data:image/'")
        return stripped
    if key == "ui_image_gen_provider":
        normalized_img = coerced_str.strip().lower()
        if normalized_img not in {"procedural", "gemini", "openai_compatible"}:
            raise ValueError(
                "Invalid ui_image_gen_provider. Must be procedural, gemini, or openai_compatible"
            )
        return normalized_img
    if key == "llm_provider":
        normalized = coerced_str.strip().lower()
        if normalized not in LLM_PROVIDER_PRESETS:
            allowed = ", ".join(sorted(LLM_PROVIDER_PRESETS))
            raise ValueError(f"Invalid llm_provider '{coerced_str}'. Must be one of: {allowed}")
        return normalized
    if key == "embed_provider":
        normalized = coerced_str.strip().lower()
        if normalized not in EMBED_PROVIDER_PRESETS:
            allowed = ", ".join(sorted(EMBED_PROVIDER_PRESETS))
            raise ValueError(f"Invalid embed_provider '{coerced_str}'. Must be one of: {allowed}")
        return normalized
    if key in {"llm_extra_headers", "embed_extra_headers"}:
        parse_extra_headers(coerced_str)
    return coerced_str


class CACertOut(BaseModel):
    """Trusted X.509 CA certificate entry persisted in ``pam_ca_certs``."""

    id: str
    name: str
    pem_bundle: str
    sha256: str
    enabled: bool = True
    created_at: str


class RuntimeSettingsStore:
    """Manages PG18 ``pam_settings``, ``pam_ca_certs``, and first-boot ``setup_complete`` state."""

    _SETUP_STATE_KEY = "setup_complete"

    def __init__(self, *, crypto: EnvelopeCrypto) -> None:
        """Initialize the runtime settings store.

        Args:
            crypto: Envelope encryption engine for encrypting secret settings in PG18.
        """
        self.crypto = crypto
        self._pool: asyncpg.Pool | None = None
        self._ca_certs: dict[str, CACertOut] = {}
        self._setup_complete: bool | None = None

    def attach_pool(self, pool: asyncpg.Pool | None) -> None:
        """Attach the shared lifespan-managed ``asyncpg.Pool``."""
        self._pool = pool

    def reset_setup_complete_for_test(self) -> None:
        """Reset in-memory ``setup_complete`` flag for isolated unit tests."""
        self._setup_complete = None

    @staticmethod
    def _parse_setup_flag(raw: Any) -> bool:
        """Read a persisted ``setup_complete`` value (v2.2.0 ``"true"`` or v2.2.1 object)."""
        parsed = json.loads(raw) if isinstance(raw, str) else raw
        if isinstance(parsed, str):
            parsed = parsed.strip().lower() == "true"
        if isinstance(parsed, dict):
            return parsed.get("complete") is True
        return parsed is True

    async def is_setup_complete(self) -> bool:
        """Return whether first-run setup has been recorded as complete.

        Setup is complete only when it was recorded: by ``/api/v1/setup/initialize``
        or, once, by the upgrade check in ``ensure_schema_and_load`` for an install that
        already had local users before v2.2.1. The existence of users alone (for
        example the bootstrap admin seeded from the environment) never completes it.

        Returns:
            bool: ``True`` if setup completion is recorded.
        """
        if self._setup_complete is True:
            return True
        if self._pool is not None:
            try:
                async with self._pool.acquire() as conn:
                    row = await conn.fetchrow(
                        "SELECT value_json FROM pam_runtime_state WHERE key = $1",
                        self._SETUP_STATE_KEY,
                    )
                if row is not None and self._parse_setup_flag(row["value_json"]):
                    self._setup_complete = True
                    return True
            except Exception as exc:  # noqa: BLE001
                _logger.warning(
                    f"[onepam-api] RuntimeSettingsStore setup_complete check skipped: {exc}"
                )
        return False

    async def mark_setup_complete(self, *, source: str = "wizard", by: str = "") -> None:
        """Persist ``setup_complete`` with a timestamp in memory and ``pam_runtime_state``.

        Args:
            source: How setup completed (``wizard`` or ``upgrade``).
            by: Username that completed setup, when known.
        """
        self._setup_complete = True
        if self._pool is None:
            return
        value = {
            "complete": True,
            "completed_at": datetime.now(UTC).isoformat(),
            "source": source,
            "by": by,
        }
        try:
            async with self._pool.acquire() as conn:
                await conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS pam_runtime_state (
                        key TEXT PRIMARY KEY,
                        value_json JSONB NOT NULL DEFAULT '{}'::jsonb,
                        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
                    );
                    """
                )
                await conn.execute(
                    """
                    INSERT INTO pam_runtime_state (key, value_json, updated_at)
                    VALUES ($1, $2::jsonb, now())
                    ON CONFLICT (key) DO UPDATE SET
                        value_json = EXCLUDED.value_json,
                        updated_at = now()
                    """,
                    self._SETUP_STATE_KEY,
                    json.dumps(value),
                )
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-api] Persist setup_complete skipped: {exc}")

    async def _record_initial_setup_state(self, conn: asyncpg.Connection) -> None:
        """Decide once, on the first boot of v2.2.1+, whether setup is already done.

        An install that already has rows in ``pam_users`` (an upgrade from v2.2.0 or
        earlier) is recorded complete. A fresh database is recorded as not complete, so
        later boots never re-evaluate it from the user count.
        """
        has_users = False
        table = await conn.fetchval("SELECT to_regclass('pam_users')")
        if table is not None:
            has_users = bool(await conn.fetchval("SELECT EXISTS (SELECT 1 FROM pam_users)"))
        if has_users:
            value: dict[str, Any] = {
                "complete": True,
                "completed_at": datetime.now(UTC).isoformat(),
                "source": "upgrade",
                "by": "",
            }
        else:
            value = {"complete": False}
        await conn.execute(
            """
            INSERT INTO pam_runtime_state (key, value_json, updated_at)
            VALUES ($1, $2::jsonb, now())
            ON CONFLICT (key) DO NOTHING
            """,
            self._SETUP_STATE_KEY,
            json.dumps(value),
        )
        # Another process (the SSH gateway seeds the same database) may have written
        # the row first; trust what is stored, not what this process tried to write.
        stored = await conn.fetchval(
            "SELECT value_json FROM pam_runtime_state WHERE key = $1",
            self._SETUP_STATE_KEY,
        )
        self._setup_complete = True if self._parse_setup_flag(stored) else None

    async def ensure_schema_and_load(self, settings: AirlockSettings) -> list[str]:
        """Create ``pam_settings`` / ``pam_ca_certs`` idempotently and hydrate overrides.

        Args:
            settings: Active ``AirlockSettings`` instance to hydrate with persisted values.

        Returns:
            list[str]: Setting keys loaded and applied from PostgreSQL.
        """
        if self._pool is None:
            return []

        loaded_keys: list[str] = []
        async with self._pool.acquire() as conn:
            for stmt in SETTINGS_SCHEMA_STATEMENTS:
                await conn.execute(stmt)
            rows = await conn.fetch(
                "SELECT key, category, value_json, secret_encrypted FROM pam_settings"
            )
            cert_rows = await conn.fetch(
                """
                SELECT id, name, pem_bundle, sha256, enabled, created_at
                FROM pam_ca_certs
                ORDER BY created_at DESC, id ASC
                """
            )
            setup_row = await conn.fetchrow(
                "SELECT value_json FROM pam_runtime_state WHERE key = $1",
                self._SETUP_STATE_KEY,
            )

        if setup_row is None:
            async with self._pool.acquire() as conn:
                await self._record_initial_setup_state(conn)
        elif self._parse_setup_flag(setup_row["value_json"]):
            self._setup_complete = True

        existing_keys = {str(r["key"]) for r in (rows or ())}
        missing_defaults = [
            (key, category)
            for key, (category, _) in CONFIGURABLE_SETTINGS.items()
            if category in _DB_DEFAULT_SEED_CATEGORIES and key not in existing_keys
        ]
        if missing_defaults:
            async with self._pool.acquire() as conn:
                for key, category in missing_defaults:
                    raw_default = getattr(settings, key, "")
                    secret_enc = ""
                    val_json: dict[str, Any] = {}
                    if is_secret_key(key):
                        secret_enc = (
                            self.crypto.encrypt_secret(
                                str(raw_default), aad=f"onepam:setting:{key}"
                            )
                            if str(raw_default)
                            else ""
                        )
                    else:
                        val_json = {"value": raw_default}
                    await conn.execute(
                        """
                        INSERT INTO pam_settings (
                            key, category, value_json, secret_encrypted, updated_by, updated_at
                        ) VALUES ($1, $2, $3::jsonb, $4, $5, now())
                        ON CONFLICT (key) DO NOTHING
                        """,
                        key,
                        category,
                        json.dumps(val_json),
                        secret_enc,
                        "default",
                    )

        for row in rows or ():
            key = str(row["key"])
            meta = CONFIGURABLE_SETTINGS.get(key)
            if meta is None:
                continue
            _, expected_type = meta
            try:
                if is_secret_key(key):
                    enc = str(row["secret_encrypted"] or "")
                    val = (
                        self.crypto.decrypt_secret(enc, aad=f"onepam:setting:{key}") if enc else ""
                    )
                else:
                    raw_val = row["value_json"]
                    parsed = json.loads(raw_val) if isinstance(raw_val, str) else raw_val
                    if isinstance(parsed, dict) and "value" in parsed:
                        val = parsed.get("value")
                    else:
                        val = parsed
                coerced = _coerce_value(key, val, expected_type)
                setattr(settings, key, coerced)
                loaded_keys.append(key)
            except Exception as exc:  # noqa: BLE001
                _logger.warning(f"[onepam-api] Failed loading setting '{key}' from PG18: {exc}")

        for crow in cert_rows or ():
            created_raw = crow["created_at"]
            created_iso = (
                created_raw.astimezone(UTC).isoformat()
                if isinstance(created_raw, datetime)
                else str(created_raw)
            )
            cert = CACertOut(
                id=str(crow["id"]),
                name=str(crow["name"]),
                pem_bundle=str(crow["pem_bundle"]),
                sha256=str(crow["sha256"]),
                enabled=bool(crow["enabled"]),
                created_at=created_iso,
            )
            self._ca_certs[cert.id] = cert

        return loaded_keys

    def get_settings_view(
        self, settings: AirlockSettings
    ) -> tuple[dict[str, dict[str, Any]], list[str]]:
        """Build categorized settings dictionary with non-empty secrets masked as ``"***"``.

        Args:
            settings: Active ``AirlockSettings`` object.

        Returns:
            tuple[dict[str, dict[str, Any]], list[str]]: Categorized values and masked secret keys.
        """
        categories: dict[str, dict[str, Any]] = {}
        masked_secrets: list[str] = []
        for key, (category, _) in CONFIGURABLE_SETTINGS.items():
            val = getattr(settings, key, "")
            if is_secret_key(key):
                if str(val):
                    categories.setdefault(category, {})[key] = "***"
                    masked_secrets.append(key)
                else:
                    categories.setdefault(category, {})[key] = ""
            else:
                categories.setdefault(category, {})[key] = val
        return categories, sorted(masked_secrets)

    async def update_settings(
        self,
        updates: dict[str, Any],
        *,
        settings: AirlockSettings,
        updated_by: str,
    ) -> list[str]:
        """Validate, persist to PG18 ``pam_settings``, and apply runtime setting updates.

        Args:
            updates: Map of setting keys to new values.
            settings: Active ``AirlockSettings`` object to mutate.
            updated_by: Principal username performing the change.

        Returns:
            list[str]: Keys that were updated.

        Raises:
            ValueError: If an unknown/forbidden key or invalid value type is supplied.
        """
        if not updates:
            return []

        staged: list[tuple[str, str, Any]] = []
        for key, raw_val in updates.items():
            meta = CONFIGURABLE_SETTINGS.get(key)
            if meta is None:
                raise ValueError(f"Unknown or immutable setting '{key}'")
            category, expected_type = meta
            if is_secret_key(key) and raw_val == "***":
                continue
            coerced = _coerce_value(key, raw_val, expected_type)
            staged.append((key, category, coerced))

        # Validate composite invariants before mutating live settings
        candidate_openbao_url = dict((k, v) for k, _, v in staged).get(
            "openbao_url", settings.openbao_url
        )
        candidate_openbao_token = dict((k, v) for k, _, v in staged).get(
            "openbao_token", settings.openbao_token
        )
        if str(candidate_openbao_url).strip() and not str(candidate_openbao_token).strip():
            raise ValueError("openbao_token is required when openbao_url is configured")

        updated_keys: list[str] = []
        for key, category, value in staged:
            setattr(settings, key, value)
            updated_keys.append(key)
            if self._pool is not None:
                secret_enc = ""
                val_json: dict[str, Any] = {}
                if is_secret_key(key):
                    secret_enc = (
                        self.crypto.encrypt_secret(str(value), aad=f"onepam:setting:{key}")
                        if str(value)
                        else ""
                    )
                else:
                    val_json = {"value": value}
                async with self._pool.acquire() as conn:
                    await conn.execute(
                        """
                        INSERT INTO pam_settings (
                            key, category, value_json, secret_encrypted, updated_by, updated_at
                        ) VALUES ($1, $2, $3::jsonb, $4, $5, now())
                        ON CONFLICT (key) DO UPDATE SET
                            category = EXCLUDED.category,
                            value_json = EXCLUDED.value_json,
                            secret_encrypted = EXCLUDED.secret_encrypted,
                            updated_by = EXCLUDED.updated_by,
                            updated_at = now()
                        """,
                        key,
                        category,
                        json.dumps(val_json),
                        secret_enc,
                        updated_by,
                    )
        return updated_keys

    async def apply_hot_reload(
        self,
        state: AirlockState,
        keys: list[str],
        *,
        app: FastAPI | None = None,
        start_shipper: bool = True,
    ) -> list[str]:
        """Hot-reload live ``AirlockState`` subsystems affected by updated setting keys.

        Args:
            state: Shared ``AirlockState`` container.
            keys: Setting keys that changed.
            app: Optional FastAPI application for OpenTelemetry reconfiguration.
            start_shipper: Whether to start the rebuilt ``TelemetryShipper`` worker loop.

        Returns:
            list[str]: Subsystem identifiers hot-reloaded.
        """
        if not keys:
            return []
        key_set = set(keys)
        reloaded: list[str] = []
        cfg = state.settings

        if any(k.startswith(("siem_", "cdt_")) for k in key_set) or "verify_ssl" in key_set:
            old_shipper = state.telemetry_shipper
            if old_shipper is not None and start_shipper:
                await old_shipper.stop()
            new_shipper = build_telemetry_shipper(cfg)
            if start_shipper:
                new_shipper.start()
            state.telemetry_shipper = new_shipper
            state.audit_service.attach_siem(new_shipper)
            reloaded.append("siem")

        if any(k.startswith("ticket_") for k in key_set) or "verify_ssl" in key_set:
            state.ticket_provider = build_ticket_provider(cfg)
            reloaded.append("itsm")

        if "chatops_webhook_url" in key_set or "lead_webhook_url" in key_set:
            reloaded.append("chatops")

        if (
            any(k.startswith(("email_", "smtp_", "ntfy_")) for k in key_set)
            or "verify_ssl" in key_set
        ) and getattr(state, "notification_service", None) is not None:
            ca_pems = [c.pem_bundle for c in self._ca_certs.values() if c.enabled]
            state.notification_service.configure_from_settings(cfg, extra_ca_pems=ca_pems)
            reloaded.append("notifications")

        if any(k.startswith("openbao_") for k in key_set) or "verify_ssl" in key_set:
            state.vault_store.backend = build_vault_backend(cfg, state.crypto)
            reloaded.append("openbao")

        if any(k.startswith("embed_") for k in key_set) or "verify_ssl" in key_set:
            embedder = getattr(state.search_store, "embedder", None)
            if embedder is not None:
                embedder.provider = cfg.embed_provider
                embedder.base_url = cfg.embed_base_url.rstrip("/")
                embedder.model = cfg.embed_model
                embedder.api_key = cfg.embed_api_key
                embedder.api_version = cfg.embed_api_version
                embedder.extra_headers = cfg.embed_extra_headers
                embedder.query_instruct = cfg.embed_query_instruct
                embedder.timeout_seconds = cfg.embed_timeout_seconds
                embedder.verify_ssl = cfg.verify_ssl
                embedder.extra_ca_pems = [
                    c.pem_bundle for c in self._ca_certs.values() if c.enabled
                ]
                close_fn = getattr(embedder, "close", None)
                if callable(close_fn):
                    await close_fn()
            reloaded.append("embedder")

        if any(k.startswith("llm_") for k in key_set) or "verify_ssl" in key_set:
            state.sequence_monitor.consecutive_llm_failures = 0
            state.sequence_monitor.circuit_open = False
            reloaded.append("llm")

        if "login_max_attempts" in key_set or "login_window_seconds" in key_set:
            state.login_limiter.max_attempts = max(1, cfg.login_max_attempts)
            state.login_limiter.window_seconds = max(1, cfg.login_window_seconds)
            reloaded.append("login_limiter")

        if "organization_name" in key_set:
            state.board_store.organization = cfg.organization_name
            reloaded.append("organization")

        if "otel_endpoint" in key_set or "otel_logs_endpoint" in key_set:
            if app is not None:
                configure_opentelemetry(app, cfg)
            reloaded.append("otel")

        if any(k.startswith("ui_") for k in key_set):
            reloaded.append("workstation")

        return reloaded

    def list_ca_certs(self) -> list[CACertOut]:
        """List all trusted CA certificates."""
        return sorted(self._ca_certs.values(), key=lambda c: c.created_at, reverse=True)

    async def add_ca_cert(
        self,
        *,
        name: str,
        pem_bundle: str,
        enabled: bool = True,
        cert_id: str = "",
    ) -> CACertOut:
        """Validate an X.509 PEM certificate bundle, compute SHA-256, and persist to PG18.

        Args:
            name: Human-readable CA bundle label.
            pem_bundle: PEM-encoded X.509 certificate(s).
            enabled: Whether this CA bundle is active.

        Returns:
            CACertOut: Persisted CA certificate record.

        Raises:
            ValueError: If the PEM bundle does not contain valid X.509 certificate(s).
        """
        cleaned_pem = pem_bundle.strip()
        if "-----BEGIN CERTIFICATE-----" not in cleaned_pem:
            raise ValueError("Invalid PEM bundle: missing '-----BEGIN CERTIFICATE-----' header")
        try:
            parsed = x509.load_pem_x509_certificates(cleaned_pem.encode("utf-8"))
        except Exception as exc:  # noqa: BLE001
            raise ValueError(f"Invalid X.509 PEM certificate: {exc}") from exc
        if not parsed:
            raise ValueError("No X.509 certificates found in PEM bundle")

        sha256 = hashlib.sha256(cleaned_pem.encode("utf-8")).hexdigest()
        resolved_id = cert_id.strip() or f"ca-{uuid.uuid4().hex[:10]}"
        cert = CACertOut(
            id=resolved_id,
            name=name.strip(),
            pem_bundle=cleaned_pem,
            sha256=sha256,
            enabled=enabled,
            created_at=datetime.now(UTC).isoformat(),
        )
        self._ca_certs[cert.id] = cert
        if self._pool is not None:
            async with self._pool.acquire() as conn:
                await conn.execute(
                    """
                    INSERT INTO pam_ca_certs (id, name, pem_bundle, sha256, enabled)
                    VALUES ($1, $2, $3, $4, $5)
                    ON CONFLICT (id) DO UPDATE SET
                        name = EXCLUDED.name,
                        pem_bundle = EXCLUDED.pem_bundle,
                        sha256 = EXCLUDED.sha256,
                        enabled = EXCLUDED.enabled
                    """,
                    cert.id,
                    cert.name,
                    cert.pem_bundle,
                    cert.sha256,
                    cert.enabled,
                )
        return cert

    async def delete_ca_cert(self, cert_id: str) -> bool:
        """Delete a CA certificate from memory and PG18 ``pam_ca_certs``."""
        existed = self._ca_certs.pop(cert_id, None) is not None
        if self._pool is not None:
            async with self._pool.acquire() as conn:
                res = await conn.execute("DELETE FROM pam_ca_certs WHERE id = $1", cert_id)
                if isinstance(res, str) and res.endswith("1"):
                    existed = True
        return existed
