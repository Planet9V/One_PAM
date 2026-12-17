"""Admin Console settings, CA trust store, diagnostics, and SSH key rotation endpoints."""

from __future__ import annotations

import importlib.metadata
import importlib.util
from pathlib import Path
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from onepam import __version__
from onepam.ai.embed_client import UniversalEmbedder
from onepam.ai.llm_client import LLMProviderConfig, UniversalLLMClient
from onepam.ai.providers import (
    DEFAULT_QWEN3_QUERY_INSTRUCT,
    EMBED_PROVIDER_PRESETS,
    LLM_PROVIDER_PRESETS,
    list_ai_presets_payload,
)
from onepam.auth.rbac import Principal, require_permission
from onepam.core.background_gen import generate_workstation_background
from onepam.core.health import check_postgres_health
from onepam.core.runtime_settings import CACertOut
from onepam.core.state import StateDep

router = APIRouter(prefix="/api/v1/admin", tags=["admin"])
AdminDep = Annotated[Principal, Depends(require_permission("auth:manage"))]


class SettingsUpdateIn(BaseModel):
    """Runtime settings update payload."""

    settings: dict[str, Any] = Field(default_factory=dict)


class CACertCreateIn(BaseModel):
    """Trusted X.509 CA certificate creation payload."""

    id: str = ""
    name: str = Field(min_length=1, max_length=128)
    pem_bundle: str = Field(min_length=1)
    enabled: bool = True


class AIProviderProbeIn(BaseModel):
    """Draft override payload for testing connectivity or listing models."""

    kind: Literal["llm", "embed"] = "llm"
    provider: str | None = None
    base_url: str | None = None
    model: str | None = None
    api_key: str | None = None
    api_version: str | None = None
    extra_headers: str | dict[str, str] | None = None
    site_url: str | None = None
    app_name: str | None = None
    timeout_seconds: float | None = Field(default=None, ge=1.0, le=120.0)
    query_instruct: str | None = None


def _resolve_probe_secret(incoming: str | None, saved: str) -> str:
    """Use saved encrypted secret when incoming value is omitted or masked as ``***``."""
    if incoming is None or incoming == "***":
        return saved
    return incoming


def _build_llm_probe_config(payload: AIProviderProbeIn, state: StateDep) -> LLMProviderConfig:
    cfg = state.settings
    raw_provider = payload.provider if payload.provider is not None else cfg.llm_provider
    provider = raw_provider.strip().lower()
    if provider not in LLM_PROVIDER_PRESETS:
        raise HTTPException(status_code=400, detail=f"Unsupported LLM provider '{provider}'")
    extra_cas = (
        [c.pem_bundle for c in state.runtime_settings.list_ca_certs() if c.enabled]
        if state.runtime_settings is not None
        else []
    )
    return LLMProviderConfig(
        provider=provider,
        base_url=payload.base_url if payload.base_url is not None else cfg.llm_base_url,
        model=payload.model if payload.model is not None else cfg.llm_model,
        api_key=_resolve_probe_secret(payload.api_key, cfg.llm_api_key),
        api_version=(
            payload.api_version if payload.api_version is not None else cfg.llm_api_version
        ),
        extra_headers=(
            payload.extra_headers if payload.extra_headers is not None else cfg.llm_extra_headers
        ),
        site_url=payload.site_url if payload.site_url is not None else cfg.llm_site_url,
        app_name=payload.app_name if payload.app_name is not None else cfg.llm_app_name,
        timeout_seconds=(
            payload.timeout_seconds
            if payload.timeout_seconds is not None
            else cfg.llm_timeout_seconds
        ),
        verify_ssl=cfg.verify_ssl,
        extra_ca_pems=extra_cas,
    )


