"""RFC 7644 SCIM 2.0 provisioning endpoints and Admin SCIM token/group management."""

from __future__ import annotations

import secrets
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, Field

from onepam.auth.rbac import Principal, get_current_principal, has_permission, require_permission
from onepam.auth.store import StoredUser
from onepam.core.state import StateDep
from onepam.scim.killswitch import execute_instant_offboarding
from onepam.scim.store import SCIMGroupIn, SCIMGroupOut, SCIMTokenCreatedOut, SCIMTokenOut

router = APIRouter(tags=["scim"])


class ScimTokenCreateIn(BaseModel):
    """Payload to mint a new SCIM 2.0 provisioning token."""

    label: str = Field(default="Entra ID / Okta SCIM", min_length=1, max_length=128)


def _user_to_scim_resource(user: StoredUser, base_url: str = "") -> dict[str, Any]:
    parts = (user.display_name or user.username).split(" ", 1)
    given = parts[0]
    family = parts[1] if len(parts) > 1 else ""
    return {
        "schemas": ["urn:ietf:params:scim:schemas:core:2.0:User"],
        "id": user.id,
        "externalId": user.external_id or None,
        "userName": user.username,
        "displayName": user.display_name,
        "name": {
            "formatted": user.display_name,
            "givenName": given,
            "familyName": family,
        },
        "active": bool(user.active),
        "roles": [{"value": user.role, "primary": True}],
        "meta": {
            "resourceType": "User",
            "location": f"{base_url.rstrip('/')}/scim/v2/Users/{user.id}",
        },
    }


def _group_to_scim_resource(group: SCIMGroupOut, base_url: str = "") -> dict[str, Any]:
    return {
        "schemas": ["urn:ietf:params:scim:schemas:core:2.0:Group"],
        "id": group.id,
        "externalId": group.external_id or None,
        "displayName": group.display_name,
        "members": [{"value": m, "display": m} for m in group.members],
        "meta": {
            "resourceType": "Group",
            "location": f"{base_url.rstrip('/')}/scim/v2/Groups/{group.id}",
        },
    }


async def _require_scim_or_admin(request: Request, state: StateDep) -> str:
    """Authenticate SCIM provisioning bearer tokens OR an authorized ``SystemAdmin``."""
    auth_header = request.headers.get("Authorization", "")
    raw_bearer = (
        auth_header.removeprefix("Bearer ").strip() if auth_header.startswith("Bearer ") else ""
    )
    if raw_bearer and state.scim_store is not None:
        scim_tok = await state.scim_store.verify_token(raw_bearer)
        if scim_tok is not None:
            return f"scim:{scim_tok.label}"

    principal: Principal = await get_current_principal(request, state)
    if not has_permission(principal.role, "auth:manage", zones=principal.zones):
        raise HTTPException(
            status_code=403,
            detail="SCIM bearer token or auth:manage permission required",
        )
    return principal.username


async def _find_scim_user(state: StateDep, user_ref: str) -> StoredUser | None:
    user = await state.auth_store.get_user_by_id(user_ref)
    if user is not None:
        return user
    return await state.auth_store.get_user(user_ref)


def _extract_active_from_patch(ops: list[dict[str, Any]]) -> bool | None:
    for op in ops:
        if not isinstance(op, dict):
            continue
        path = str(op.get("path") or "").strip().lower()
        val = op.get("value")
        if path == "active" and isinstance(val, bool):
            return val
        if not path and isinstance(val, dict) and isinstance(val.get("active"), bool):
            return bool(val["active"])
    return None


@router.get("/scim/v2/ServiceProviderConfig")
async def scim_service_provider_config() -> dict[str, Any]:
    """Return RFC 7643 SCIM 2.0 ServiceProviderConfig capability descriptor."""
    return {
        "schemas": ["urn:ietf:params:scim:schemas:core:2.0:ServiceProviderConfig"],
        "patch": {"supported": True},
        "bulk": {"supported": False, "maxOperations": 0, "maxPayloadSize": 0},
        "filter": {"supported": True, "maxResults": 200},
        "changePassword": {"supported": False},
        "sort": {"supported": False},
        "etag": {"supported": False},
        "authenticationSchemes": [
            {
                "type": "oauthbearertoken",
                "name": "OAuth Bearer Token",
                "description": "Bearer SCIM provisioning token issued in Admin > Identity",
                "primary": True,
            }
        ],
    }


