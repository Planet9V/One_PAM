"""Single-tenant ltree assets, vaulted accounts, single-use tokens, and encrypted storage API."""

from __future__ import annotations

import asyncio
import secrets
import time
import urllib.parse
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, Field

from onepam.accounts.drivers import OpenBaoDynamicDBDriver, select_rotation_driver
from onepam.accounts.rotator import RotationJobOut
from onepam.accounts.single_use import GuestShareOut, SingleUseIssueIn, SingleUseTokenOut
from onepam.accounts.vault import AccountRecordIn, AccountRecordOut, VaultUnavailableError
from onepam.assets.store import AssetOut, AssetTreeNode
from onepam.auth.rbac import PrincipalDep, has_permission, require_permission
from onepam.auth.tokens import TokenError, issue_token, verify_token
from onepam.core.state import StateDep
from onepam.graph.sync import publish_graph_invalidation
from onepam.koko_bridge.ssh_proxy import parse_host_port
from onepam.sentinel.session_guard import SessionGuardStateMachine
from onepam.storage.service import StoredFileOut
from onepam.workflows.models import JITRequestOut

router = APIRouter(prefix="/api/v1", tags=["assets-vault"])


class SingleUseConsumeIn(BaseModel):
    """Payload consuming a single-use connection token or one-time SSH password."""

    token_id: str


class GuestShareCreateIn(BaseModel):
    """Payload issuing a single-use audited guest/vendor session link."""

    session_id: str
    host_username: str = "admin"
    vendor_email: str
    ttl_seconds: int = 1800
    ticket_ref: str = ""


class GuestShareJoinIn(BaseModel):
    """Vendor validation payload using host verification code."""

    share_id: str
    verification_code: str


class AssetNodeIn(BaseModel):
    """Payload creating a PostgreSQL ``ltree`` organizational node."""

    id: str = ""
    name: str = Field(min_length=1, max_length=128)
    path: str = Field(min_length=1, max_length=256)
    zone: str = Field(min_length=1, max_length=64)


class AssetNodeUpdateIn(BaseModel):
    """Payload partially updating an ``ltree`` organizational node."""

    name: str | None = Field(default=None, min_length=1, max_length=128)
    path: str | None = Field(default=None, min_length=1, max_length=256)
    zone: str | None = Field(default=None, min_length=1, max_length=64)


class AssetUpdateIn(BaseModel):
    """Partial asset update payload exposing all 9 v2.1 OT fields."""

    node_id: str | None = None
    name: str | None = None
    address: str | None = None
    zone: str | None = None
    gateway: str | None = None
    protocols: list[str] | None = None
    platform: str | None = None
    criticality: int | None = Field(default=None, ge=0, le=100)
    read_only: bool | None = None
    http_url: str | None = None
    serial_host: str | None = None
    serial_port: int | None = None
    historian_engine: str | None = None
    historian_dsn_ref: str | None = None
    ssh_host_key_fingerprint: str | None = None
    rotation_protocol: str | None = None
    rotation_meta: dict[str, Any] | None = None


class AccountUpdateIn(BaseModel):
    """Partial update payload for a vaulted privileged target account."""

    secret: str | None = None
    privileged: bool | None = None
    auto_rotate_after_use: bool | None = None
    rotation_pending: bool | None = None


@router.get(
    "/assets/tree",
    response_model=list[AssetTreeNode],
    dependencies=[Depends(require_permission("assets:read"))],
)
async def get_asset_tree(state: StateDep) -> list[AssetTreeNode]:
    """Return PostgreSQL ``ltree`` organizational asset hierarchy nodes."""
    return state.asset_store.list_tree()