def _build_embed_probe_client(payload: AIProviderProbeIn, state: StateDep) -> UniversalEmbedder:
    cfg = state.settings
    provider = (
        payload.provider if payload.provider is not None else cfg.embed_provider
    ).strip().lower()
    if provider not in EMBED_PROVIDER_PRESETS:
        raise HTTPException(
            status_code=400, detail=f"Unsupported embedding provider '{provider}'"
        )
    extra_cas = (
        [c.pem_bundle for c in state.runtime_settings.list_ca_certs() if c.enabled]
        if state.runtime_settings is not None
        else []
    )
    return UniversalEmbedder(
        provider=provider,
        base_url=payload.base_url if payload.base_url is not None else cfg.embed_base_url,
        model=payload.model if payload.model is not None else cfg.embed_model,
        api_key=_resolve_probe_secret(payload.api_key, cfg.embed_api_key),
        api_version=(
            payload.api_version if payload.api_version is not None else cfg.embed_api_version
        ),
        extra_headers=(
            payload.extra_headers if payload.extra_headers is not None else cfg.embed_extra_headers
        ),
        dimensions=cfg.embed_dimensions,
        timeout_seconds=(
            payload.timeout_seconds
            if payload.timeout_seconds is not None
            else cfg.embed_timeout_seconds
        ),
        query_instruct=(
            payload.query_instruct
            if payload.query_instruct is not None
            else (cfg.embed_query_instruct or DEFAULT_QWEN3_QUERY_INSTRUCT)
        ),
        verify_ssl=cfg.verify_ssl,
        extra_ca_pems=extra_cas,
    )


def _compute_sbom_summary() -> tuple[int, int]:
    """Compute SBOM component count and license violations safely in dev or container."""
    repo_root = Path(__file__).resolve().parents[4]
    script_path = repo_root / "scripts" / "generate_sbom_and_check_licenses.py"
    if script_path.is_file():
        try:
            spec = importlib.util.spec_from_file_location("airlock_sbom_gate", script_path)
            if spec is not None and spec.loader is not None:
                mod = importlib.util.module_from_spec(spec)
                spec.loader.exec_module(mod)
                bom, violations = mod.build_cyclonedx_sbom(repo_root)
                components = bom.get("components", [])
                return len(components), len(violations)
        except Exception:  # noqa: BLE001
            pass
    dists = list(importlib.metadata.distributions())
    return len(dists), 0


async def _rotate_managed_host_key(state: StateDep, key_id: str) -> tuple[str, str]:
    """Invalidate an existing Ed25519 key in HostKeyStore and generate a fresh one."""
    if state.host_key_store is None:
        raise HTTPException(status_code=503, detail="HostKeyStore not configured")
    hks = state.host_key_store
    hks._cache.pop(key_id, None)
    file_path = hks._file_path(key_id)
    if file_path is not None and file_path.exists():
        file_path.unlink(missing_ok=True)
    pool = getattr(hks, "_pool", None)
    if pool is not None:
        async with pool.acquire() as conn:
            await conn.execute("DELETE FROM pam_gateway_host_keys WHERE id = $1", key_id)
    return await hks.load_or_create_ed25519(key_id)


@router.get("/settings")
async def get_admin_settings(
    state: StateDep,
    _principal: AdminDep,
) -> dict[str, Any]:
    """Return categorized runtime settings with non-empty secrets masked as ``"***"``."""
    if state.runtime_settings is None:
        raise HTTPException(status_code=503, detail="RuntimeSettingsStore not initialized")
    categories, masked = state.runtime_settings.get_settings_view(state.settings)
    return {"categories": categories, "masked_secrets": masked}


