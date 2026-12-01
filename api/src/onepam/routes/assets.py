"""Single-tenant ltree assets, vaulted accounts, single-use tokens, and encrypted storage API."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel

from onepam.accounts.drivers import OpenBaoDynamicDBDriver
from onepam.accounts.rotator import RotationJobOut
from onepam.accounts.single_use import GuestShareOut, SingleUseIssueIn, SingleUseTokenOut
from onepam.accounts.vault import AccountRecordIn, AccountRecordOut, VaultUnavailableError
from onepam.assets.store import AssetOut, AssetTreeNode
from onepam.auth.rbac import PrincipalDep, has_permission, require_permission
from onepam.core.state import StateDep
from onepam.graph.sync import publish_graph_invalidation
from onepam.storage.service import StoredFileOut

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


class GuestShareJoinIn(BaseModel):
    """Vendor validation payload using host verification code."""

    share_id: str
    verification_code: str


@router.get(
    "/assets/tree",
    response_model=list[AssetTreeNode],
    dependencies=[Depends(require_permission("assets:read"))],
)
async def get_asset_tree(state: StateDep) -> list[AssetTreeNode]:
    """Return PostgreSQL ``ltree`` organizational asset hierarchy nodes."""
    return state.asset_store.list_tree()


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
    state: StateDep,
    principal: PrincipalDep,
) -> GuestShareOut:
    """Create an audited single-use guest/vendor session share link."""
    if (
        principal.authenticated
        and not has_permission(principal.role, "*")
        and payload.host_username != principal.username
    ):
        raise HTTPException(
            status_code=403,
            detail=(
                f"Authenticated user '{principal.username}' cannot issue guest share "
                f"as '{payload.host_username}'"
            ),
        )
    return await state.single_use.issue_guest_share_async(
        session_id=payload.session_id,
        host_username=payload.host_username,
        vendor_email=payload.vendor_email,
        ttl_seconds=payload.ttl_seconds,
    )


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
    return {
        "share_id": share.share_id,
        "session_id": share.session_id,
        "host_username": share.host_username,
        "vendor_email": share.vendor_email,
        "expires_at": share.expires_at,
        "consumed": share.consumed,
        "revoked": share.revoked,
    }


@router.post(
    "/single-use/shares/join",
    response_model=GuestShareOut,
)
async def join_guest_share(
    payload: GuestShareJoinIn,
    request: Request,
    state: StateDep,
) -> GuestShareOut:
    """Consume a single-use guest vendor share link using its 6-digit verification code."""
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
    return joined


@router.delete(
    "/single-use/shares/{share_id}",
    response_model=GuestShareOut,
    dependencies=[Depends(require_permission("single_use:issue"))],
)
async def revoke_guest_share(share_id: str, state: StateDep) -> GuestShareOut:
    """Immediately revoke an active guest share link."""
    try:
        return await state.single_use.revoke_guest_share_async(share_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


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