@router.get("/scim/v2/Schemas")
async def scim_schemas() -> dict[str, Any]:
    """Return core SCIM 2.0 schema metadata for User and Group resources."""
    return {
        "schemas": ["urn:ietf:params:scim:api:messages:2.0:ListResponse"],
        "totalResults": 2,
        "Resources": [
            {"id": "urn:ietf:params:scim:schemas:core:2.0:User", "name": "User"},
            {"id": "urn:ietf:params:scim:schemas:core:2.0:Group", "name": "Group"},
        ],
    }


@router.get("/scim/v2/Users")
async def scim_list_users(
    state: StateDep,
    _actor: str = Depends(_require_scim_or_admin),
    filter_expr: str = Query(default="", alias="filter"),
    start_index: int = Query(default=1, ge=1, alias="startIndex"),
    count: int = Query(default=100, ge=1, le=500),
) -> dict[str, Any]:
    """List or filter SCIM 2.0 users (supports Entra/Okta ``eq`` filters)."""
    all_users = await state.auth_store.list_users()
    stored_list: list[StoredUser] = []
    for u in all_users:
        full = await state.auth_store.get_user(u.username)
        if full is not None:
            stored_list.append(full)

    cleaned_filter = filter_expr.strip()
    if cleaned_filter:
        lowered = cleaned_filter.lower()
        if "username eq " in lowered:
            target = cleaned_filter.split("eq", 1)[1].strip().strip('"').strip("'").lower()
            stored_list = [u for u in stored_list if u.username.lower() == target]
        elif "externalid eq " in lowered:
            target = cleaned_filter.split("eq", 1)[1].strip().strip('"').strip("'")
            stored_list = [u for u in stored_list if u.external_id == target]

    offset = start_index - 1
    page = stored_list[offset : offset + count]
    base_url = state.settings.public_url
    return {
        "schemas": ["urn:ietf:params:scim:api:messages:2.0:ListResponse"],
        "totalResults": len(stored_list),
        "startIndex": start_index,
        "itemsPerPage": len(page),
        "Resources": [_user_to_scim_resource(u, base_url=base_url) for u in page],
    }


@router.get("/scim/v2/Users/{user_id}")
async def scim_get_user(
    user_id: str,
    state: StateDep,
    _actor: str = Depends(_require_scim_or_admin),
) -> dict[str, Any]:
    """Return a single SCIM 2.0 User resource."""
    user = await _find_scim_user(state, user_id)
    if user is None:
        raise HTTPException(status_code=404, detail=f"SCIM user '{user_id}' not found")
    return _user_to_scim_resource(user, base_url=state.settings.public_url)


@router.post("/scim/v2/Users", status_code=201)
async def scim_create_user(
    payload: dict[str, Any],
    state: StateDep,
    actor: str = Depends(_require_scim_or_admin),
) -> dict[str, Any]:
    """Provision a user via SCIM 2.0 with complex placeholder credential."""
    username = str(payload.get("userName") or "").strip()
    if not username:
        raise HTTPException(status_code=400, detail="SCIM payload requires non-empty 'userName'")
    display_name = str(payload.get("displayName") or "").strip()
    if not display_name and isinstance(payload.get("name"), dict):
        name_obj = payload["name"]
        display_name = (
            str(name_obj.get("formatted") or "").strip()
            or f"{name_obj.get('givenName', '')} {name_obj.get('familyName', '')}".strip()
        )
    display_name = display_name or username
    external_id = str(payload.get("externalId") or "").strip()
    active = bool(payload.get("active", True))

    existing = await state.auth_store.get_user(username)
    if existing is not None:
        raise HTTPException(status_code=409, detail=f"User '{username}' already exists")

    generated_pw = f"Scim!{secrets.token_urlsafe(14)}9a"
    created = await state.auth_store.create_user(
        username=username,
        display_name=display_name,
        role="Operator",
        zones=["ot-scada"],
        password=generated_pw,
        external_id=external_id,
        active=active,
    )
    stored = await state.auth_store.get_user(created.username)
    await state.audit_service.record_event(
        event_category="identity",
        actor=actor,
        zone="corp",
        action="SCIM_USER_PROVISIONED",
        target=username,
        payload={"external_id": external_id, "active": active},
    )
    assert stored is not None
    return _user_to_scim_resource(stored, base_url=state.settings.public_url)


