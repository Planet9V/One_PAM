"""Policy ACL CRUD and session capability evaluation endpoints."""

from __future__ import annotations

import re

from fastapi import APIRouter, Depends, HTTPException, Query

from onepam.auth.rbac import PrincipalDep, has_permission, require_permission
from onepam.core.state import StateDep
from onepam.graph.sync import publish_graph_invalidation
from onepam.policies.models import (
    AssetAccessACL,
    AssetPermissionRule,
    ClipboardACL,
    CommandFilterACL,
    FileTransferACL,
    LoginACL,
)

router = APIRouter(prefix="/api/v1/policies", tags=["policies"])


@router.get("", dependencies=[Depends(require_permission("assets:read"))])
async def list_all_policies(state: StateDep) -> dict[str, object]:
    """List all 6 Policy ACL engine rule sets."""
    ps = state.policy_store
    return {
        "asset_permissions": [r.model_dump() for r in ps.asset_permissions.values()],
        "login_acls": [r.model_dump() for r in ps.login_acls.values()],
        "access_acls": [r.model_dump() for r in ps.access_acls.values()],
        "command_acls": [r.model_dump() for r in ps.command_acls.values()],
        "clipboard_acls": [r.model_dump() for r in ps.clipboard_acls.values()],
        "file_acls": [r.model_dump() for r in ps.file_acls.values()],
    }


@router.post(
    "/asset-permissions",
    response_model=AssetPermissionRule,
    dependencies=[Depends(require_permission("assets:write"))],
)
async def upsert_asset_permission(
    payload: AssetPermissionRule, state: StateDep
) -> AssetPermissionRule:
    """Create or update an AssetPermission ACL and invalidate the privilege graph."""
    rule = await state.policy_store.upsert_asset_permission(payload)
    state.graph_engine.materialize_from_stores(
        asset_store=state.asset_store,
        vault_store=state.vault_store,
        policy_store=state.policy_store,
        workflow_store=state.workflow_store,
    )
    await publish_graph_invalidation(
        state.settings.redis_url, reason=f"asset_perm:{rule.id}"
    )
    return rule


@router.post(
    "/login-acls",
    response_model=LoginACL,
    dependencies=[Depends(require_permission("auth:manage"))],
)
async def upsert_login_acl(payload: LoginACL, state: StateDep) -> LoginACL:
    """Create or update a source CIDR / time-window LoginACL."""
    return await state.policy_store.upsert_login_acl(payload)


@router.post(
    "/access-acls",
    response_model=AssetAccessACL,
    dependencies=[Depends(require_permission("assets:write"))],
)
async def upsert_access_acl(payload: AssetAccessACL, state: StateDep) -> AssetAccessACL:
    """Create or update an AssetAccessACL."""
    return await state.policy_store.upsert_access_acl(payload)


@router.post(
    "/command-acls",
    response_model=CommandFilterACL,
    dependencies=[Depends(require_permission("assets:write"))],
)
async def upsert_command_acl(payload: CommandFilterACL, state: StateDep) -> CommandFilterACL:
    """Create or update a CommandFilterACL."""
    try:
        return await state.policy_store.upsert_command_acl(payload)
    except re.error as exc:
        raise HTTPException(status_code=400, detail=f"Invalid command regex: {exc}") from exc


@router.post(
    "/clipboard-acls",
    response_model=ClipboardACL,
    dependencies=[Depends(require_permission("assets:write"))],
)
async def upsert_clipboard_acl(payload: ClipboardACL, state: StateDep) -> ClipboardACL:
    """Create or update a ClipboardACL."""
    return await state.policy_store.upsert_clipboard_acl(payload)


@router.post(
    "/file-acls",
    response_model=FileTransferACL,
    dependencies=[Depends(require_permission("assets:write"))],
)
async def upsert_file_acl(payload: FileTransferACL, state: StateDep) -> FileTransferACL:
    """Create or update a FileTransferACL."""
    return await state.policy_store.upsert_file_acl(payload)


@router.get("/evaluate-session", dependencies=[Depends(require_permission("assets:read"))])
async def evaluate_session_acls(
    state: StateDep,
    zone: str = Query(default="eu-prod"),
    role: str = Query(default="Operator"),
) -> dict[str, object]:
    """Compute effective Clipboard, FileTransfer, AssetAccess, and allowed actions."""
    return state.policy_store.session_capabilities(zone=zone, role=role)


@router.delete("/{kind}/{acl_id}")
async def delete_policy_acl(
    kind: str,
    acl_id: str,
    state: StateDep,
    principal: PrincipalDep,
) -> dict[str, object]:
    """Delete an ACL rule from any of the 6 Policy ACL engines."""
    required_perm = "auth:manage" if kind == "login-acls" else "assets:write"
    if not has_permission(principal.role, required_perm, zones=principal.zones):
        raise HTTPException(
            status_code=403,
            detail=f"Role '{principal.role}' lacks permission '{required_perm}'",
        )
    try:
        deleted = await state.policy_store.delete_acl(kind, acl_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if not deleted:
        raise HTTPException(status_code=404, detail=f"Policy ACL '{acl_id}' not found in '{kind}'")

    if kind == "asset-permissions":
        state.graph_engine.materialize_from_stores(
            asset_store=state.asset_store,
            vault_store=state.vault_store,
            policy_store=state.policy_store,
            workflow_store=state.workflow_store,
        )
        await publish_graph_invalidation(
            state.settings.redis_url, reason=f"asset_perm_delete:{acl_id}"
        )
    return {"deleted": True, "kind": kind, "id": acl_id}
