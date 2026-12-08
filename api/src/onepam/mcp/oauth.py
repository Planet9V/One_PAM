"""OAuth 2.1 + S256 PKCE + Resource Indicator governance for AI agents via /koko/mcp."""

from __future__ import annotations

import base64
import hashlib
import json
from typing import Any

from pydantic import BaseModel, Field

from onepam.auth.tokens import issue_token, verify_token
from onepam.core.errors import ControlPlaneStorageError
from onepam.core.logging import get_logger

_logger = get_logger(__name__)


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

    def __init__(self, *, master_key_b64: str, strict_persistent: bool = False) -> None:
        self._master_key = master_key_b64
        self.strict_persistent = strict_persistent
        self._pool: Any | None = None
        self._clients: dict[str, MCPAgentClient] = {c.client_id: c for c in _seeded_clients()}
        self._auth_codes: dict[str, tuple[str, str, str, list[str]]] = {}

    def attach_pool(self, pool: Any | None) -> None:
        """Attach a shared PostgreSQL 18 asyncpg pool for ``pam_mcp_clients``."""
        self._pool = pool

    async def ensure_schema_and_load(self) -> None:
        """Ensure ``pam_mcp_clients`` exists, seed defaults if empty, and hydrate clients."""
        if self._pool is None:
            return
        try:
            async with self._pool.acquire() as conn:
                await conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS pam_mcp_clients (
                        client_id TEXT PRIMARY KEY,
                        name TEXT NOT NULL,
                        agent_type TEXT NOT NULL,
                        allowed_zones JSONB NOT NULL DEFAULT '["eu-prod"]'::jsonb,
                        scopes JSONB NOT NULL DEFAULT '["agent:access"]'::jsonb,
                        require_pkce BOOLEAN NOT NULL DEFAULT TRUE,
                        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
                    );
                    """
                )
                rows = await conn.fetch(
                    """
                    SELECT client_id, name, agent_type, allowed_zones, scopes, require_pkce
                    FROM pam_mcp_clients
                    ORDER BY created_at ASC, client_id ASC
                    """
                )
                if rows:
                    loaded: dict[str, MCPAgentClient] = {}
                    for row in rows:
                        zones_raw = row["allowed_zones"]
                        scopes_raw = row["scopes"]
                        client = MCPAgentClient(
                            client_id=str(row["client_id"]),
                            name=str(row["name"]),
                            agent_type=str(row["agent_type"]),
                            allowed_zones=list(
                                json.loads(zones_raw)
                                if isinstance(zones_raw, str)
                                else zones_raw
                            ),
                            scopes=list(
                                json.loads(scopes_raw)
                                if isinstance(scopes_raw, str)
                                else scopes_raw
                            ),
                            require_pkce=bool(row["require_pkce"]),
                        )
                        loaded[client.client_id] = client
                    self._clients = loaded
                else:
                    for client in self._clients.values():
                        await conn.execute(
                            """
                            INSERT INTO pam_mcp_clients (
                                client_id, name, agent_type, allowed_zones, scopes, require_pkce
                            ) VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6)
                            ON CONFLICT (client_id) DO NOTHING
                            """,
                            client.client_id,
                            client.name,
                            client.agent_type,
                            json.dumps(client.allowed_zones),
                            json.dumps(client.scopes),
                            client.require_pkce,
                        )
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-api] MCPOAuthManager PG18 load fallback: {exc}")
            if self.strict_persistent:
                raise ControlPlaneStorageError(
                    subsystem="mcp_oauth",
                    operation="ensure_schema_and_load",
                    cause=str(exc),
                ) from exc

    async def upsert_client(self, client: MCPAgentClient) -> MCPAgentClient:
        """Register or update a governed MCP agent client and persist to PostgreSQL 18."""
        self._clients[client.client_id] = client
        if self._pool is not None:
            async with self._pool.acquire() as conn:
                await conn.execute(
                    """
                    INSERT INTO pam_mcp_clients (
                        client_id, name, agent_type, allowed_zones, scopes, require_pkce
                    ) VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6)
                    ON CONFLICT (client_id) DO UPDATE SET
                        name = EXCLUDED.name,
                        agent_type = EXCLUDED.agent_type,
                        allowed_zones = EXCLUDED.allowed_zones,
                        scopes = EXCLUDED.scopes,
                        require_pkce = EXCLUDED.require_pkce
                    """,
                    client.client_id,
                    client.name,
                    client.agent_type,
                    json.dumps(client.allowed_zones),
                    json.dumps(client.scopes),
                    client.require_pkce,
                )
        return client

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
