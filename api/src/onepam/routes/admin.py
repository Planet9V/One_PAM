"""Admin Console settings, CA trust store, diagnostics, and SSH key rotation endpoints."""

from __future__ import annotations

import importlib.metadata
import importlib.util
from pathlib import Path
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from onepam import __version__
from onepam.auth.rbac import Principal, require_permission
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