@router.put("/scim/v2/Users/{user_id}")
async def scim_replace_user(
    user_id: str,
    payload: dict[str, Any],
    state: StateDep,
    actor: str = Depends(_require_scim_or_admin),
) -> dict[str, Any]:
    """Replace SCIM User state; deactivating triggers the instant kill-switch."""
    existing = await _find_scim_user(state, user_id)
    if existing is None:
        raise HTTPException(status_code=404, detail=f"SCIM user '{user_id}' not found")

    active_val = payload.get("active")
    display_name = payload.get("displayName")
    external_id = payload.get("externalId")
    await state.auth_store.update_user(
        existing.username,
        display_name=str(display_name) if display_name is not None else None,
        external_id=str(external_id) if external_id is not None else None,
        active=bool(active_val) if isinstance(active_val, bool) else None,
    )
    if active_val is False:
        await execute_instant_offboarding(
            state,
            username=existing.username,
            actor=actor,
            reason="SCIM PUT active=false",
        )
    elif active_val is True and not existing.active:
        await state.auth_store.reactivate_user(existing.username)

    updated = await state.auth_store.get_user(existing.username)
    assert updated is not None
    return _user_to_scim_resource(updated, base_url=state.settings.public_url)


@router.patch("/scim/v2/Users/{user_id}")
async def scim_patch_user(
    user_id: str,
    payload: dict[str, Any],
    state: StateDep,
    actor: str = Depends(_require_scim_or_admin),
) -> dict[str, Any]:
    """Handle Entra/Okta SCIM 2.0 PATCH Operations including instant deactivation."""
    existing = await _find_scim_user(state, user_id)
    if existing is None:
        raise HTTPException(status_code=404, detail=f"SCIM user '{user_id}' not found")

    ops = payload.get("Operations") or []
    active_patch = _extract_active_from_patch(ops if isinstance(ops, list) else [])
    new_display: str | None = None
    for op in ops if isinstance(ops, list) else []:
        if not isinstance(op, dict):
            continue
        path = str(op.get("path") or "").strip().lower()
        val = op.get("value")
        if path == "displayname" and isinstance(val, str):
            new_display = val
        elif not path and isinstance(val, dict) and isinstance(val.get("displayName"), str):
            new_display = val["displayName"]

    if new_display is not None:
        await state.auth_store.update_user(existing.username, display_name=new_display)

    if active_patch is False:
        await execute_instant_offboarding(
            state,
            username=existing.username,
            actor=actor,
            reason="SCIM PATCH active=false",
        )
    elif active_patch is True:
        await state.auth_store.reactivate_user(existing.username)

    updated = await state.auth_store.get_user(existing.username)
    assert updated is not None
    return _user_to_scim_resource(updated, base_url=state.settings.public_url)


@router.delete("/scim/v2/Users/{user_id}", status_code=204)
async def scim_delete_user(
    user_id: str,
    state: StateDep,
    actor: str = Depends(_require_scim_or_admin),
) -> Response:
    """Deprovision user cleanly: revoke tokens, JIT grants, sessions, then delete."""
    existing = await _find_scim_user(state, user_id)
    if existing is None:
        raise HTTPException(status_code=404, detail=f"SCIM user '{user_id}' not found")
    await execute_instant_offboarding(
        state,
        username=existing.username,
        actor=actor,
        reason="SCIM DELETE user",
    )
    await state.auth_store.delete_user(existing.username)
    return Response(status_code=204)


@router.get("/scim/v2/Groups")
async def scim_list_groups(
    state: StateDep,
    _actor: str = Depends(_require_scim_or_admin),
) -> dict[str, Any]:
    """List SCIM 2.0 Group resources."""
    groups = state.scim_store.list_groups() if state.scim_store is not None else []
    base_url = state.settings.public_url
    return {
        "schemas": ["urn:ietf:params:scim:api:messages:2.0:ListResponse"],
        "totalResults": len(groups),
        "startIndex": 1,
        "itemsPerPage": len(groups),
        "Resources": [_group_to_scim_resource(g, base_url=base_url) for g in groups],
    }


