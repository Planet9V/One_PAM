"""Single-tenant RBAC permission matrix and FastAPI request guards."""

from __future__ import annotations

from collections.abc import Callable
from typing import Annotated

from fastapi import Depends, HTTPException, Request, WebSocket
from pydantic import BaseModel, Field

from onepam.auth.tokens import TokenError, verify_token
from onepam.core.state import AirlockState, StateDep

ROLE_PERMISSIONS: dict[str, frozenset[str]] = {
    "SystemAdmin": frozenset({"*"}),
    "SecurityAuditor": frozenset(
        {
            "sessions:read",
            "search:query",
            "audits:read",
            "audits:export",
            "graph:read",
            "sentinel:read",
            "board:read",
            "assets:read",
            "vault:read",
            "workflows:read",
            "tickets:read",
            "blueprint:export",
            "copilot:ask",
            "concierge:use",
        }
    ),
    "Approver": frozenset(
        {
            "sessions:read",
            "search:query",
            "workflows:read",
            "jit:decide",
            "tickets:read",
            "tickets:write",
            "tickets:manage",
            "graph:read",
            "graph:onboard",
            "board:read",
            "assets:read",
            "copilot:ask",
            "concierge:use",
        }
    ),
    "Operator": frozenset(
        {
            "sessions:read",
            "sessions:connect",
            "search:query",
            "jit:request",
            "tickets:read",
            "tickets:write",
            "sentinel:evaluate",
            "sentinel:read",
            "graph:read",
            "board:read",
            "assets:read",
            "workflows:read",
            "single_use:issue",
            "single_use:consume",
            "copilot:ask",
            "concierge:use",
        }
    ),
    "Dispatcher": frozenset(
        {
            "sessions:read",
            "search:query",
            "workflows:read",
            "jit:request",
            "tickets:read",
            "tickets:write",
            "tickets:manage",
            "single_use:issue",
            "assets:read",
            "graph:read",
            "board:read",
            "copilot:ask",
            "concierge:use",
        }
    ),
    "TechSupport": frozenset(
        {
            "sessions:read",
            "search:query",
            "workflows:read",
            "tickets:read",
            "tickets:write",
            "assets:read",
            "single_use:issue",
            "copilot:ask",
            "concierge:use",
        }
    ),
    "Executive": frozenset(
        {
            "sessions:read",
            "audits:read",
            "assets:read",
            "workflows:read",
            "tickets:read",
            "graph:read",
            "board:read",
            "sentinel:read",
            "copilot:ask",
            "concierge:use",
        }
    ),
    "VendorGuest": frozenset(
        {
            "sessions:connect",
            "sessions:read",
        }
    ),
    "ReadOnly": frozenset(
        {
            "sessions:read",
            "graph:read",
            "board:read",
            "assets:read",
            "workflows:read",
            "tickets:read",
            "copilot:ask",
        }
    ),
}


class WebSocketAuthError(Exception):
    """Raised when a WebSocket connection fails authentication or RBAC checks."""

    def __init__(self, code: int, reason: str) -> None:
        super().__init__(reason)
        self.code = code
        self.reason = reason


class Principal(BaseModel):
    """Authenticated control-plane caller identity.

    Attributes:
        username: Caller username or service identity.
        role: Assigned single-tenant RBAC role.
        zones: Zone scope restrictions (``["*"]`` means all zones).
        mfa_verified: Whether second-factor verification completed.
        authenticated: ``True`` if verified by a signed token, ``False`` if anonymous dev fallback.
    """

    username: str
    role: str
    zones: list[str] = ["*"]
    mfa_verified: bool = True
    authenticated: bool = True
    approval_groups: list[str] = Field(default_factory=list)


def has_permission(
    role: str,
    permission: str,
    *,
    zones: list[str] | None = None,
    target_zone: str | None = None,
) -> bool:
    """Check whether a role and zone scope grants a specific permission.

    Args:
        role: Role name (e.g., ``SystemAdmin``, ``Operator``).
        permission: Dotted/colon permission string (e.g., ``jit:decide``).
        zones: Principal's allowed zones.
        target_zone: Optional zone targeted by the requested action.

    Returns:
        bool: ``True`` when permitted, ``False`` otherwise.
    """
    granted = ROLE_PERMISSIONS.get(role)
    if not granted:
        return False
    if "*" not in granted and permission not in granted:
        return False
    if target_zone and zones is not None and "*" not in zones:
        return target_zone in zones
    return True


