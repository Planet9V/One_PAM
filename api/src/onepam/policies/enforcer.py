"""Unified gateway policy, AssetPermission, step-up MFA, JIT, and file-transfer enforcer."""

from __future__ import annotations

import time
from typing import Any


class SessionAuthorizationError(Exception):
    """Raised when policy ACLs, step-up MFA, or active JIT grants deny session access.

    Attributes:
        status_code: HTTP status code to return on REST/proxy endpoints (default 403).
        ws_code: WebSocket close code to emit before disconnecting (default 4403).
        reason: Human-readable denial reason suitable for audit logs and client feedback.
    """

    def __init__(
        self,
        reason: str = "Session authorization denied",
        *,
        status_code: int = 403,
        ws_code: int = 4403,
    ) -> None:
        super().__init__(reason)
        self.status_code = status_code
        self.ws_code = ws_code
        self.reason = reason


def check_file_transfer_allowed(
    policy_store: Any,
    *,
    zone: str,
    role: str,
    direction: str,
) -> bool:
    """Evaluate whether SFTP/RDP file transfer in ``direction`` is allowed for ``zone``/``role``.

    Args:
        policy_store: Active ``PolicyStore`` instance (or ``None`` if unconfigured).
        zone: Target infrastructure zone (e.g., ``ot-scada``, ``eu-prod``).
        role: Caller RBAC role name (e.g., ``Operator``, ``SystemAdmin``).
        direction: Transfer direction (``upload``/``put``/``write`` or
            ``download``/``get``/``read``).

    Returns:
        bool: ``True`` when the direction is permitted by both ``FileTransferACL`` and matching
            ``AssetPermissionRule`` entries, ``False`` otherwise.
    """
    if policy_store is None:
        return True

    dir_norm = direction.strip().lower()
    caps = policy_store.session_capabilities(zone=zone, role=role)
    ft = caps.get("file_transfer") if isinstance(caps, dict) else {}
    actions = caps.get("actions") if isinstance(caps, dict) else []
    ft_dict = ft if isinstance(ft, dict) else {}
    has_role_rules = any(
        getattr(rule, "enabled", True) and getattr(rule, "subject", "") in (role, "*")
        for rule in getattr(policy_store, "asset_permissions", {}).values()
    )

    if dir_norm in {"upload", "put", "write"}:
        if not bool(ft_dict.get("allow_upload", True)):
            return False
        if (
            has_role_rules
            and isinstance(actions, list)
            and "upload" not in actions
            and "*" not in actions
        ):
            return False
        return True

    if dir_norm in {"download", "get", "read"}:
        if not bool(ft_dict.get("allow_download", True)):
            return False
        if (
            has_role_rules
            and isinstance(actions, list)
            and "download" not in actions
            and "*" not in actions
        ):
            return False
        return True

    return False


def _resolve_asset_ltree_path(state: Any, *, zone: str, asset_id: str | None) -> str:
    """Resolve the PostgreSQL ``ltree`` path for ``asset_id`` with zone fallback."""
    fallback = f"eigenia.{zone.replace('-', '_')}" if zone else "eigenia"
    asset_store = getattr(state, "asset_store", None)
    if asset_store is None or not asset_id:
        return fallback
    asset = asset_store.get_asset(asset_id) if hasattr(asset_store, "get_asset") else None
    if asset is None:
        return fallback
    nodes = getattr(asset_store, "_nodes", None)
    node = nodes.get(asset.node_id) if isinstance(nodes, dict) else None
    if node is None and hasattr(asset_store, "list_tree"):
        node = next((item for item in asset_store.list_tree() if item.id == asset.node_id), None)
    path = getattr(node, "path", "") if node is not None else ""
    return path or fallback