@router.get("/scim/v2/Groups/{group_id}")
async def scim_get_group(
    group_id: str,
    state: StateDep,
    _actor: str = Depends(_require_scim_or_admin),
) -> dict[str, Any]:
    """Return a single SCIM 2.0 Group resource."""
    grp = state.scim_store.get_group(group_id) if state.scim_store is not None else None
    if grp is None:
        raise HTTPException(status_code=404, detail=f"SCIM group '{group_id}' not found")
    return _group_to_scim_resource(grp, base_url=state.settings.public_url)


@router.post("/scim/v2/Groups", status_code=201)
async def scim_create_group(
    payload: dict[str, Any],
    state: StateDep,
    _actor: str = Depends(_require_scim_or_admin),
) -> dict[str, Any]:
    """Create or update a SCIM Group resource and sync members to Airlock RBAC."""
    if state.scim_store is None:
        raise HTTPException(status_code=503, detail="SCIMStore unavailable")
    display_name = str(payload.get("displayName") or "").strip()
    if not display_name:
        raise HTTPException(status_code=400, detail="SCIM Group requires 'displayName'")
    raw_members = payload.get("members") or []
    members: list[str] = []
    for item in raw_members:
        if isinstance(item, dict) and item.get("value"):
            val = str(item["value"]).strip()
            resolved = await _find_scim_user(state, val)
            members.append(resolved.username if resolved is not None else val)
    grp = await state.scim_store.upsert_group(
        SCIMGroupIn(
            display_name=display_name,
            external_id=str(payload.get("externalId") or ""),
            members=members,
        )
    )
    await state.scim_store.sync_members_to_auth(state.auth_store, members)
    return _group_to_scim_resource(grp, base_url=state.settings.public_url)


@router.patch("/scim/v2/Groups/{group_id}")
async def scim_patch_group(
    group_id: str,
    payload: dict[str, Any],
    state: StateDep,
    _actor: str = Depends(_require_scim_or_admin),
) -> dict[str, Any]:
    """Apply RFC 7644 add/remove/replace membership operations and sync RBAC."""
    if state.scim_store is None:
        raise HTTPException(status_code=503, detail="SCIMStore unavailable")
    grp = state.scim_store.get_group(group_id)
    if grp is None:
        raise HTTPException(status_code=404, detail=f"SCIM group '{group_id}' not found")

    next_members = set(grp.members)
    ops = payload.get("Operations") or []
    for op in ops if isinstance(ops, list) else []:
        if not isinstance(op, dict):
            continue
        op_kind = str(op.get("op") or "").strip().lower()
        val = op.get("value")
        entries = val if isinstance(val, list) else ([val] if isinstance(val, dict) else [])
        names: list[str] = []
        for entry in entries:
            if isinstance(entry, dict) and entry.get("value"):
                resolved = await _find_scim_user(state, str(entry["value"]))
                names.append(resolved.username if resolved else str(entry["value"]))
        if op_kind == "replace":
            next_members = set(names)
        elif op_kind == "add":
            next_members.update(names)
        elif op_kind == "remove":
            for n in names:
                next_members.discard(n)

    updated = await state.scim_store.upsert_group(
        SCIMGroupIn(
            id=grp.id,
            display_name=grp.display_name,
            external_id=grp.external_id,
            mapped_role=grp.mapped_role,
            mapped_zones=grp.mapped_zones,
            members=sorted(next_members),
        )
    )
    await state.scim_store.sync_members_to_auth(state.auth_store, sorted(next_members))
    return _group_to_scim_resource(updated, base_url=state.settings.public_url)


@router.delete("/scim/v2/Groups/{group_id}", status_code=204)
async def scim_delete_group(
    group_id: str,
    state: StateDep,
    _actor: str = Depends(_require_scim_or_admin),
) -> Response:
    """Delete a SCIM group."""
    if state.scim_store is None:
        raise HTTPException(status_code=503, detail="SCIMStore unavailable")
    deleted = await state.scim_store.delete_group(group_id)
    if not deleted:
        raise HTTPException(status_code=404, detail=f"SCIM group '{group_id}' not found")
    return Response(status_code=204)


