"""Live OIDC S256 PKCE token exchange and JWKS signature verification via ``authlib``."""

from __future__ import annotations

import sys
from dataclasses import dataclass
from typing import Any

import httpx
from authlib.jose import JsonWebKey, jwt

from onepam.auth.connectors import AuthProviderConfig
from onepam.core.retry import async_retry


@dataclass(frozen=True, slots=True)
class OIDCCallbackResult:
    """Verified OIDC identity claims mapped to a single-tenant Airlock role."""

    username: str
    role: str
    email: str
    groups: list[str]


class LiveOIDCAuthenticator:
    """Exchanges OIDC authorization codes with PKCE and validates ``id_token`` via JWKS."""

    def __init__(self, config: AuthProviderConfig, *, redirect_uri: str) -> None:
        self.config = config
        self.redirect_uri = redirect_uri

    def _map_role(self, groups: list[str]) -> str:
        priority = ("SystemAdmin", "SecurityAuditor", "Approver", "Operator", "ReadOnly")
        matched: set[str] = set()
        for grp in groups:
            for pattern, role in self.config.group_role_map.items():
                if pattern.lower() in grp.lower():
                    matched.add(role)
        for role in priority:
            if role in matched:
                return role
        return "Operator"

    async def exchange_and_verify(
        self,
        *,
        code: str,
        code_verifier: str,
        token_endpoint: str | None = None,
        jwks_uri: str | None = None,
        client_secret: str = "",
    ) -> OIDCCallbackResult:
        """Exchange authorization code + PKCE verifier, fetch JWKS, and verify ``id_token``."""
        base = self.config.endpoint.rstrip("/")
        if not token_endpoint or not jwks_uri:
            disc_url = f"{base}/.well-known/openid-configuration"

            async def _discover() -> dict[str, Any]:
                async with httpx.AsyncClient(
                    timeout=8.0, verify=self.config.verify_ssl
                ) as client:
                    resp = await client.get(disc_url)
                    resp.raise_for_status()
                    return dict(resp.json())

            disc = await async_retry(_discover, max_attempts=3, operation_name="oidc_metadata")
            token_endpoint = token_endpoint or str(disc["token_endpoint"])
            jwks_uri = jwks_uri or str(disc["jwks_uri"])

        form_data = {
            "grant_type": "authorization_code",
            "code": code,
            "redirect_uri": self.redirect_uri,
            "client_id": self.config.client_id,
            "code_verifier": code_verifier,
        }
        if client_secret:
            form_data["client_secret"] = client_secret

        async def _token_call() -> dict[str, Any]:
            async with httpx.AsyncClient(timeout=8.0, verify=self.config.verify_ssl) as client:
                resp = await client.post(token_endpoint, data=form_data)
                resp.raise_for_status()
                return dict(resp.json())

        async def _jwks_call() -> dict[str, Any]:
            async with httpx.AsyncClient(timeout=8.0, verify=self.config.verify_ssl) as client:
                resp = await client.get(jwks_uri)
                resp.raise_for_status()
                return dict(resp.json())

        try:
            token_payload = await async_retry(
                _token_call, max_attempts=3, operation_name="oidc_token_exchange"
            )
            jwks_payload = await async_retry(
                _jwks_call, max_attempts=3, operation_name="oidc_jwks"
            )
        except Exception as exc:  # noqa: BLE001
            print(f"[onepam-api] OIDC callback HTTP failure: {exc}", file=sys.stderr)
            raise

        id_token = str(token_payload.get("id_token", ""))
        if not id_token:
            raise ValueError("OIDC token response missing id_token")

        key_set = JsonWebKey.import_key_set(jwks_payload)
        claims = jwt.decode(id_token, key_set)
        claims.validate()

        username = str(
            claims.get("preferred_username") or claims.get("email") or claims.get("sub") or ""
        )
        if not username:
            raise ValueError("OIDC id_token missing subject claim")
        groups = [str(g) for g in (claims.get("groups") or [])]
        return OIDCCallbackResult(
            username=username,
            role=self._map_role(groups),
            email=str(claims.get("email") or ""),
            groups=groups,
        )
