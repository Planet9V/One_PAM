"""First-boot installation status and bootstrap initialization endpoints."""

from __future__ import annotations

import hmac
from typing import Any

import httpx
from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, Field

from onepam.auth.store import AuthStore
from onepam.core.crypto import CryptoError, _decode_master_key
from onepam.core.health import check_postgres_health, check_redis_health
from onepam.core.state import StateDep
from onepam.graph.sync import publish_graph_invalidation
from onepam.packs.loader import build_sentinel_profile, load_sector_pack
from onepam.routes.packs import persist_active_sector_pack

router = APIRouter(prefix="/api/v1/setup", tags=["setup"])


class SetupInitializeIn(BaseModel):
    """Payload to initialize a fresh unseeded Eigenia Airlock deployment."""

    admin_username: str | None = Field(default=None, min_length=1, max_length=64)
    admin_password: str | None = Field(default=None, min_length=12, max_length=256)
    enroll_totp: bool = False
    sector_pack: str = "default_ci"
    organization_name: str = Field(
        default="Eigenia Critical Infrastructure",
        min_length=1,
        max_length=200,
    )
    public_url: str = Field(default="http://localhost:4600", min_length=1, max_length=500)


async def _probe_http_endpoint(url: str, *, verify_ssl: bool = True) -> bool:
    """Perform a short bounded GET probe against an optional HTTP dependency."""
    cleaned = url.strip()
    if not cleaned:
        return False
    try:
        async with httpx.AsyncClient(timeout=0.35, verify=verify_ssl) as client:
            resp = await client.get(cleaned)
            return resp.status_code < 500
    except Exception:  # noqa: BLE001
        return False


def _master_key_valid(master_key: str) -> bool:
    """Return ``True`` when the configured master KEK decodes to 32 AES-256 bytes."""
    try:
        _decode_master_key(master_key)
        return True
    except CryptoError:
        return False


async def _is_setup_complete(state: StateDep) -> tuple[bool, int]:
    """Return the recorded setup completion state and the local user count.

    Completion is a recorded state (``pam_runtime_state.setup_complete``), never
    inferred from users existing: the bootstrap admin is seeded on a fresh install.
    """
    seeded_users = await state.auth_store.count_users()
    if state.runtime_settings is None:
        return False, seeded_users
    return await state.runtime_settings.is_setup_complete(), seeded_users


@router.get("/status")
async def get_setup_status(state: StateDep) -> dict[str, Any]:
    """Return public first-boot setup status and core dependency readiness checks."""
    setup_complete, seeded_users = await _is_setup_complete(state)
    cfg = state.settings
    pg = await check_postgres_health(cfg.database_url, timeout=0.3)
    rd = await check_redis_health(cfg.redis_url, timeout=0.3)
    embed_provider = (cfg.embed_provider or "ollama").strip().lower()
    if embed_provider == "local_lexical":
        embedder_ok = True
    else:
        embed_base = cfg.embed_base_url.strip().rstrip("/")
        if embed_provider == "ollama" and embed_base and not embed_base.lower().endswith("/v1"):
            embed_url = f"{embed_base}/api/tags"
        else:
            embed_url = f"{embed_base}/models" if embed_base else ""
        embedder_ok = await _probe_http_endpoint(embed_url, verify_ssl=cfg.verify_ssl)
    openbao_url = (
        f"{cfg.openbao_url.rstrip('/')}/v1/sys/health" if cfg.openbao_url.strip() else ""
    )
    openbao_ok = await _probe_http_endpoint(openbao_url, verify_ssl=cfg.verify_ssl)

    out: dict[str, Any] = {
        "setup_complete": setup_complete,
        "seeded_users": seeded_users,
        "checks": {
            "postgres": bool(pg.get("healthy", False)),
            "redis": bool(rd.get("healthy", False)),
            "master_key": _master_key_valid(cfg.master_key),
            "embedder": embedder_ok,
            "openbao": openbao_ok,
        },
    }
    if not setup_complete:
        # Only before setup: lets the wizard prefill the documented bootstrap username.
        out["bootstrap_admin_username"] = cfg.bootstrap_admin_username
    return out


