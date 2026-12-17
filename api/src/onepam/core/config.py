"""Application settings and configuration validation for Eigenia Airlock."""

from __future__ import annotations

import base64
import json
import os
from functools import lru_cache
from typing import Any, Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

SUPPORTED_LOCALES: tuple[str, ...] = ("en", "nl", "de", "fr", "it", "es")

# Documented default credentials for a new install (see README "Default accounts").
DEFAULT_BOOTSTRAP_ADMIN_USERNAME = "admin"
DEFAULT_BOOTSTRAP_ADMIN_PASSWORD = "AirlockAdmin!2026"
DEFAULT_BOOTSTRAP_TOKEN = "airlock-bootstrap-token-dev"
DEFAULT_DEMO_USER_PASSWORD = "OTLead!2026"


def generate_master_key() -> str:
    """Generate a URL-safe base64-encoded 256-bit AES-GCM master key.

    Returns:
        str: A 32-byte random key encoded with URL-safe base64.
    """
    return base64.urlsafe_b64encode(os.urandom(32)).decode("ascii")


class AirlockSettings(BaseSettings):
    """Runtime configuration for the single-tenant Eigenia Airlock control plane.

    Attributes:
        brand_name: Display brand name shown in UI and metadata endpoints.
        tagline: Short product positioning statement.
        tenant_mode: Enforced tenancy model (always ``"single"``).
        organization_name: Name of the single organization operating this deployment.
        supported_locales: Allowed UI/notification locales (EN, NL, DE, FR, IT, ES).
        allowed_hosts: Explicit host header allowlist (never defaults to ``*``).
        cors_origins: Allowed browser origins for CORS middleware.
        database_url: Async SQLAlchemy PostgreSQL 18 connection string.
        redis_url: Redis 7 connection string.
        master_key: Base64-encoded 32-byte master KEK for envelope encryption.
        embed_base_url: OpenAI-compatible embeddings API base URL (Ollama or OpenRouter).
        embed_model: Qwen3 embedding model identifier.
        embed_api_key: Optional Bearer API key for remote embedding providers.
        embed_dimensions: Vector dimension stored in PostgreSQL ``pgvector``.
        embed_timeout_seconds: HTTP timeout for embedding requests.
        embed_query_instruct: Task instruction prefix used on Qwen3 search queries.
        verify_ssl: Enforce TLS certificate verification on outbound IdP/Vault calls.
        log_level: Structured logging threshold.
    """

    model_config = SettingsConfigDict(
        env_prefix="AIRLOCK_",
        env_file=".env",
        extra="ignore",
    )

    brand_name: str = "Eigenia Airlock"
    tagline: str = (
        "Local AI-Security-Monitored Privileged Access Management for Critical Infrastructure"
    )
    tenant_mode: Literal["single"] = "single"
    organization_name: str = "Eigenia Critical Infrastructure"
    supported_locales: tuple[str, ...] = SUPPORTED_LOCALES
    allowed_hosts: list[str] = Field(
        default_factory=lambda: ["localhost", "127.0.0.1", "onepam-api", "onepam-web", "api"]
    )
    cors_origins: list[str] = Field(
        default_factory=lambda: ["http://localhost:4600", "http://127.0.0.1:4600"]
    )
    database_url: str = "postgresql+asyncpg://airlock:airlock@localhost:5432/airlock"
    redis_url: str = "redis://localhost:6379/0"
    master_key: str = Field(default_factory=generate_master_key)
    embed_base_url: str = "http://host.docker.internal:11434/v1"
    embed_model: str = "qwen3-embedding:0.6b"
    embed_api_key: str = ""
    embed_provider: str = "ollama"
    embed_api_version: str = ""
    embed_extra_headers: str = ""
    embed_dimensions: int = Field(default=1024, ge=64, le=4096)
    embed_timeout_seconds: float = Field(default=15.0, ge=1.0, le=120.0)
    embed_query_instruct: str = (
        "Given a security or PAM audit query about critical infrastructure sessions, "
        "commands, assets, or access paths, retrieve the most relevant records."
    )
    verify_ssl: bool = True
    fips_mode: bool = False
    log_level: str = "INFO"
    auth_enforced: bool = False
    production_mode: bool = False
    sandbox_fallback_enabled: bool | None = None
    strict_persistent_storage: bool | None = None
    bootstrap_admin_username: str = DEFAULT_BOOTSTRAP_ADMIN_USERNAME
    bootstrap_admin_password: str = DEFAULT_BOOTSTRAP_ADMIN_PASSWORD
    bootstrap_token: str = DEFAULT_BOOTSTRAP_TOKEN
    # Demo personas (lab and evaluation only). Off by default; refused in production.
    seed_demo_users: bool = False
    demo_user_password: str = DEFAULT_DEMO_USER_PASSWORD
    storage_dir: str = "/var/lib/airlock/storage"
    llm_provider: str = "openai_compatible"
    llm_base_url: str = ""
    llm_model: str = "qwen3:8b"
    llm_api_key: str = ""
    llm_api_version: str = ""
    llm_extra_headers: str = ""
    llm_site_url: str = ""
    llm_app_name: str = "Eigenia Airlock"
    llm_timeout_seconds: float = Field(default=8.0, ge=1.0, le=60.0)
    rotator_interval_seconds: int = Field(default=30, ge=5, le=3600)
    hsts_enabled: bool = False
    public_url: str = "http://localhost:4600"
    login_max_attempts: int = Field(default=5, ge=1, le=50)
    login_window_seconds: int = Field(default=300, ge=30, le=3600)
    openbao_url: str = ""
    openbao_token: str = ""
    openbao_mount: str = "secret"
    postgres_target_dsn: str = ""
    ssh_proxy_enabled: bool = True
    ssh_target_host: str = ""
    ssh_target_port: int = Field(default=2222, ge=1, le=65535)
    ssh_target_username: str = "airlock-ops"
    ssh_target_password: str = ""
    ssh_connect_timeout_seconds: float = Field(default=3.0, ge=0.5, le=30.0)

    # MinIO / S3 encrypted object storage
    minio_endpoint: str = ""
    minio_access_key: str = ""
    minio_secret_key: str = ""
    minio_bucket: str = "airlock-replays"
    minio_region: str = "eu-central-1"

    # ChatOps, HTML5 RDP (guacd), OpenTelemetry & SIEM forwarding
    chatops_webhook_url: str = ""
    guacd_host: str = "guacd"
    guacd_port: int = Field(default=4822, ge=1, le=65535)
    otel_endpoint: str = ""
    otel_logs_endpoint: str = ""
    siem_webhook_url: str = ""

    # Multi-SIEM standardized telemetry sinks (OCSF v1.3, RFC 5424 TLS, CEF, LEEF)
    siem_syslog_host: str = ""
    siem_syslog_port: int = Field(default=6514, ge=1, le=65535)
    siem_syslog_format: str = "rfc5424"
    siem_syslog_tls: bool = True
    siem_splunk_hec_url: str = ""
    siem_splunk_hec_token: str = ""
    siem_elastic_url: str = ""
    siem_elastic_api_key: str = ""
    siem_sentinel_workspace_id: str = ""
    siem_sentinel_shared_key: str = ""
    siem_chronicle_endpoint: str = ""
    siem_chronicle_api_key: str = ""

    # Eigenia Cyber Digital Twin (CDT) Provenance Engine
    cdt_provenance_url: str = ""
    cdt_provenance_token: str = ""
    cdt_signing_key_pem: str = ""
    cdt_batch_size: int = Field(default=50, ge=1, le=1000)

    # Pluggable ITSM Ticketing Integration & Single-Tenant Sector Packs / Native Gateways
    ot_zones: list[str] = Field(default_factory=list)
    sector_pack: str = "default_ci"
    sector_pack_file: str = ""
    native_ssh_gateway_enabled: bool = False
    native_ssh_gateway_host: str = "127.0.0.1"
    native_ssh_gateway_port: int = Field(default=2222, ge=1, le=65535)
    https_proxy_allowed_hosts: list[str] = Field(default_factory=list)
    serial_console_timeout_seconds: float = Field(default=5.0, ge=0.5, le=60.0)
    ticket_provider: str = "builtin"
    ticket_enforce_validation: bool = False
    ticket_github_repo: str = ""
    ticket_github_token: str = ""
    ticket_notion_token: str = ""
    ticket_notion_database_id: str = ""
    ticket_jira_url: str = ""
    ticket_jira_token: str = ""
    ticket_servicenow_url: str = ""
    ticket_servicenow_token: str = ""

    # External KMS / HSM auto-unseal & public lead notifications (Wave 4 / v2.5.0)
    kms_provider: str = "local"
    kms_key_id: str = ""
    kms_endpoint: str = ""
    kms_token: str = ""
    kms_transit_mount: str = "transit"
    kms_pkcs11_library: str = ""
    kms_pkcs11_slot: str = ""
    lead_webhook_url: str = ""

    # Email / SMTP / Self-Hosted ntfy Push Bus & Toggleable AI Concierge (v2.6–v2.8)
    email_provider: str = "disabled"  # disabled | smtp | resend | sendgrid
    email_from: str = "airlock@eigenia.nl"
    smtp_host: str = ""
    smtp_port: int = Field(default=587, ge=1, le=65535)
    smtp_username: str = ""
    smtp_password: str = ""
    smtp_use_tls: bool = True
    email_api_key: str = ""
    ntfy_enabled: bool = False
    ntfy_url: str = "http://ntfy:80"
    ntfy_topic: str = "airlock-ops"
    ntfy_token: str = ""
    ntfy_priority: str = "high"  # min | low | default | high | urgent
    ai_concierge_enabled: bool = True

    # Workstation Glass Canvas & Background Generator (v2.6.2)
    ui_background_preset: str = "sapphire-console"
    ui_background_custom_data_url: str = ""
    ui_glass_alpha: float = Field(default=0.34, ge=0.15, le=0.75)
    ui_glass_blur_px: int = Field(default=14, ge=0, le=32)
    ui_wireframe_enabled: bool = True
    ui_parallax_enabled: bool = True
    ui_image_gen_provider: str = "procedural"
    ui_image_gen_base_url: str = ""
    ui_image_gen_model: str = "imagen-3.0-generate-002"
    ui_image_gen_api_key: str = ""

    @field_validator("database_url", mode="before")
    @classmethod
    def normalize_database_url(cls, value: Any) -> Any:
        """Normalize standard ``postgres://`` or ``postgresql://`` URLs to asyncpg.

        Args:
            value: Raw database connection string supplied via environment or settings.

        Returns:
            Any: Normalized SQLAlchemy asyncpg URL when given a standard Postgres URL.
        """
        if isinstance(value, str):
            raw = value.strip()
            if raw.startswith("postgres://"):
                return "postgresql+asyncpg://" + raw[len("postgres://") :]
            if raw.startswith("postgresql://"):
                return "postgresql+asyncpg://" + raw[len("postgresql://") :]
        return value

    @field_validator("supported_locales")
    @classmethod
    def validate_locales(cls, value: tuple[str, ...]) -> tuple[str, ...]:
        """Validate that configured locales belong to the approved European set.

        Args:
            value: Tuple of locale codes supplied via settings.

        Returns:
            tuple[str, ...]: Validated tuple of locale codes.

        Raises:
            ValueError: If empty or if any locale code is outside ``SUPPORTED_LOCALES``.
        """
        if not value:
            raise ValueError("supported_locales must not be empty")
        invalid = [loc for loc in value if loc not in SUPPORTED_LOCALES]
        if invalid:
            raise ValueError(f"Unsupported locales: {invalid}")
        return value

    @field_validator("sandbox_fallback_enabled", mode="before")
    @classmethod
    def empty_string_is_unset(cls, value: Any) -> Any:
        """Treat an empty env value as unset (compose passes ``${VAR:-}`` as ``""``)."""
        if isinstance(value, str) and not value.strip():
            return None
        return value

    @field_validator("allowed_hosts", "cors_origins", mode="before")
    @classmethod
    def parse_string_list(cls, value: Any) -> Any:
        """Accept either JSON array strings or comma-separated host/origin strings."""
        if isinstance(value, str):
            raw = value.strip()
            if not raw:
                return []
            if raw.startswith("["):
                return json.loads(raw)
            return [item.strip() for item in raw.split(",") if item.strip()]
        return value

    @field_validator("allowed_hosts")
    @classmethod
    def validate_allowed_hosts(cls, value: list[str]) -> list[str]:
        """Reject wildcard host allowlists to prevent host-header injection.

        Args:
            value: Configured list of allowed hostnames.

        Returns:
            list[str]: Validated list of explicit hostnames.

        Raises:
            ValueError: If ``*`` is present or the list is empty.
        """
        if not value or "*" in value:
            raise ValueError("allowed_hosts must contain explicit hostnames without '*'")
        return value

    @property
    def effective_sandbox_fallback(self) -> bool:
        """Return whether sandbox command/query fallbacks are permitted at runtime.

        Production mode always disables sandbox fallbacks. Outside production mode,
        ``sandbox_fallback_enabled`` takes precedence when set, defaulting to ``True``
        so isolated dev/RBAC test environments without downstream targets keep working.
        """
        if self.production_mode:
            return False
        if self.sandbox_fallback_enabled is not None:
            return self.sandbox_fallback_enabled
        return True

    def account_seed_kwargs(self) -> dict[str, Any]:
        """Return keyword arguments for ``AuthStore.ensure_schema_and_seed``.

        The bootstrap admin is asked to change its password at first sign-in when the
        documented default password is still configured.
        """
        return {
            "bootstrap_username": self.bootstrap_admin_username,
            "bootstrap_password": self.bootstrap_admin_password,
            "seed_demo_users": self.seed_demo_users,
            "demo_user_password": self.demo_user_password,
            "force_password_change": (
                self.bootstrap_admin_password == DEFAULT_BOOTSTRAP_ADMIN_PASSWORD
            ),
        }

    @property
    def effective_strict_persistent_storage(self) -> bool:
        """Return whether control-plane stores must fail closed when DB/Redis fail.

        Production mode always enforces strict persistence. Outside production mode,
        ``strict_persistent_storage`` defaults to ``False`` so isolated in-memory unit
        tests continue to run cleanly unless explicitly opted in.
        """
        if self.production_mode:
            return True
        if self.strict_persistent_storage is not None:
            return self.strict_persistent_storage
        return False

    @property
    def storage_policy(self) -> Literal["strict_persistent", "dev_ephemeral"]:
        """Return the resolved storage durability policy label."""
        return (
            "strict_persistent"
            if self.effective_strict_persistent_storage
            else "dev_ephemeral"
        )

    def validate_production_security(self) -> None:
        """Fail closed at startup if ``production_mode=True`` with insecure dev defaults.

        Raises:
            RuntimeError: If any development secret, disabled auth gate, wildcard CORS,
                or sandbox fallback flag is left active in production mode.
        """
        if not self.production_mode:
            return
        if not self.auth_enforced:
            raise RuntimeError(
                "AIRLOCK_PRODUCTION_MODE=true requires AIRLOCK_AUTH_ENFORCED=true"
            )
        if (
            self.bootstrap_admin_password == DEFAULT_BOOTSTRAP_ADMIN_PASSWORD
            or len(self.bootstrap_admin_password) < 12
        ):
            raise RuntimeError(
                "AIRLOCK_PRODUCTION_MODE=true forbids the default or short "
                "AIRLOCK_BOOTSTRAP_ADMIN_PASSWORD (minimum 12 chars)"
            )
        if (
            self.bootstrap_token == DEFAULT_BOOTSTRAP_TOKEN
            or len(self.bootstrap_token) < 16
        ):
            raise RuntimeError(
                "AIRLOCK_PRODUCTION_MODE=true forbids the default or short "
                "AIRLOCK_BOOTSTRAP_TOKEN (minimum 16 chars)"
            )
        if self.seed_demo_users:
            raise RuntimeError(
                "AIRLOCK_PRODUCTION_MODE=true forbids AIRLOCK_SEED_DEMO_USERS=true "
                "(demo personas have published passwords)"
            )
        if self.sandbox_fallback_enabled is True:
            raise RuntimeError(
                "AIRLOCK_PRODUCTION_MODE=true forbids AIRLOCK_SANDBOX_FALLBACK_ENABLED=true"
            )
        if self.strict_persistent_storage is False:
            raise RuntimeError(
                "AIRLOCK_PRODUCTION_MODE=true forbids AIRLOCK_STRICT_PERSISTENT_STORAGE=false"
            )
        if "*" in self.cors_origins:
            raise RuntimeError("AIRLOCK_PRODUCTION_MODE=true forbids wildcard CORS origins")


@lru_cache
def get_settings() -> AirlockSettings:
    """Return the cached singleton ``AirlockSettings`` instance.

    Returns:
        AirlockSettings: Loaded and validated runtime settings.
    """
    return AirlockSettings()