@router.post(
    "/assets/nodes",
    response_model=AssetTreeNode,
    dependencies=[Depends(require_permission("assets:write"))],
)
async def create_asset_node(payload: AssetNodeIn, state: StateDep) -> AssetTreeNode:
    """Create a PostgreSQL ``ltree`` organizational tree node."""
    try:
        node = await state.asset_store.upsert_node(
            AssetTreeNode(
                id=payload.id,
                name=payload.name,
                path=payload.path,
                zone=payload.zone,
            )
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    state.graph_engine.materialize_from_stores(
        asset_store=state.asset_store,
        vault_store=state.vault_store,
        policy_store=state.policy_store,
        workflow_store=state.workflow_store,
    )
    await publish_graph_invalidation(
        state.settings.redis_url, reason=f"asset_node_upsert:{node.id}"
    )
    return node


@router.patch(
    "/assets/nodes/{node_id}",
    response_model=AssetTreeNode,
    dependencies=[Depends(require_permission("assets:write"))],
)
async def update_asset_node(
    node_id: str, payload: AssetNodeUpdateIn, state: StateDep
) -> AssetTreeNode:
    """Update a PostgreSQL ``ltree`` organizational tree node."""
    existing = state.asset_store.get_node(node_id)
    if existing is None:
        raise HTTPException(status_code=404, detail=f"Asset node '{node_id}' not found")
    updated_node = existing.model_copy(
        update={k: v for k, v in payload.model_dump(exclude_none=True).items()}
    )
    try:
        saved = await state.asset_store.upsert_node(updated_node)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    state.graph_engine.materialize_from_stores(
        asset_store=state.asset_store,
        vault_store=state.vault_store,
        policy_store=state.policy_store,
        workflow_store=state.workflow_store,
    )
    await publish_graph_invalidation(
        state.settings.redis_url, reason=f"asset_node_upsert:{saved.id}"
    )
    return saved


@router.delete(
    "/assets/nodes/{node_id}",
    dependencies=[Depends(require_permission("assets:write"))],
)
async def delete_asset_node(node_id: str, state: StateDep) -> dict[str, object]:
    """Delete an ``ltree`` node and cascade-remove its child assets."""
    deleted = await state.asset_store.delete_node(node_id)
    if not deleted:
        raise HTTPException(status_code=404, detail=f"Asset node '{node_id}' not found")
    state.graph_engine.materialize_from_stores(
        asset_store=state.asset_store,
        vault_store=state.vault_store,
        policy_store=state.policy_store,
        workflow_store=state.workflow_store,
    )
    await publish_graph_invalidation(
        state.settings.redis_url, reason=f"asset_node_delete:{node_id}"
    )
    return {"deleted": True, "id": node_id}


@router.get(
    "/assets",
    response_model=list[AssetOut],
    dependencies=[Depends(require_permission("assets:read"))],
)
async def list_assets(
    state: StateDep,
    zone: str | None = Query(default=None),
    node_id: str | None = Query(default=None),
) -> list[AssetOut]:
    """List protected critical infrastructure assets."""
    return state.asset_store.list_assets(zone=zone, node_id=node_id)


@router.post(
    "/assets",
    response_model=AssetOut,
    dependencies=[Depends(require_permission("assets:write"))],
)
async def create_asset(payload: AssetOut, state: StateDep) -> AssetOut:
    """Create or update a protected asset and trigger privilege-graph re-materialization."""
    created = await state.asset_store.create_asset(payload)
    state.graph_engine.materialize_from_stores(
        asset_store=state.asset_store,
        vault_store=state.vault_store,
        policy_store=state.policy_store,
        workflow_store=state.workflow_store,
    )
    await publish_graph_invalidation(
        state.settings.redis_url, reason=f"asset_upsert:{created.id}"
    )
    return created


@router.patch(
    "/assets/{asset_id}",
    response_model=AssetOut,
    dependencies=[Depends(require_permission("assets:write"))],
)
async def update_asset(
    asset_id: str, payload: AssetUpdateIn, state: StateDep
) -> AssetOut:
    """Update a protected asset (including all 9 v2.1 OT fields) and refresh the graph."""
    existing = state.asset_store.get_asset(asset_id)
    if existing is None:
        raise HTTPException(status_code=404, detail=f"Asset '{asset_id}' not found")
    merged = existing.model_copy(
        update={k: v for k, v in payload.model_dump(exclude_none=True).items()}
    )
    saved = await state.asset_store.create_asset(merged)
    state.graph_engine.materialize_from_stores(
        asset_store=state.asset_store,
        vault_store=state.vault_store,
        policy_store=state.policy_store,
        workflow_store=state.workflow_store,
    )
    await publish_graph_invalidation(
        state.settings.redis_url, reason=f"asset_upsert:{saved.id}"
    )
    return saved


@router.delete(
    "/assets/{asset_id}",
    dependencies=[Depends(require_permission("assets:write"))],
)
async def delete_asset(asset_id: str, state: StateDep) -> dict[str, object]:
    """Delete a protected asset and trigger privilege-graph re-materialization."""
    deleted = await state.asset_store.delete_asset(asset_id)
    if not deleted:
        raise HTTPException(status_code=404, detail=f"Asset '{asset_id}' not found")
    state.graph_engine.materialize_from_stores(
        asset_store=state.asset_store,
        vault_store=state.vault_store,
        policy_store=state.policy_store,
        workflow_store=state.workflow_store,
    )
    await publish_graph_invalidation(
        state.settings.redis_url, reason=f"asset_delete:{asset_id}"
    )
    return {"deleted": True, "id": asset_id}


@router.get(
    "/assets/{asset_id}/connect-profile",
    dependencies=[Depends(require_permission("assets:read"))],
)
async def get_asset_connect_profile(
    asset_id: str,
    state: StateDep,
    principal: PrincipalDep,
) -> dict[str, object]:
    """Return sanitized operator connection metadata without requiring ``vault:read``."""
    asset = state.asset_store.get_asset(asset_id)
    if asset is None:
        raise HTTPException(status_code=404, detail=f"Asset '{asset_id}' not found")
    if (
        principal.authenticated
        and not has_permission(principal.role, "*")
        and "*" not in principal.zones
        and asset.zone not in principal.zones
    ):
        raise HTTPException(
            status_code=403,
            detail=f"Role '{principal.role}' not permitted in zone '{asset.zone}'",
        )
    accounts = await state.vault_store.list_accounts_async(asset_id=asset_id)
    default_proto = asset.protocols[0] if asset.protocols else "SSH/SFTP"
    return {
        "asset_id": asset.id,
        "zone": asset.zone,
        "protocols": list(asset.protocols),
        "accounts": [
            {
                "id": acc.id,
                "username": acc.username,
                "protocol": default_proto,
                "rotation_pending": acc.rotation_pending,
            }
            for acc in accounts
        ],
    }


@router.get(
    "/vault/accounts",
    response_model=list[AccountRecordOut],
    dependencies=[Depends(require_permission("vault:read"))],
)
async def list_vault_accounts(
    state: StateDep,
    asset_id: str | None = Query(default=None),
) -> list[AccountRecordOut]:
    """List vaulted account metadata (plaintext secrets are never returned here)."""
    return state.vault_store.list_accounts(asset_id=asset_id)


@router.post(
    "/vault/accounts",
    response_model=AccountRecordOut,
    dependencies=[Depends(require_permission("vault:write"))],
)
async def upsert_vault_account(
    payload: AccountRecordIn,
    state: StateDep,
) -> AccountRecordOut:
    """Encrypt and store a privileged target credential (fail-closed if external vault down)."""
    try:
        return await state.vault_store.upsert_account(payload)
    except VaultUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.patch(
    "/vault/accounts/{account_id}",
    response_model=AccountRecordOut,
    dependencies=[Depends(require_permission("vault:write"))],
)
async def update_vault_account(
    account_id: str,
    payload: AccountUpdateIn,
    state: StateDep,
) -> AccountRecordOut:
    """Update metadata or secret for an existing vaulted privileged account."""
    try:
        updated = await state.vault_store.update_account(
            account_id,
            secret=payload.secret,
            privileged=payload.privileged,
            auto_rotate_after_use=payload.auto_rotate_after_use,
            rotation_pending=payload.rotation_pending,
        )
    except VaultUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    if updated is None:
        raise HTTPException(status_code=404, detail=f"Vaulted account '{account_id}' not found")
    return updated


@router.delete(
    "/vault/accounts/{account_id}",
    dependencies=[Depends(require_permission("vault:write"))],
)
async def delete_vault_account(account_id: str, state: StateDep) -> dict[str, object]:
    """Delete a vaulted account from memory and PG18 ``pam_accounts``."""
    deleted = await state.vault_store.delete_account(account_id)
    if not deleted:
        raise HTTPException(status_code=404, detail=f"Vaulted account '{account_id}' not found")
    return {"deleted": True, "id": account_id}


@router.post(
    "/vault/accounts/{account_id}/rotate",
    dependencies=[Depends(require_permission("vault:rotate"))],
)
async def rotate_vault_account_now(
    account_id: str,
    state: StateDep,
    principal: PrincipalDep,
) -> dict[str, object]:
    """Immediately rotate a single vaulted account credential using its target driver."""
    account = await state.vault_store.get_account(account_id)
    if account is None:
        raise HTTPException(status_code=404, detail=f"Vaulted account '{account_id}' not found")
    asset = state.asset_store.get_asset(account.asset_id)
    ssh_ca = state.ssh_ca or state.single_use.ssh_ca
    driver = select_rotation_driver(
        account=account,
        vault_store=state.vault_store,
        ssh_ca=ssh_ca,
        postgres_target_dsn=state.settings.postgres_target_dsn,
        asset=asset,
        verify_ssl=state.settings.verify_ssl,
        production_mode=state.settings.production_mode,
    )
    job_id = f"rot_{uuid.uuid4().hex[:12]}"
    created_ts = datetime.now(UTC).isoformat()
    new_secret = f"Rot!{secrets.token_urlsafe(18)}"
    try:
        driver_meta = await driver.rotate(account, new_secret)
    except Exception as exc:  # noqa: BLE001
        job = RotationJobOut(
            job_id=job_id,
            account_id=account.id,
            asset_id=account.asset_id,
            driver_used=driver.driver_name,
            status="failed",
            attempts=1,
            last_error=str(exc),
            created_at=created_ts,
            completed_at=datetime.now(UTC).isoformat(),
        )
        state.rotator._jobs.insert(0, job)
        await state.rotator._persist_job(job)
        raise HTTPException(status_code=502, detail=f"Rotation failed: {exc}") from exc

    job = RotationJobOut(
        job_id=job_id,
        account_id=account.id,
        asset_id=account.asset_id,
        driver_used=driver.driver_name,
        status="completed",
        attempts=1,
        last_error="",
        created_at=created_ts,
        completed_at=datetime.now(UTC).isoformat(),
    )
    state.rotator._jobs.insert(0, job)
    await state.rotator._persist_job(job)
    updated_account = await state.vault_store.get_account(account_id) or account
    await state.audit_service.record_event(
        event_category="vault",
        actor=principal.username,
        zone=asset.zone if asset is not None else "eu-prod",
        action="credential_rotated",
        target=account.id,
        payload={
            "job_id": job_id,
            "asset_id": account.asset_id,
            "driver_used": driver.driver_name,
            "driver_meta": driver_meta,
        },
    )
    return {
        **job.model_dump(),
        "rotated": True,
        "account": updated_account.model_dump(),
        "driver_used": driver.driver_name,
        "driver_meta": driver_meta,
        "job": job.model_dump(),
    }


@router.post(
    "/single-use/issue",
    response_model=SingleUseTokenOut,
    dependencies=[Depends(require_permission("single_use:issue"))],
)
async def issue_single_use_access(
    payload: SingleUseIssueIn,
    state: StateDep,
    principal: PrincipalDep,
) -> SingleUseTokenOut:
    """Issue a single-use token, Break-Glass auto-rotate grant, or ephemeral SSH CA cert."""
    if principal.authenticated and not has_permission(principal.role, "*"):
        if payload.username != principal.username:
            raise HTTPException(
                status_code=403,
                detail=(
                    f"Authenticated user '{principal.username}' cannot issue single-use access "
                    f"for '{payload.username}'"
                ),
            )
        asset = state.asset_store.get_asset(payload.asset_id)
        if (
            asset is not None
            and "*" not in principal.zones
            and asset.zone not in principal.zones
        ):
            raise HTTPException(
                status_code=403,
                detail=f"Role '{principal.role}' not permitted in zone '{asset.zone}'",
            )
    return await state.single_use.issue_token(payload)


@router.post(
    "/single-use/consume",
    dependencies=[Depends(require_permission("single_use:consume"))],
)
async def consume_single_use_access(
    payload: SingleUseConsumeIn,
    state: StateDep,
) -> dict[str, object]:
    """Atomically consume a single-use grant; second attempt is strictly rejected."""
    try:
        return await state.single_use.consume_token(payload.token_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=410, detail=str(exc)) from exc


@router.post(
    "/single-use/shares",
    response_model=GuestShareOut,
    dependencies=[Depends(require_permission("single_use:issue"))],
)
async def issue_guest_share(
    payload: GuestShareCreateIn,
    request: Request,
    state: StateDep,
    principal: PrincipalDep,
) -> GuestShareOut:
    """Create an audited single-use guest/vendor session share link."""
    if principal.authenticated and not has_permission(principal.role, "*"):
        if payload.host_username != principal.username:
            raise HTTPException(
                status_code=403,
                detail=(
                    f"Authenticated user '{principal.username}' cannot issue guest share "
                    f"as '{payload.host_username}'"
                ),
            )
        asset = state.asset_store.get_asset(payload.session_id)
        if (
            asset is not None
            and "*" not in principal.zones
            and asset.zone not in principal.zones
        ):
            raise HTTPException(
                status_code=403,
                detail=f"Role '{principal.role}' not permitted in zone '{asset.zone}'",
            )
    share = await state.single_use.issue_guest_share_async(
        session_id=payload.session_id,
        host_username=payload.host_username,
        vendor_email=payload.vendor_email,
        ttl_seconds=payload.ttl_seconds,
        ticket_ref=payload.ticket_ref,
    )
    if state.notification_service is not None:
        from onepam.workflows.service import resolve_public_base_url

        base_url = resolve_public_base_url(state, request)
        share_url = f"{base_url}/share/{share.share_id}" if base_url else f"/share/{share.share_id}"
        await state.notification_service.notify_vendor_pass_issued(
            vendor_email=share.vendor_email,
            host_username=share.host_username,
            target_system=share.session_id,
            share_url=share_url,
            verification_code=share.verification_code,
            ttl_seconds=payload.ttl_seconds,
            include_pin=False,
        )
    return share


@router.get(
    "/single-use/shares",
    response_model=list[GuestShareOut],
    dependencies=[Depends(require_permission("single_use:issue"))],
)
async def list_guest_shares(
    state: StateDep,
    principal: PrincipalDep,
) -> list[GuestShareOut]:
    """List active and recent guest/vendor shares, masking PINs for non-owners/non-admins."""
    is_admin = has_permission(principal.role, "*")
    shares = sorted(
        state.single_use._shares.values(),
        key=lambda s: s.expires_at,
        reverse=True,
    )
    out: list[GuestShareOut] = []
    for share in shares:
        if is_admin or share.host_username == principal.username:
            out.append(share)
        else:
            out.append(share.model_copy(update={"verification_code": "***"}))
    return out


@router.get("/single-use/shares/{share_id}")
async def get_guest_share_status(
    share_id: str,
    request: Request,
    state: StateDep,
) -> dict[str, object]:
    """Return sanitized public vendor share metadata (never leaks verification code)."""
    client_ip = request.client.host if request.client else "unknown"
    allowed, retry_after = await state.login_limiter.check_allowed(f"share:{share_id}", client_ip)
    if not allowed:
        raise HTTPException(
            status_code=429,
            detail=f"Too many verification attempts. Retry in {retry_after}s.",
        )
    share = state.single_use.get_guest_share(share_id)
    if share is None:
        raise HTTPException(status_code=404, detail="Guest share link not found")
    asset = state.asset_store.get_asset(share.session_id)
    guard = state.active_session_guards.get(f"vendor-{share_id}")
    resolved_name = (
        guard.asset_name
        if guard is not None and guard.asset_name
        else (asset.name if asset is not None else share.session_id)
    )
    resolved_zone = (
        guard.zone
        if guard is not None and guard.zone
        else (asset.zone if asset is not None else "ot-scada")
    )
    return {
        "share_id": share.share_id,
        "session_id": share.session_id,
        "asset_name": resolved_name,
        "zone": resolved_zone,
        "host_username": share.host_username,
        "vendor_email": share.vendor_email,
        "expires_at": share.expires_at,
        "consumed": share.consumed,
        "revoked": share.revoked,
        "ticket_ref": share.ticket_ref,
    }


@router.post(
    "/single-use/shares/join",
    response_model=GuestShareOut,
)
async def join_guest_share(
    payload: GuestShareJoinIn,
    request: Request,
    response: Response,
    state: StateDep,
) -> GuestShareOut:
    """Consume a single-use guest share PIN, mint scoped vendor session cookie, and redact PIN."""
    client_ip = request.client.host if request.client else "unknown"
    rate_key = f"share:{payload.share_id}"
    allowed, retry_after = await state.login_limiter.check_allowed(rate_key, client_ip)
    if not allowed:
        raise HTTPException(
            status_code=429,
            detail=f"Too many verification attempts. Retry in {retry_after}s.",
        )
    try:
        joined = await state.single_use.join_guest_share_async(
            share_id=payload.share_id,
            verification_code=payload.verification_code,
        )
    except KeyError as exc:
        await state.login_limiter.record_failure(rate_key, client_ip)
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        await state.login_limiter.record_failure(rate_key, client_ip)
        raise HTTPException(status_code=410, detail=str(exc)) from exc
    await state.login_limiter.reset(rate_key, client_ip)

    asset = state.asset_store.get_asset(joined.session_id)
    guard_sid = f"vendor-{joined.share_id}"
    existing_guard = state.active_session_guards.get(guard_sid)
    target_zone = (
        existing_guard.zone
        if existing_guard is not None and existing_guard.zone
        else (asset.zone if asset is not None else "ot-scada")
    )
    remaining_ttl = max(1, joined.expires_at - int(time.time()))

    # Register or preserve the live vendor session inside Airlock Live Glass so
    # Facility Managers can watch, soft-freeze, or extend it cleanly in real time.
    if existing_guard is not None:
        guard = existing_guard
        if not guard.ticket_ref and joined.ticket_ref:
            guard.ticket_ref = joined.ticket_ref
        guard.record_activity(
            "Vendor verified 6-digit PIN and opened supervised Airlock",
            posture="Read-only" if guard.read_only else "Supervised",
            severity="safe",
        )
    else:
        resolved_protocol = (
            asset.protocols[0] if asset is not None and asset.protocols else "HTTPS OT Proxy"
        )
        asset_modes: dict[str, str] = {}
        for b_item in joined.bundled_assets:
            b_aid = str(b_item.get("asset_id") or "").strip()
            if b_aid:
                asset_modes[b_aid] = str(b_item.get("access_mode") or "interactive")
        primary_aid = asset.id if asset is not None else joined.session_id
        primary_read_only = (
            asset_modes.get(primary_aid) == "read_only"
            if primary_aid in asset_modes
            else (bool(asset.read_only) if asset is not None else False)
        )
        norm_sentinel = (
            joined.sentinel_mode
            if joined.sentinel_mode in {"observe", "soft_freeze", "block"}
            else "soft_freeze"
        )
        guard = SessionGuardStateMachine(
            session_id=guard_sid,
            zone=target_zone,
            operator=joined.vendor_email,
            asset_id=primary_aid,
            asset_name=asset.name if asset is not None else joined.session_id,
            protocol=resolved_protocol,
            vendor_org=f"{joined.vendor_email} (Vendor Invite)",
            ticket_ref=joined.ticket_ref,
            read_only=primary_read_only,
            sentinel_mode=norm_sentinel,  # type: ignore[arg-type]
            allowed_asset_modes=asset_modes,
            ot_safe_mode=True,
            started_at_epoch=time.time(),
            expires_at_epoch=float(joined.expires_at),
            vendor_share_url=f"/share/{joined.share_id}",
        )
        guard.record_activity(
            "Vendor verified 6-digit PIN and entered supervised Airlock",
            posture="Read-only" if guard.read_only else "Supervised",
            severity="safe",
        )
        state.active_session_guards[guard_sid] = guard
    state.koko_active_sessions[guard_sid] = {
        "operator": joined.vendor_email,
        "asset_id": guard.asset_id,
        "zone": target_zone,
        "state": "OBSERVE",
    }

    bundled_zones: list[str] = [target_zone]
    for b_item in joined.bundled_assets:
        bz = str(b_item.get("zone") or "").strip()
        if not bz and b_item.get("asset_id"):
            b_ast = state.asset_store.get_asset(str(b_item["asset_id"]))
            bz = b_ast.zone if b_ast is not None else ""
        if bz and bz not in bundled_zones:
            bundled_zones.append(bz)

    vendor_token = issue_token(
        subject=f"vendor:{joined.share_id}",
        role="VendorGuest",
        zones=bundled_zones,
        mfa_verified=True,
        ttl_seconds=remaining_ttl,
        master_key_b64=state.settings.master_key,
    )
    is_https = request.url.scheme == "https" or state.settings.hsts_enabled
    response.set_cookie(
        key="airlock_vendor_token",
        value=vendor_token,
        httponly=True,
        samesite="lax",
        secure=is_https,
        max_age=remaining_ttl,
        path="/",
    )
    return joined


@router.get("/single-use/shares/{share_id}/session")
async def get_vendor_share_session(
    share_id: str,
    request: Request,
    state: StateDep,
) -> dict[str, object]:
    """Allow an authenticated VendorGuest to resume an active share view on page refresh."""
    cookie_tok = request.cookies.get("airlock_vendor_token", "").strip()
    if not cookie_tok:
        raise HTTPException(status_code=401, detail="Vendor session token required")
    try:
        claims = verify_token(cookie_tok, master_key_b64=state.settings.master_key)
    except TokenError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc
    if claims.role != "VendorGuest" or claims.sub != f"vendor:{share_id}":
        raise HTTPException(status_code=403, detail="Vendor session token does not match share")
    share = state.single_use.get_guest_share(share_id)
    guard_sid = f"vendor-{share_id}"
    guard = state.active_session_guards.get(guard_sid)
    if share is None or share.revoked:
        raise HTTPException(status_code=410, detail="Vendor session expired or revoked")
    if guard is not None and guard.phase == "EMERGENCY_STOP":
        raise HTTPException(status_code=410, detail="Vendor session closed by facility host")
    effective_expires_at = (
        max(share.expires_at, int(guard.expires_at_epoch))
        if guard is not None
        else share.expires_at
    )
    if effective_expires_at < int(time.time()):
        raise HTTPException(status_code=410, detail="Vendor session expired or revoked")
    asset = state.asset_store.get_asset(share.session_id)
    resolved_name = (
        guard.asset_name
        if guard is not None and guard.asset_name
        else (asset.name if asset is not None else share.session_id)
    )
    resolved_zone = (
        guard.zone
        if guard is not None and guard.zone
        else (asset.zone if asset is not None else "ot-scada")
    )
    resolved_protocols = (
        asset.protocols
        if asset is not None
        else ([guard.protocol] if guard is not None and guard.protocol else ["SSH/SFTP"])
    )
    enriched_bundle: list[dict[str, object]] = []
    for b_item in share.bundled_assets:
        b_aid = str(b_item.get("asset_id") or "").strip()
        if not b_aid:
            continue
        b_asset = state.asset_store.get_asset(b_aid)
        enriched_bundle.append(
            {
                "asset_id": b_aid,
                "asset_name": str(
                    b_item.get("asset_name")
                    or (b_asset.name if b_asset is not None else b_aid)
                ),
                "zone": str(
                    b_item.get("zone")
                    or (b_asset.zone if b_asset is not None else resolved_zone)
                ),
                "protocol": str(
                    b_item.get("protocol")
                    or (b_asset.protocols[0] if b_asset is not None and b_asset.protocols else "OT")
                ),
                "protocols": list(b_asset.protocols) if b_asset is not None else [],
                "http_url": str(b_asset.http_url or "") if b_asset is not None else "",
                "access_mode": str(b_item.get("access_mode") or "interactive"),
                "read_only": (
                    guard.is_asset_read_only(b_aid)
                    if guard is not None
                    else (
                        str(b_item.get("access_mode") or "") == "read_only"
                        or bool(b_asset.read_only if b_asset is not None else False)
                    )
                ),
            }
        )
    if not enriched_bundle:
        enriched_bundle.append(
            {
                "asset_id": asset.id if asset is not None else share.session_id,
                "asset_name": resolved_name,
                "zone": resolved_zone,
                "protocol": resolved_protocols[0] if resolved_protocols else "OT",
                "protocols": list(resolved_protocols),
                "http_url": str(asset.http_url or "") if asset is not None else "",
                "access_mode": "read_only"
                if (guard.read_only if guard is not None else bool(asset.read_only if asset else False))
                else "interactive",
                "read_only": (
                    bool(guard.read_only)
                    if guard is not None
                    else (bool(asset.read_only) if asset is not None else False)
                ),
            }
        )
    return {
        "active": True,
        "share_id": share.share_id,
        "session_id": share.session_id,
        "guard_session_id": guard_sid,
        "asset_id": asset.id if asset is not None else share.session_id,
        "asset_name": resolved_name,
        "zone": resolved_zone,
        "protocols": resolved_protocols,
        "bundled_assets": enriched_bundle,
        "sentinel_mode": guard.sentinel_mode if guard is not None else share.sentinel_mode,
        "host_username": share.host_username,
        "vendor_email": share.vendor_email,
        "ticket_ref": (
            guard.ticket_ref if guard is not None and guard.ticket_ref else share.ticket_ref
        ),
        "expires_at": effective_expires_at,
        "phase": guard.phase if guard is not None else "OBSERVE",
        "frozen": bool(guard is not None and guard.phase == "STEP_UP_FREEZE"),
        "frozen_reason": guard.frozen_reason if guard is not None else "",
        "read_only": (
            bool(guard.read_only)
            if guard is not None
            else (bool(asset.read_only) if asset is not None else False)
        ),
        "remaining_seconds": (
            guard.remaining_seconds()
            if guard is not None
            else max(0, effective_expires_at - int(time.time()))
        ),
        "window_extensions": guard.window_extensions if guard is not None else 0,
        "latest_activity": (
            guard.activity_ticker[-1]
            if guard is not None and guard.activity_ticker
            else None
        ),
    }


@router.delete(
    "/single-use/shares/{share_id}",
    response_model=GuestShareOut,
    dependencies=[Depends(require_permission("single_use:issue"))],
)
async def revoke_guest_share(share_id: str, state: StateDep) -> GuestShareOut:
    """Immediately revoke an active guest share link and close any live guard."""
    try:
        revoked = await state.single_use.revoke_guest_share_async(share_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    guard_sid = f"vendor-{share_id}"
    state.active_session_guards.pop(guard_sid, None)
    state.koko_active_sessions.pop(guard_sid, None)
    return revoked


@router.post(
    "/vault/dynamic-db/{role}",
    dependencies=[Depends(require_permission("single_use:issue"))],
)
async def issue_dynamic_db_lease(
    role: str,
    state: StateDep,
    ttl_seconds: int = Query(default=1800, ge=60, le=86400),
) -> dict[str, object]:
    """Mint an ephemeral database role credential lease from OpenBao."""
    driver = OpenBaoDynamicDBDriver(
        base_url=state.settings.openbao_url,
        token=state.settings.openbao_token,
        verify_ssl=state.settings.verify_ssl,
    )
    try:
        return await driver.issue_dynamic_credentials(role=role, ttl_seconds=ttl_seconds)
    except VaultUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.get(
    "/storage/files",
    response_model=list[StoredFileOut],
    dependencies=[Depends(require_permission("assets:read"))],
)
async def list_stored_files(state: StateDep) -> list[StoredFileOut]:
    """List encrypted session replay and file transfer artifacts."""
    return state.storage_service.list_files()


@router.get(
    "/storage/files/{object_key:path}/download",
    dependencies=[Depends(require_permission("sessions:read"))],
)
async def download_stored_file(object_key: str, state: StateDep) -> Response:
    """Decrypt, SHA-256 verify, and stream a stored recording or SFTP artifact."""
    try:
        state.storage_service._safe_local_path(object_key)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    try:
        raw = await state.storage_service.get_bytes_async(object_key)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        detail = str(exc)
        status_code = 400 if "traversal" in detail.lower() else 500
        raise HTTPException(status_code=status_code, detail=detail) from exc

    meta = state.storage_service._index.get(object_key)
    media_type = meta.content_type if meta is not None else "application/octet-stream"
    raw_name = Path(object_key).name or "download.bin"
    safe_name = raw_name.replace('"', "").replace("\r", "").replace("\n", "")
    return Response(
        content=raw,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{safe_name}"'},
    )


@router.get(
    "/vault/rotations",
    response_model=list[RotationJobOut],
    dependencies=[Depends(require_permission("vault:read"))],
)
async def list_vault_rotations(state: StateDep) -> list[RotationJobOut]:
    """List Break-Glass credential rotation job history."""
    return state.rotator.list_jobs()


@router.post(
    "/vault/rotations/drain",
    response_model=list[RotationJobOut],
    dependencies=[Depends(require_permission("vault:rotate"))],
)
async def drain_vault_rotations(state: StateDep) -> list[RotationJobOut]:
    """Drain all pending Break-Glass credential rotations immediately."""
    return await state.rotator.drain_pending()


class AssetReachabilityOut(BaseModel):
    """Live TCP/HTTP reachability and exact protocol routing metadata for one asset."""

    asset_id: str
    reachable: bool
    latency_ms: float | None = None
    resolved_host: str = ""
    resolved_port: int = 0
    primary_kind: str = "ssh"
    supported_kinds: list[str] = Field(default_factory=list)
    protocol_label: str = ""
    gateway_route: str = ""
    status_detail: str = ""


def _resolve_probe_endpoint(asset: AssetOut) -> tuple[str, int, str]:
    """Extract (probe_host, probe_port, note) for a registered asset."""
    if asset.http_url.strip():
        parsed = urllib.parse.urlparse(asset.http_url.strip())
        host = parsed.hostname or ""
        port = parsed.port or (443 if parsed.scheme == "https" else 80)
        if host:
            return host, port, "http"
    if asset.serial_host.strip():
        return asset.serial_host.strip(), int(asset.serial_port or 2217), "serial"
    host, port = parse_host_port(asset.address, default_port=22)
    # UDP-only BACnet simulator shares lab-water-wtp container with HTTP HMI on 8082
    protos_lower = " ".join(asset.protocols).lower()
    if port == 47808 and "bacnet" in protos_lower and host:
        return host, 8082, "bacnet_companion"
    return host, port, "tcp"


def _classify_asset_connection(
    asset: AssetOut, *, resolved_port: int
) -> tuple[str, list[str], str, str]:
    """Return (primary_kind, supported_kinds, protocol_label, gateway_route)."""
    protos_lower = " ".join(asset.protocols).lower()
    if asset.http_url.strip():
        return (
            "hmi",
            ["hmi"],
            "HTTPS OT Reverse Proxy (Live HTML5 HMI / Telemetry)",
            f"/api/v1/proxy/ot/{asset.id}/ui",
        )
    if asset.serial_host.strip() or "serial" in protos_lower or "rfc2217" in protos_lower or "rfc 2217" in protos_lower:
        return (
            "serial",
            ["serial"],
            "RFC-2217 Serial Bridge (9600-8N1 + Soft-Exit)",
            "/ws/serial/{session_id}",
        )
    if (
        asset.historian_dsn_ref.strip()
        or "postgres" in protos_lower
        or "timescale" in protos_lower
        or "historian" in protos_lower
        or "sql server" in protos_lower
    ):
        return (
            "sql",
            ["sql"],
            "Read-Only Masked Historian SQL Proxy (PG18)",
            f"/api/v1/proxy/historian/{asset.id}/query",
        )
    if any(k in protos_lower for k in ("modbus", "dnp3", "iec 61850", "opc-ua", "opcua", "bacnet")):
        return (
            "ot_l7",
            ["ot_l7"],
            f"Layer-7 OT Wire Proxy ({asset.protocols[0] if asset.protocols else 'Modbus/DNP3'})",
            "/api/v1/gateways/ot-l7/live-probe",
        )
    if ("rdp" in protos_lower or "vnc" in protos_lower) and resolved_port not in (22, 2222):
        proto_tag = "VNC" if "vnc" in protos_lower else "RDP"
        return (
            "rdp",
            ["rdp"],
            f"HTML5 {proto_tag} Desktop (guacd + Recording)",
            "/ws/rdp/{session_id}",
        )
    return (
        "ssh",
        ["ssh"],
        "Native SSH / PTY Bastion (asyncssh + Sentinel)",
        "/ws/terminal/{session_id}",
    )


async def _probe_single_asset(asset: AssetOut) -> AssetReachabilityOut:
    """Probe TCP reachability of a single registered asset within 600ms."""
    host, port, mode = _resolve_probe_endpoint(asset)
    primary_kind, supported_kinds, protocol_label, gateway_route = _classify_asset_connection(
        asset, resolved_port=port
    )
    if not host or port <= 0:
        return AssetReachabilityOut(
            asset_id=asset.id,
            reachable=False,
            resolved_host=host,
            resolved_port=port,
            primary_kind=primary_kind,
            supported_kinds=supported_kinds,
            protocol_label=protocol_label,
            gateway_route=gateway_route,
            status_detail="No endpoint configured",
        )

    started = time.perf_counter()
    try:
        _, writer = await asyncio.wait_for(asyncio.open_connection(host, port), timeout=0.6)
        latency_ms = round((time.perf_counter() - started) * 1000.0, 1)
        writer.close()
        try:
            await writer.wait_closed()
        except Exception:  # noqa: BLE001
            pass
        return AssetReachabilityOut(
            asset_id=asset.id,
            reachable=True,
            latency_ms=latency_ms,
            resolved_host=host,
            resolved_port=port,
            primary_kind=primary_kind,
            supported_kinds=supported_kinds,
            protocol_label=protocol_label,
            gateway_route=gateway_route,
            status_detail="Online (companion simulator verified)"
            if mode == "bacnet_companion"
            else f"Online · {latency_ms} ms",
        )
    except Exception as exc:  # noqa: BLE001
        return AssetReachabilityOut(
            asset_id=asset.id,
            reachable=False,
            resolved_host=host,
            resolved_port=port,
            primary_kind=primary_kind,
            supported_kinds=supported_kinds,
            protocol_label=protocol_label,
            gateway_route=gateway_route,
            status_detail=f"Offline ({type(exc).__name__})",
        )


@router.get(
    "/assets/reachability",
    response_model=dict[str, AssetReachabilityOut],
    dependencies=[Depends(require_permission("assets:read"))],
)
async def get_assets_reachability(state: StateDep) -> dict[str, AssetReachabilityOut]:
    """Probe all registered assets concurrently and return live reachability and protocol routing."""
    assets = state.asset_store.list_assets()
    results = await asyncio.gather(*(_probe_single_asset(asset) for asset in assets))
    return {item.asset_id: item for item in results}


class DemoAccessWindowOut(BaseModel):
    """Demo-sandbox single-click session authorization window response."""

    granted: bool
    asset_id: str
    zone: str
    grant_id: str
    access_token: str
    ttl_seconds: int


@router.post(
    "/assets/{asset_id}/demo-window",
    response_model=DemoAccessWindowOut,
    dependencies=[Depends(require_permission("sessions:connect"))],
)
async def issue_demo_asset_window(
    asset_id: str,
    request: Request,
    response: Response,
    principal: PrincipalDep,
    state: StateDep,
) -> DemoAccessWindowOut:
    """Issue a 30-minute audited JIT grant and MFA-verified cookie for live Demo Sandbox labs."""
    if state.settings.production_mode or not state.settings.seed_demo_users:
        raise HTTPException(
            status_code=403,
            detail="Demo session window is disabled in production mode",
        )

    asset = state.asset_store.get_asset(asset_id)
    if asset is None:
        raise HTTPException(status_code=404, detail=f"Asset '{asset_id}' not found")

    ttl_seconds = 1800
    now_ts = int(time.time())
    req = JITRequestOut(
        id=str(uuid.uuid4()),
        requester=principal.username,
        asset_id=asset.id,
        zone=asset.zone,
        workflow_id="demo-sandbox",
        ticket_ref="DEMO-LIVE",
        reason="Demo Sandbox single-click workstation session",
        status="approved",
        approvals_required=2,
        approvers=["elena", "admin"],
        break_glass_auto_rotate=False,
        created_at=datetime.now(UTC).isoformat(),
        expires_at=now_ts + ttl_seconds,
    )
    state.workflow_store._requests[req.id] = req
    await state.workflow_store.persist_request(req)

    await state.audit_service.record_event(
        event_category="jit",
        actor=principal.username,
        zone=asset.zone,
        action="DEMO_SANDBOX_WINDOW_ISSUED",
        target=asset.id,
        payload={"grant_id": req.id, "ttl_seconds": ttl_seconds},
    )

    granted_zones = list(principal.zones)
    if "*" not in granted_zones and asset.zone not in granted_zones:
        granted_zones.append(asset.zone)

    token = issue_token(
        subject=principal.username,
        role=principal.role,
        zones=granted_zones,
        master_key_b64=state.settings.master_key,
        token_type="access",
        mfa_verified=True,
    )
    cookie_secure = state.settings.hsts_enabled or request.url.scheme == "https"
    response.set_cookie(
        key="airlock_session",
        value=token,
        httponly=True,
        secure=cookie_secure,
        samesite="lax",
        path="/",
        max_age=3600,
    )
    return DemoAccessWindowOut(
        granted=True,
        asset_id=asset.id,
        zone=asset.zone,
        grant_id=req.id,
        access_token=token,
        ttl_seconds=ttl_seconds,
    )