async def get_current_principal(request: Request, state: StateDep) -> Principal:
    """Extract and validate the authenticated ``Principal`` from HTTP request headers/cookies.

    When ``state.settings.auth_enforced`` is ``False`` and no credentials are presented,
    returns a scoped demo ``Operator``/``SystemAdmin`` principal for local preview workflows;
    whenever credentials are supplied OR ``auth_enforced=True``, strict validation is enforced.

    Args:
        request: Incoming FastAPI request.
        state: Shared ``AirlockState`` settings and stores.

    Returns:
        Principal: Resolved caller principal.

    Raises:
        HTTPException: 401 if token is missing under ``auth_enforced=True`` or invalid/expired.
    """
    auth_header = request.headers.get("Authorization", "")
    token = ""
    if auth_header.startswith("Bearer "):
        token = auth_header.removeprefix("Bearer ").strip()
    elif "airlock_session" in request.cookies:
        token = request.cookies["airlock_session"].strip()

    if not token:
        if state.settings.auth_enforced:
            raise HTTPException(status_code=401, detail="Authentication required")
        return Principal(
            username=state.settings.bootstrap_admin_username,
            role="SystemAdmin",
            zones=["*"],
            mfa_verified=False,
            authenticated=False,
            approval_groups=["*"],
        )

    try:
        claims = verify_token(token, master_key_b64=state.settings.master_key)
    except TokenError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc

    if claims.token_type == "mfa_pending":
        raise HTTPException(status_code=401, detail="TOTP step-up MFA completion required")

    user_record = await state.auth_store.get_user(claims.sub)
    if user_record is not None and (
        not user_record.active or claims.iat < user_record.revoked_before
    ):
        raise HTTPException(status_code=401, detail="Account deactivated or session revoked")

    resolved_groups = (
        ["*"]
        if claims.role == "SystemAdmin"
        else list(getattr(user_record, "approval_groups", []) or [])
    )
    return Principal(
        username=claims.sub,
        role=claims.role,
        zones=claims.zones,
        mfa_verified=claims.mfa_verified,
        authenticated=True,
        approval_groups=resolved_groups,
    )


PrincipalDep = Annotated[Principal, Depends(get_current_principal)]


def require_permission(permission: str) -> Callable[..., Principal]:
    """Create a FastAPI dependency requiring a specific RBAC permission.

    Args:
        permission: Required permission identifier (e.g., ``audits:export``).

    Returns:
        Callable: FastAPI dependency validating the caller's ``Principal``.
    """

    async def _dependency(principal: PrincipalDep) -> Principal:
        if not has_permission(principal.role, permission, zones=principal.zones):
            raise HTTPException(
                status_code=403,
                detail=f"Role '{principal.role}' lacks permission '{permission}'",
            )
        return principal

    return _dependency


async def authenticate_websocket(
    websocket: WebSocket,
    state: AirlockState,
    *,
    permission: str,
    target_zone: str | None = None,
) -> Principal:
    """Authenticate and authorize an incoming WebSocket connection.

    Checks ``Authorization: Bearer``, ``airlock_session`` cookie, or ``?access_token=`` query
    parameter, enforcing RBAC permissions and zone scopes before accepting the socket.

    Args:
        websocket: Incoming Starlette/FastAPI WebSocket connection.
        state: Shared ``AirlockState`` settings and security stores.
        permission: Required RBAC permission (e.g., ``sessions:connect``).
        target_zone: Optional zone scope requested by the terminal connection.

    Returns:
        Principal: Resolved caller principal.

    Raises:
        WebSocketAuthError: ``4401`` when authentication fails, ``4403`` on RBAC/zone denial.
    """
    auth_header = websocket.headers.get("authorization", "")
    token = ""
    if auth_header.startswith("Bearer "):
        token = auth_header.removeprefix("Bearer ").strip()
    elif "airlock_session" in websocket.cookies:
        token = websocket.cookies["airlock_session"].strip()
    elif "airlock_vendor_token" in websocket.cookies:
        token = websocket.cookies["airlock_vendor_token"].strip()
    elif "access_token" in websocket.query_params:
        token = websocket.query_params["access_token"].strip()

    if not token:
        if state.settings.auth_enforced:
            raise WebSocketAuthError(4401, "Authentication required")
        return Principal(
            username=state.settings.bootstrap_admin_username,
            role="SystemAdmin",
            zones=["*"],
            mfa_verified=False,
            authenticated=False,
            approval_groups=["*"],
        )

    try:
        claims = verify_token(token, master_key_b64=state.settings.master_key)
    except TokenError as exc:
        raise WebSocketAuthError(4401, str(exc)) from exc

    if claims.token_type == "mfa_pending":
        raise WebSocketAuthError(4401, "TOTP step-up MFA completion required")

    user_record = await state.auth_store.get_user(claims.sub)
    if user_record is not None and (
        not user_record.active or claims.iat < user_record.revoked_before
    ):
        raise WebSocketAuthError(4401, "Account deactivated or session revoked")

    principal = Principal(
        username=claims.sub,
        role=claims.role,
        zones=claims.zones,
        mfa_verified=claims.mfa_verified,
        authenticated=True,
    )
    if not has_permission(
        principal.role,
        permission,
        zones=principal.zones,
        target_zone=target_zone,
    ):
        zone_label = target_zone or "*"
        raise WebSocketAuthError(
            4403,
            f"Role '{principal.role}' lacks permission '{permission}' for zone '{zone_label}'",
        )
    return principal
