"""OAuth 2.1 S256 PKCE discovery and /koko/mcp AI Agent PAM endpoints."""

from __future__ import annotations

import secrets

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from onepam.auth.rbac import require_permission
from onepam.core.state import StateDep
from onepam.mcp.oauth import MCPAgentClient
from onepam.sentinel.deobfuscator import evaluate_tier1a

router = APIRouter(tags=["mcp-agent-pam"])


class MCPAuthorizeIn(BaseModel):
    """Issue OAuth 2.1 authorization code bound to S256 PKCE and RFC 8707 resource."""

    client_id: str
    code_challenge: str = Field(min_length=20)
    resource: str
    scopes: list[str] = Field(default_factory=lambda: ["agent:access", "mcp:read"])


class MCPTokenIn(BaseModel):
    """Exchange PKCE verifier + auth code for a scoped MCP agent bearer token."""

    code: str
    client_id: str
    code_verifier: str
    resource: str


class MCPExecuteCheckIn(BaseModel):
    """Pre-flight Sentinel & zone-permission evaluation for an MCP AI agent call."""

    access_token: str
    command: str
    zone: str = "eu-prod"


@router.get("/.well-known/oauth-authorization-server")
async def oauth_authorization_server_metadata(state: StateDep) -> dict[str, object]:
    """Expose RFC 8414 OAuth 2.1 metadata for external MCP clients (Claude/Codex/Cursor)."""
    return {
        "issuer": state.settings.brand_name,
        "resource": state.mcp_oauth.RESOURCE_URI,
        "code_challenge_methods_supported": ["S256"],
        "grant_types_supported": ["authorization_code"],
        "scopes_supported": ["agent:access", "mcp:read", "mcp:diag"],
    }


@router.get(
    "/api/v1/mcp/clients",
    response_model=list[MCPAgentClient],
    dependencies=[Depends(require_permission("mcp:manage"))],
)
async def list_mcp_clients(state: StateDep) -> list[MCPAgentClient]:
    """List governed AI agent OAuth 2.1 clients."""
    return state.mcp_oauth.list_clients()


@router.post(
    "/api/v1/mcp/authorize",
    dependencies=[Depends(require_permission("mcp:manage"))],
)
async def authorize_mcp_agent(payload: MCPAuthorizeIn, state: StateDep) -> dict[str, str]:
    """Issue a short-lived authorization code for a governed MCP client."""
    code = f"mcpa_{secrets.token_urlsafe(12)}"
    try:
        state.mcp_oauth.register_auth_code(
            code=code,
            client_id=payload.client_id,
            code_challenge=payload.code_challenge,
            resource=payload.resource,
            scopes=payload.scopes,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"code": code, "resource": payload.resource}


@router.post("/api/v1/mcp/token")
async def exchange_mcp_token(payload: MCPTokenIn, state: StateDep) -> dict[str, object]:
    """Exchange S256 PKCE code verifier for a scoped MCP agent token."""
    try:
        return state.mcp_oauth.exchange_token(
            code=payload.code,
            client_id=payload.client_id,
            code_verifier=payload.code_verifier,
            resource=payload.resource,
        )
    except ValueError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc


@router.post(
    "/api/v1/mcp/execute-check",
    dependencies=[Depends(require_permission("mcp:manage"))],
)
async def check_mcp_agent_command(
    payload: MCPExecuteCheckIn,
    state: StateDep,
) -> dict[str, object]:
    """Enforce zone scope, Active Sentinel evaluation, and audit logging on MCP agent actions."""
    try:
        claims = state.mcp_oauth.verify_agent_token(payload.access_token)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=401, detail=f"Invalid MCP agent token: {exc}") from exc

    allowed_zones = claims["zones"]
    if "*" not in allowed_zones and payload.zone not in allowed_zones:
        raise HTTPException(
            status_code=403,
            detail=f"MCP client '{claims['client_id']}' not permitted in zone '{payload.zone}'",
        )

    assessment, _, _ = evaluate_tier1a(payload.command, zone=payload.zone)
    await state.audit_service.record_event(
        event_category="mcp_agent",
        actor=str(claims["client_id"]),
        zone=payload.zone,
        action=assessment.recommended_action,
        target="/koko/mcp",
        payload={"command": payload.command[:200], "risk_score": assessment.risk_score},
    )
    return {
        "client_id": claims["client_id"],
        "allowed": assessment.recommended_action != "AUTO_KILL",
        "risk_score": assessment.risk_score,
        "recommended_action": assessment.recommended_action,
        "mitre_tactics": assessment.mitre_tactics,
    }