def _collect_matching_access_acls(
    policy_store: Any,
    caps: dict[str, Any],
    *,
    zone: str,
) -> list[dict[str, bool]]:
    """Collect enabled ``AssetAccessACL`` requirements matching ``zone`` or wildcard ``*``."""
    matched: list[dict[str, bool]] = []
    if policy_store is not None:
        for acl in getattr(policy_store, "access_acls", {}).values():
            if not getattr(acl, "enabled", True):
                continue
            if getattr(acl, "zone", "*") not in ("*", zone):
                continue
            matched.append(
                {
                    "require_step_up_mfa": bool(getattr(acl, "require_step_up_mfa", False)),
                    "require_dual_approval": bool(getattr(acl, "require_dual_approval", False)),
                    "require_ticket": bool(getattr(acl, "require_ticket", False)),
                    "require_jit_approval": bool(getattr(acl, "require_jit_approval", False)),
                }
            )
    if not matched:
        cap_req = caps.get("access_requirements") if isinstance(caps, dict) else None
        if isinstance(cap_req, dict):
            matched.append(
                {
                    "require_step_up_mfa": bool(cap_req.get("require_step_up_mfa", False)),
                    "require_dual_approval": bool(cap_req.get("require_dual_approval", False)),
                    "require_ticket": bool(cap_req.get("require_ticket", False)),
                    "require_jit_approval": bool(cap_req.get("require_jit_approval", False)),
                }
            )
    return matched


def _matches_asset_permission(
    policy_store: Any,
    *,
    username: str,
    role: str,
    ltree_path: str,
    asset_id: str | None,
    action: str,
) -> bool:
    """Return ``True`` when an enabled ``AssetPermissionRule`` grants ``action`` on the path."""
    if policy_store is None:
        return True
    for rule in getattr(policy_store, "asset_permissions", {}).values():
        if not getattr(rule, "enabled", True):
            continue
        if getattr(rule, "subject", "") not in (username, role, "*"):
            continue
        rule_asset = getattr(rule, "asset_id", "*")
        if asset_id is not None and rule_asset not in ("*", asset_id):
            continue
        prefix = getattr(rule, "ltree_prefix", "eigenia")
        if not (ltree_path == prefix or ltree_path.startswith(f"{prefix}.")):
            continue
        rule_actions = getattr(rule, "actions", [])
        if action in rule_actions or "*" in rule_actions:
            return True
    return False