@router.put("/settings")
async def update_admin_settings(
    payload: SettingsUpdateIn,
    request: Request,
    state: StateDep,
    principal: AdminDep,
) -> dict[str, list[str]]:
    """Persist runtime settings to PG18 and hot-reload affected subsystems."""
    if state.runtime_settings is None:
        raise HTTPException(status_code=503, detail="RuntimeSettingsStore not initialized")
    try:
        updated = await state.runtime_settings.update_settings(
            payload.settings,
            settings=state.settings,
            updated_by=principal.username,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    hot_reloaded = await state.runtime_settings.apply_hot_reload(
        state,
        updated,
        app=request.app,
    )
    await state.audit_service.record_event(
        event_category="system",
        actor=principal.username,
        zone="corp",
        action="SETTINGS_UPDATED",
        target="pam_settings",
        payload={"updated_keys": updated, "hot_reloaded": hot_reloaded},
    )
    return {"updated": updated, "hot_reloaded": hot_reloaded}


@router.get("/ca-certs", response_model=list[CACertOut])
async def list_ca_certs(
    state: StateDep,
    _principal: AdminDep,
) -> list[CACertOut]:
    """List persisted X.509 CA trust bundles."""
    if state.runtime_settings is None:
        raise HTTPException(status_code=503, detail="RuntimeSettingsStore not initialized")
    return state.runtime_settings.list_ca_certs()


@router.post("/ca-certs", response_model=CACertOut)
async def add_ca_cert(
    payload: CACertCreateIn,
    state: StateDep,
    principal: AdminDep,
) -> CACertOut:
    """Validate and persist a PEM X.509 CA trust certificate bundle."""
    if state.runtime_settings is None:
        raise HTTPException(status_code=503, detail="RuntimeSettingsStore not initialized")
    try:
        cert = await state.runtime_settings.add_ca_cert(
            name=payload.name,
            pem_bundle=payload.pem_bundle,
            enabled=payload.enabled,
            cert_id=payload.id,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    await state.audit_service.record_event(
        event_category="security",
        actor=principal.username,
        zone="corp",
        action="CA_CERT_ADDED",
        target=cert.id,
        payload={"name": cert.name, "sha256": cert.sha256},
    )
    return cert


@router.delete("/ca-certs/{cert_id}")
async def delete_ca_cert(
    cert_id: str,
    state: StateDep,
    principal: AdminDep,
) -> dict[str, object]:
    """Delete a persisted CA trust certificate bundle by ID."""
    if state.runtime_settings is None:
        raise HTTPException(status_code=503, detail="RuntimeSettingsStore not initialized")
    deleted = await state.runtime_settings.delete_ca_cert(cert_id)
    if not deleted:
        raise HTTPException(status_code=404, detail=f"CA certificate '{cert_id}' not found")
    await state.audit_service.record_event(
        event_category="security",
        actor=principal.username,
        zone="corp",
        action="CA_CERT_DELETED",
        target=cert_id,
        payload={},
    )
    return {"deleted": True, "id": cert_id}


@router.get("/diagnostics")
async def get_admin_diagnostics(
    state: StateDep,
    _principal: AdminDep,
) -> dict[str, Any]:
    """Return runtime diagnostics: SBOM, SSH keys, telemetry queue, active sessions, and HA."""
    sbom_components, sbom_violations = _compute_sbom_summary()

    ssh_host_fingerprint = ""
    if state.host_key_store is not None:
        _, ssh_host_fingerprint = await state.host_key_store.load_or_create_ed25519(
            "native-ssh-gateway"
        )
    elif state.native_ssh_gateway is not None:
        ssh_host_fingerprint = state.native_ssh_gateway.host_key_fingerprint

    ssh_ca_public_key = ""
    ssh_ca = state.ssh_ca or state.single_use.ssh_ca
    if ssh_ca is not None:
        await ssh_ca.ensure_loaded()
        ssh_ca_public_key = ssh_ca.ca_public_key_openssh()

    queue_depth = 0
    if state.telemetry_shipper is not None and hasattr(state.telemetry_shipper, "_queue"):
        queue_depth = state.telemetry_shipper._queue.qsize()

    active_ids = set(state.active_session_guards.keys()) | set(state.koko_active_sessions.keys())
    pg = await check_postgres_health(state.settings.database_url, timeout=0.5)

    return {
        "version": __version__,
        "sbom_components": sbom_components,
        "sbom_violations": sbom_violations,
        "ssh_host_fingerprint": ssh_host_fingerprint,
        "ssh_ca_public_key": ssh_ca_public_key,
        "telemetry_queue_depth": queue_depth,
        "active_sessions": len(active_ids),
        "storage_policy": state.settings.storage_policy,
        "ai": {
            "llm_provider": state.settings.llm_provider,
            "llm_model": state.settings.llm_model,
            "embed_provider": state.settings.embed_provider,
            "embed_model": state.settings.embed_model,
        },
        "ha": {
            "architecture": "active-passive-2-node-vrrp",
            "ha_role": pg.get("ha_role", "primary"),
            "postgres_healthy": bool(pg.get("healthy", False)),
            "replication_lag_bytes": int(pg.get("replication_lag_bytes", 0)),
        },
    }


@router.post("/ssh-host-keys/rotate")
async def rotate_ssh_host_key(
    state: StateDep,
    principal: AdminDep,
) -> dict[str, object]:
    """Rotate the native SSH gateway Ed25519 host key and record a tamper-evident audit event."""
    pem, fingerprint = await _rotate_managed_host_key(state, "native-ssh-gateway")
    if state.native_ssh_gateway is not None:
        state.native_ssh_gateway._cached_host_key_pem = pem
        state.native_ssh_gateway.host_key_fingerprint = fingerprint
    await state.audit_service.record_event(
        event_category="security",
        actor=principal.username,
        zone="corp",
        action="SSH_HOST_KEY_ROTATED",
        target="native-ssh-gateway",
        payload={"fingerprint": fingerprint},
    )
    return {
        "rotated": True,
        "key_id": "native-ssh-gateway",
        "fingerprint": fingerprint,
        "ssh_host_fingerprint": fingerprint,
    }


@router.post("/ssh-ca/rotate")
async def rotate_ssh_ca_key(
    state: StateDep,
    principal: AdminDep,
) -> dict[str, object]:
    """Rotate the Ed25519 SSH User CA key and reload ``SSHCAIssuer``."""
    ssh_ca = state.ssh_ca or state.single_use.ssh_ca
    if ssh_ca is None:
        raise HTTPException(status_code=503, detail="SSHCAIssuer not configured")
    _, fingerprint = await _rotate_managed_host_key(state, ssh_ca._key_id)
    await ssh_ca.ensure_loaded()
    ca_pub = ssh_ca.ca_public_key_openssh()
    await state.audit_service.record_event(
        event_category="security",
        actor=principal.username,
        zone="corp",
        action="SSH_CA_ROTATED",
        target=ssh_ca._key_id,
        payload={"fingerprint": fingerprint},
    )
    return {
        "rotated": True,
        "key_id": ssh_ca._key_id,
        "fingerprint": fingerprint,
        "ssh_ca_public_key": ca_pub,
    }


@router.get("/ai/presets")
async def get_ai_presets(_principal: AdminDep) -> dict[str, list[dict[str, Any]]]:
    """List supported local, hosted, custom, and air-gapped LLM & embedding presets."""
    return list_ai_presets_payload()


@router.post("/ai/test")
async def test_ai_provider_connection(
    payload: AIProviderProbeIn,
    state: StateDep,
    principal: AdminDep,
) -> dict[str, Any]:
    """Test live connectivity and response validity for draft or saved AI configuration."""
    if payload.kind == "llm":
        cfg = _build_llm_probe_config(payload, state)
        res = await UniversalLLMClient().test_connection(cfg)
    else:
        embedder = _build_embed_probe_client(payload, state)
        try:
            res = await embedder.test_connection()
        finally:
            await embedder.close()

    await state.audit_service.record_event(
        event_category="system",
        actor=principal.username,
        zone="corp",
        action="AI_PROVIDER_TESTED",
        target=f"{payload.kind}:{res.get('provider', 'unknown')}",
        payload={
            "kind": payload.kind,
            "ok": bool(res.get("ok")),
            "model": str(res.get("model", "")),
        },
    )
    return res


@router.post("/ai/models")
async def list_ai_provider_models(
    payload: AIProviderProbeIn,
    state: StateDep,
    _principal: AdminDep,
) -> dict[str, Any]:
    """Discover available models from the selected AI endpoint or curated preset catalog."""
    if payload.kind == "llm":
        cfg = _build_llm_probe_config(payload, state)
        models = await UniversalLLMClient().list_models(cfg)
        provider = cfg.normalized_provider()
    else:
        embedder = _build_embed_probe_client(payload, state)
        try:
            models = await embedder.list_models()
            provider = embedder.normalized_provider()
        finally:
            await embedder.close()
    return {
        "ok": True,
        "kind": payload.kind,
        "provider": provider,
        "models": models,
    }


class TestEmailIn(BaseModel):
    """Admin payload requesting a test outbound notification email."""

    to_email: str = Field(min_length=3, max_length=200)


@router.post("/notifications/test")
async def send_test_notification_email(
    payload: TestEmailIn,
    state: StateDep,
    principal: AdminDep,
) -> dict[str, Any]:
    """Send a test email via the configured SMTP / Resend / SendGrid transport."""
    svc = state.notification_service
    if svc is None:
        raise HTTPException(status_code=503, detail="NotificationService unavailable")
    res = await svc.send_email(
        to_email=payload.to_email,
        subject="Eigenia Airlock Notification Test",
        body_text=(
            f"This test message confirms outbound email configuration triggered by "
            f"{principal.username} in Eigenia Airlock."
        ),
    )
    await state.audit_service.record_event(
        event_category="system",
        actor=principal.username,
        zone="corp",
        action="EMAIL_TEST_SENT",
        target=res.recipient,
        payload={"provider": res.provider, "status": res.status},
    )
    return res.model_dump()


class TestNtfyIn(BaseModel):
    """Admin payload requesting a test push via the self-hosted ntfy container."""

    topic: str = Field(default="", max_length=120)
    message: str = Field(default="", max_length=400)


@router.post("/notifications/ntfy/test")
async def send_test_ntfy_push(
    payload: TestNtfyIn,
    state: StateDep,
    principal: AdminDep,
) -> dict[str, Any]:
    """Publish a live test push alert to the self-hosted ntfy Android/iOS server."""
    svc = state.notification_service
    if svc is None:
        raise HTTPException(status_code=503, detail="NotificationService unavailable")
    public_url = (state.settings.public_url or "http://localhost:4600").rstrip("/")
    res = await svc.send_ntfy_push(
        title="Eigenia Airlock: Self-Hosted Push Connected",
        message=(
            payload.message.strip()
            or f"Live test push triggered by {principal.username}. Your Android device is receiving instant Airlock alerts with zero cloud relay."
        ),
        priority=svc.ntfy_priority or "high",
        tags=["white_check_mark", "shield"],
        click_url=f"{public_url}/",
        actions=[f"view, Open Operations Monitor, {public_url}/"],
        topic=payload.topic.strip() or None,
        force=True,
    )
    await state.audit_service.record_event(
        event_category="system",
        actor=principal.username,
        zone="corp",
        action="NTFY_TEST_SENT",
        target=res.recipient,
        payload={"provider": res.provider, "status": res.status},
    )
    return res.model_dump()


@router.get("/notifications/log")
async def get_notification_deliveries(
    state: StateDep,
    _principal: AdminDep,
) -> list[dict[str, Any]]:
    """List recent outbound email delivery attempts with explicit statuses."""
    svc = state.notification_service
    if svc is None:
        return []
    return [d.model_dump() for d in svc.list_recent_deliveries()]


class WorkstationBgGenerateIn(BaseModel):
    """Payload to generate an engineering workstation background plate."""

    prompt: str = Field(default="Monolithic substation glass gallery", max_length=600)
    style: Literal[
        "sapphire_hardware",
        "obsidian_substation",
        "alabaster_lab",
        "orthographic_blueprint",
        "custom",
    ] = "sapphire_hardware"
    theme: Literal["dark", "light"] = "dark"
    provider: str | None = None
    base_url: str | None = None
    model: str | None = None
    api_key: str | None = None
    save_as_active: bool = True


@router.post("/workstation/generate-background")
async def generate_workstation_bg(
    payload: WorkstationBgGenerateIn,
    state: StateDep,
    principal: AdminDep,
) -> dict[str, Any]:
    """Generate a workstation background plate (air-gapped procedural SVG or external image AI)."""
    cfg = state.settings
    provider = (payload.provider if payload.provider is not None else cfg.ui_image_gen_provider).strip().lower()
    base_url = payload.base_url if payload.base_url is not None else cfg.ui_image_gen_base_url
    model = payload.model if payload.model is not None else cfg.ui_image_gen_model
    api_key = _resolve_probe_secret(payload.api_key, cfg.ui_image_gen_api_key)

    result = await generate_workstation_background(
        prompt=payload.prompt,
        style=payload.style,
        theme=payload.theme,
        provider=provider,
        base_url=base_url,
        model=model,
        api_key=api_key,
        verify_ssl=cfg.verify_ssl,
    )

    saved = False
    if payload.save_as_active and state.runtime_settings is not None:
        await state.runtime_settings.update_settings(
            {
                "ui_background_preset": "custom",
                "ui_background_custom_data_url": result["data_url"],
            },
            settings=cfg,
            updated_by=principal.username,
        )
        saved = True

    await state.audit_service.record_event(
        event_category="system",
        actor=principal.username,
        zone="corp",
        action="WORKSTATION_BACKGROUND_GENERATED",
        target=result["provider_used"],
        payload={"style": payload.style, "saved": saved},
    )
    return {
        "ok": True,
        "provider_used": result["provider_used"],
        "model": result["model"],
        "style": payload.style,
        "data_url": result["data_url"],
        "saved": saved,
    }