@router.get(
    "/api/v1/admin/scim/tokens",
    response_model=list[SCIMTokenOut],
    dependencies=[Depends(require_permission("auth:manage"))],
)
async def list_scim_tokens(state: StateDep) -> list[SCIMTokenOut]:
    """List SCIM 2.0 bearer tokens."""
    return state.scim_store.list_tokens() if state.scim_store is not None else []


@router.post(
    "/api/v1/admin/scim/tokens",
    response_model=SCIMTokenCreatedOut,
    dependencies=[Depends(require_permission("auth:manage"))],
)
async def create_scim_token(
    payload: ScimTokenCreateIn,
    state: StateDep,
) -> SCIMTokenCreatedOut:
    """Mint a SCIM 2.0 bearer token for Entra ID / Okta provisioning."""
    if state.scim_store is None:
        raise HTTPException(status_code=503, detail="SCIMStore unavailable")
    return await state.scim_store.create_token(
        payload.label,
        public_url=state.settings.public_url,
    )


@router.delete(
    "/api/v1/admin/scim/tokens/{token_id}",
    dependencies=[Depends(require_permission("auth:manage"))],
)
async def delete_scim_token(token_id: str, state: StateDep) -> dict[str, object]:
    """Revoke and remove a SCIM bearer token."""
    if state.scim_store is None:
        raise HTTPException(status_code=503, detail="SCIMStore unavailable")
    deleted = await state.scim_store.delete_token(token_id)
    if not deleted:
        raise HTTPException(status_code=404, detail=f"SCIM token '{token_id}' not found")
    return {"deleted": True, "id": token_id}


@router.get(
    "/api/v1/admin/scim/groups",
    response_model=list[SCIMGroupOut],
    dependencies=[Depends(require_permission("auth:manage"))],
)
async def list_admin_scim_groups(state: StateDep) -> list[SCIMGroupOut]:
    """List configured SCIM group-to-role/zone mappings."""
    return state.scim_store.list_groups() if state.scim_store is not None else []


@router.post(
    "/api/v1/admin/scim/groups",
    response_model=SCIMGroupOut,
    dependencies=[Depends(require_permission("auth:manage"))],
)
async def upsert_admin_scim_group(payload: SCIMGroupIn, state: StateDep) -> SCIMGroupOut:
    """Create or update a SCIM group-to-RBAC mapping and sync assigned users."""
    if state.scim_store is None:
        raise HTTPException(status_code=503, detail="SCIMStore unavailable")
    grp = await state.scim_store.upsert_group(payload)
    await state.scim_store.sync_members_to_auth(state.auth_store, grp.members)
    return grp


@router.delete(
    "/api/v1/admin/scim/groups/{group_id}",
    dependencies=[Depends(require_permission("auth:manage"))],
)
async def delete_admin_scim_group(group_id: str, state: StateDep) -> dict[str, object]:
    """Delete a SCIM group mapping."""
    if state.scim_store is None:
        raise HTTPException(status_code=503, detail="SCIMStore unavailable")
    deleted = await state.scim_store.delete_group(group_id)
    if not deleted:
        raise HTTPException(status_code=404, detail=f"SCIM group '{group_id}' not found")
    return {"deleted": True, "id": group_id}


@router.post(
    "/api/v1/admin/scim/offboard/{username}",
    dependencies=[Depends(require_permission("auth:manage"))],
)
async def trigger_instant_offboard(
    username: str,
    state: StateDep,
    request: Request,
) -> dict[str, Any]:
    """Trigger immediate offboarding kill-switch (deactivate + JIT/token/session kill)."""
    principal = await get_current_principal(request, state)
    existing = await state.auth_store.get_user(username)
    if existing is None:
        raise HTTPException(status_code=404, detail=f"User '{username}' not found")
    return await execute_instant_offboarding(
        state,
        username=username,
        actor=principal.username,
        reason="Manual Admin instant offboarding",
    )
