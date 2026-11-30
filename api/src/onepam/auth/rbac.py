"""Single-tenant RBAC permission matrix and FastAPI request guards."""

from __future__ import annotations

from collections.abc import Callable
from typing import Annotated

from fastapi import Depends, HTTPException, Request
from pydantic import BaseModel

from onepam.auth.tokens import TokenError, verify_token
from onepam.core.state import StateDep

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
        }
    ),
    "Approver": frozenset(
        {
            "sessions:read",
            "search:query",
            "workflows:read",
            "jit:decide",
            "graph:read",
            "board:read",
        }
    ),
    "Operator": frozenset(
        {
            "sessions:read",
            "sessions:connect",
            "search:query",
            "jit:request",
            "sentinel:evaluate",
            "graph:read",
            "board:read",
        }
    ),
    "ReadOnly": frozenset(
        {
            "sessions:read",
            "graph:read",
            "board:read",
        }
    ),
}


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
        )

    try:
        claims = verify_token(token, master_key_b64=state.settings.master_key)
    except TokenError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc

    if claims.token_type == "mfa_pending":
        raise HTTPException(status_code=401, detail="TOTP step-up MFA completion required")

    return Principal(
        username=claims.sub,
        role=claims.role,
        zones=claims.zones,
        mfa_verified=claims.mfa_verified,
        authenticated=True,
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