async def authorize_session_access(
    state: Any,
    principal: Any,
    *,
    zone: str,
    asset_id: str | None = None,
    action: str = "connect",
    protocol: str = "ssh",
) -> dict[str, Any]:
    """Enforce AssetPermission, AssetAccessACL (MFA + JIT), and transfer ACLs before session start.

    Args:
        state: Shared ``AirlockState`` container holding policy, asset, and workflow stores.
        principal: Resolved caller ``Principal``.
        zone: Target infrastructure zone.
        asset_id: Optional target asset identifier.
        action: Requested session action (e.g., ``connect``, ``upload``, ``download``).
        protocol: Gateway protocol label (e.g., ``ssh``, ``rdp``, ``vnc``, ``serial``, ``https``).

    Returns:
        dict[str, Any]: Authorization decision metadata including resolved ``ltree_path`` and
            effective session ``capabilities``.

    Raises:
        SessionAuthorizationError: With ``status_code=403`` and ``ws_code=4403`` when zone scope,
            step-up MFA, active JIT approval, ``AssetPermissionRule``, or transfer ACL denies it.
    """
    policy_store = getattr(state, "policy_store", None)
    workflow_store = getattr(state, "workflow_store", None)
    settings = getattr(state, "settings", None)
    ltree_path = _resolve_asset_ltree_path(state, zone=zone, asset_id=asset_id)

    caps: dict[str, Any] = (
        policy_store.session_capabilities(zone=zone, role=principal.role)
        if policy_store is not None
        else {}
    )

    if action in {"upload", "download"} and not check_file_transfer_allowed(
        policy_store,
        zone=zone,
        role=principal.role,
        direction=action,
    ):
        raise SessionAuthorizationError(
            f"File transfer '{action}' denied by FileTransferACL in zone '{zone}'",
            status_code=403,
            ws_code=4403,
        )

    strict_mode = bool(
        getattr(principal, "authenticated", False)
        or (getattr(settings, "auth_enforced", False) if settings is not None else False)
        or (getattr(settings, "production_mode", False) if settings is not None else False)
    )

    if getattr(principal, "role", "") == "VendorGuest":
        sub = str(getattr(principal, "username", ""))
        share_id = sub.removeprefix("vendor:") if sub.startswith("vendor:") else ""
        single_use = getattr(state, "single_use", None)
        share = single_use.get_guest_share(share_id) if (single_use and share_id) else None
        guards = getattr(state, "active_session_guards", {}) or {}
        guard = guards.get(f"vendor-{share_id}") if share_id else None
        now_ts = int(time.time())
        allowed_ids = (
            {
                share.session_id,
                *(str(b.get("asset_id") or "").strip() for b in share.bundled_assets),
            }
            if share is not None
            else set()
        )
        effective_exp = (
            max(share.expires_at, int(getattr(guard, "expires_at_epoch", share.expires_at)))
            if share is not None
            else 0
        )
        if (
            share is None
            or share.revoked
            or effective_exp < now_ts
            or (guard is not None and getattr(guard, "phase", "") == "EMERGENCY_STOP")
            or (asset_id and asset_id not in allowed_ids)
        ):
            raise SessionAuthorizationError(
                "VendorGuest session not authorized for this target system",
                status_code=403,
                ws_code=4403,
            )
        return {
            "allowed": True,
            "zone": zone,
            "asset_id": asset_id,
            "action": action,
            "protocol": protocol,
            "ltree_path": ltree_path,
            "capabilities": caps,
        }

    has_jit_grant = False
    if workflow_store is not None:
        if hasattr(workflow_store, "has_active_approved_grant_async"):
            has_jit_grant = await workflow_store.has_active_approved_grant_async(
                requester=principal.username,
                zone=zone,
                asset_id=asset_id,
            )
        elif hasattr(workflow_store, "has_active_approved_grant"):
            has_jit_grant = bool(
                workflow_store.has_active_approved_grant(
                    requester=principal.username,
                    zone=zone,
                    asset_id=asset_id,
                )
            )

    if strict_mode:
        principal_zones = getattr(principal, "zones", ["*"])
        if "*" not in principal_zones and zone not in principal_zones:
            raise SessionAuthorizationError(
                f"Principal '{principal.username}' lacks zone scope for '{zone}'",
                status_code=403,
                ws_code=4403,
            )

        access_acls = _collect_matching_access_acls(policy_store, caps, zone=zone)
        if any(acl["require_step_up_mfa"] for acl in access_acls):
            if not bool(getattr(principal, "mfa_verified", False)):
                raise SessionAuthorizationError(
                    "Step-up MFA required",
                    status_code=403,
                    ws_code=4403,
                )

        if any(
            acl["require_dual_approval"]
            or acl["require_ticket"]
            or acl["require_jit_approval"]
            for acl in access_acls
        ):
            if not has_jit_grant:
                raise SessionAuthorizationError(
                    "Approved JIT access grant required",
                    status_code=403,
                    ws_code=4403,
                )

        has_standing_perm = _matches_asset_permission(
            policy_store,
            username=principal.username,
            role=principal.role,
            ltree_path=ltree_path,
            asset_id=asset_id,
            action=action,
        )
        if not has_standing_perm and not has_jit_grant:
            raise SessionAuthorizationError(
                f"No AssetPermissionRule or JIT approval permits '{action}' on '{zone}'",
                status_code=403,
                ws_code=4403,
            )

    return {
        "allowed": True,
        "zone": zone,
        "asset_id": asset_id,
        "action": action,
        "protocol": protocol,
        "ltree_path": ltree_path,
        "jit_approved": has_jit_grant,
        "capabilities": caps,
    }


def validate_websocket_origin(websocket: Any, state: Any) -> None:
    """Validate WebSocket ``Origin`` header against configured CORS/public origins (anti-CSWSH).

    Allows requests that omit ``Origin`` (e.g., CLI clients or ``TestClient``) and requires
    present ``Origin`` headers to match ``settings.cors_origins`` or ``settings.public_url``
    (plus Playwright E2E loopback port 4610 when not in ``production_mode``).

    Raises:
        SessionAuthorizationError: With ``ws_code=4403`` if ``Origin`` is untrusted.
    """
    raw_origin = (websocket.headers.get("origin") or "").strip()
    if not raw_origin:
        return

    origin = raw_origin.rstrip("/").lower()
    settings = getattr(state, "settings", None)
    allowed: set[str] = set()
    if settings is not None:
        for item in getattr(settings, "cors_origins", ()):
            cleaned = str(item).strip().rstrip("/").lower()
            if cleaned:
                allowed.add(cleaned)
        public_url = str(getattr(settings, "public_url", "") or "").strip().rstrip("/").lower()
        if public_url:
            allowed.add(public_url)
        if not getattr(settings, "production_mode", False):
            allowed.update({"http://127.0.0.1:4610", "http://localhost:4610"})

    if origin not in allowed:
        raise SessionAuthorizationError(
            f"Untrusted WebSocket Origin '{raw_origin}'",
            status_code=403,
            ws_code=4403,
        )