@router.post("/initialize")
async def initialize_setup(
    payload: SetupInitializeIn,
    state: StateDep,
    x_airlock_bootstrap_token: str = Header(default="", alias="X-Airlock-Bootstrap-Token"),
) -> dict[str, Any]:
    """Complete one-time first-boot setup when ``setup_complete`` is ``False``."""
    setup_complete, _ = await _is_setup_complete(state)
    if setup_complete:
        raise HTTPException(status_code=409, detail="Setup is already complete")
    if state.runtime_settings is None:
        raise HTTPException(status_code=503, detail="Settings store unavailable")

    expected_tok = state.settings.bootstrap_token
    if not expected_tok or not hmac.compare_digest(
        x_airlock_bootstrap_token.encode("utf-8"),
        expected_tok.encode("utf-8"),
    ):
        raise HTTPException(status_code=403, detail="Invalid or missing X-Airlock-Bootstrap-Token")

    admin_username = (payload.admin_username or state.settings.bootstrap_admin_username).strip()
    if not admin_username:
        raise HTTPException(status_code=400, detail="admin_username must not be empty")
    existing_admin = await state.auth_store.get_user(admin_username)
    if payload.admin_password is None and existing_admin is None:
        raise HTTPException(
            status_code=400,
            detail=f"admin_password is required: account '{admin_username}' does not exist yet",
        )
    if payload.admin_password is not None:
        try:
            AuthStore.validate_password_complexity(payload.admin_password)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    try:
        pack = load_sector_pack(payload.sector_pack.strip())
    except (ValueError, OSError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    if payload.admin_password is not None:
        admin_user = await state.auth_store.upsert_bootstrap_admin(
            username=admin_username,
            password=payload.admin_password,
        )
    else:
        # Headless path: keep the env bootstrap admin and its password as they are.
        assert existing_admin is not None
        if existing_admin.role != "SystemAdmin":
            raise HTTPException(
                status_code=400,
                detail=f"Account '{admin_username}' is not a SystemAdmin",
            )
        admin_user = existing_admin

    totp_out: dict[str, Any] | None = None
    if payload.enroll_totp:
        bundle = state.totp_manager.enroll(
            username=admin_user.username,
            crypto=state.crypto,
            issuer=state.settings.brand_name,
        )
        await state.auth_store.save_totp_enrollment(
            username=admin_user.username,
            encrypted_secret=bundle.encrypted_secret,
            recovery_hashes=bundle.recovery_code_hashes,
            enabled=False,
        )
        totp_out = {
            "username": bundle.username,
            "issuer": bundle.issuer,
            "otpauth_uri": bundle.otpauth_uri,
            "secret_masked": bundle.secret_masked,
            "recovery_codes": bundle.recovery_codes,
        }

    # Activate Sector Pack
    profile = build_sentinel_profile(pack)
    state.active_pack = pack
    state.sentinel_profile = profile
    state.settings.sector_pack = pack.id
    state.settings.ot_zones = list(pack.safe_mode_zones)
    state.asset_store.apply_sector_pack(pack)
    # Persist the pack's zone nodes and baseline assets now, so assets created under
    # them right after activation satisfy the pam_assets -> pam_asset_nodes key.
    await state.asset_store.ensure_schema_and_seed()
    state.graph_engine.configure_sector_zones(
        high_risk_zones=pack.high_risk_zones,
        approval_zone_prefixes=pack.approval_zone_prefixes,
    )
    state.graph_engine.materialize_from_stores(
        asset_store=state.asset_store,
        vault_store=state.vault_store,
        policy_store=state.policy_store,
        workflow_store=state.workflow_store,
    )
    state.audit_service.attach_compliance_controls(pack.compliance_controls)
    if state.native_ssh_gateway is not None:
        state.native_ssh_gateway.default_zone = pack.safe_mode_zones[0]
        state.native_ssh_gateway.extra_rules = profile.extra_rules
        state.native_ssh_gateway.extra_high_criticality_zones = profile.high_criticality_zones
        state.native_ssh_gateway.extra_ot_zones = profile.safe_mode_zones

    pool = (
        getattr(state.board_store, "_pool", None)
        or getattr(state.search_store, "_pool", None)
        or getattr(state.auth_store, "_pool", None)
    )
    await persist_active_sector_pack(pool, pack_id=pack.id)

    updated = await state.runtime_settings.update_settings(
        {
            "organization_name": payload.organization_name.strip(),
            "public_url": payload.public_url.strip(),
        },
        settings=state.settings,
        updated_by=admin_user.username,
    )
    await state.runtime_settings.apply_hot_reload(state, updated, start_shipper=False)
    await state.runtime_settings.mark_setup_complete(source="wizard", by=admin_user.username)

    await state.audit_service.record_event(
        event_category="system",
        actor=admin_user.username,
        zone="corp",
        action="SETUP_INITIALIZED",
        target=pack.id,
        payload={
            "organization_name": state.settings.organization_name,
            "public_url": state.settings.public_url,
            "sector_pack": pack.id,
            "totp_enrolled": payload.enroll_totp,
            "admin_password_set": payload.admin_password is not None,
        },
    )
    await publish_graph_invalidation(
        state.settings.redis_url, reason=f"setup_initialize:{pack.id}"
    )

    return {
        "setup_complete": True,
        "admin_username": admin_user.username,
        "sector_pack": pack.id,
        "organization_name": state.settings.organization_name,
        "public_url": state.settings.public_url,
        "totp": totp_out,
        "totp_enrollment": totp_out,
    }
