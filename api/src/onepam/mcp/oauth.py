"""OAuth 2.1 + S256 PKCE + Resource Indicator governance for AI agents via /koko/mcp."""

from __future__ import annotations

import base64
import hashlib

from pydantic import BaseModel, Field

from onepam.auth.tokens import issue_token, verify_token


class MCPAgentClient(BaseModel):
    """Registered external AI coding/ops agent governed as a non-human identity."""

    client_id: str
    name: str
    agent_type: str
    allowed_zones: list[str] = Field(default_factory=lambda: ["eu-prod"])
    scopes: list[str] = Field(default_factory=lambda: ["agent:access", "mcp:read"])
    require_pkce: bool = True


def _seeded_clients() -> list[MCPAgentClient]:
    return [
        MCPAgentClient(
            client_id="mcp-claude-code",
            name="Claude Code SRE Copilot",
            agent_type="claude-code",
            allowed_zones=["eu-prod", "staging"],
            scopes=["agent:access", "mcp:read", "mcp:diag"],
            require_pkce=True,
        ),
        MCPAgentClient(
            client_id="mcp-codex-cli",
            name="OpenAI Codex Migration Agent",
            agent_type="codex-cli",
            allowed_zones=["eu-prod"],
            scopes=["agent:access", "mcp:read"],
            require_pkce=True,
        ),
        MCPAgentClient(
            client_id="mcp-cursor-agent",
            name="Cursor IDE Infra Assistant",
            agent_type="cursor-agent",
            allowed_zones=["staging"],
            scopes=["agent:access", "mcp:read"],
            require_pkce=True,
        ),
    ]


class MCPOAuthManager:
    """Enforces OAuth 2.1 S256 PKCE + RFC 8707 Resource Indicators for MCP agents."""

    RESOURCE_URI = "https://airlock.eigenia.local/koko/mcp"

    def __init__(self, *, master_key_b64: str) -> None:
        self._master_key = master_key_b64
        self._clients: dict[str, MCPAgentClient] = {c.client_id: c for c in _seeded_clients()}
        self._auth_codes: dict[str, tuple[str, str, str, list[str]]] = {}

    def list_clients(self) -> list[MCPAgentClient]:
        """List registered governed MCP agent clients."""
        return list(self._clients.values())

    def register_auth_code(
        self,
        *,
        code: str,
        client_id: str,
        code_challenge: str,
        resource: str,
        scopes: list[str],
    ) -> None:
        """Issue an authorization code bound to S256 PKCE challenge and resource URI."""
        if client_id not in self._clients:
            raise KeyError(f"Unknown MCP client '{client_id}'")
        if resource != self.RESOURCE_URI:
            raise ValueError("Invalid RFC 8707 resource indicator")
        self._auth_codes[code] = (client_id, code_challenge, resource, scopes)

    def exchange_token(
        self,
        *,
        code: str,
        client_id: str,
        code_verifier: str,
        resource: str,
    ) -> dict[str, object]:
        """Verify S256 PKCE code_verifier & resource binding, then mint agent context token."""
        entry = self._auth_codes.pop(code, None)
        if entry is None:
            raise ValueError("Invalid or already consumed authorization code")
        stored_cid, expected_challenge, stored_resource, scopes = entry
        if stored_cid != client_id or stored_resource != resource:
            raise ValueError("Client ID or RFC 8707 resource mismatch")

        digest = hashlib.sha256(code_verifier.encode("ascii")).digest()
        computed_challenge = base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")
        if computed_challenge != expected_challenge:
            raise ValueError("OAuth 2.1 S256 PKCE code_verifier mismatch")

        client = self._clients[client_id]
        jwt_token = issue_token(
            subject=client_id,
            role="Operator",
            zones=client.allowed_zones,
            master_key_b64=self._master_key,
            token_type="mcp_agent",
            mfa_verified=True,
            ttl_seconds=900,
        )
        return {
            "access_token": jwt_token,
            "token_type": "Bearer",
            "expires_in": 900,
            "scope": " ".join(scopes),
            "resource": resource,
        }

    def verify_agent_token(self, token: str) -> dict[str, object]:
        """Validate an MCP agent bearer token."""
        claims = verify_token(token, master_key_b64=self._master_key)
        if claims.token_type != "mcp_agent":
            raise ValueError("Token is not an mcp_agent credential")
        return {"client_id": claims.sub, "zones": claims.zones, "role": claims.role}
