"""Live OIDC S256 PKCE token exchange and JWKS signature verification via ``joserfc``."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import httpx
from joserfc import jwt
from joserfc.jwk import KeySet

from onepam.auth.connectors import AuthProviderConfig
from onepam.core.logging import get_logger
from onepam.core.retry import async_retry

_logger = get_logger(__name__)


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
        priority = (
            "SystemAdmin",
            "SecurityAuditor",
            "Approver",
            "Dispatcher",
            "TechSupport",
            "Executive",
            "Operator",
            "ReadOnly",
        )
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
        """Exchange authorization code + PKCE verifier, fetch JWKS, and verify ``id_token``.

        Resolves endpoints from pinned provider configuration or OIDC discovery and strictly
        validates ``iss`` and ``aud`` claims against the configured provider.
        """
        base = self.config.endpoint.rstrip("/")
        resolved_token_endpoint = (token_endpoint or self.config.token_endpoint).strip()
        resolved_jwks_uri = (jwks_uri or self.config.jwks_uri).strip()
        discovered_issuer = ""

        if not resolved_token_endpoint or not resolved_jwks_uri:
            disc_url = f"{base}/.well-known/openid-configuration"

            async def _discover() -> dict[str, Any]:
                async with httpx.AsyncClient(
                    timeout=8.0, verify=self.config.verify_ssl
                ) as client:
                    resp = await client.get(disc_url)
                    resp.raise_for_status()
                    return dict(resp.json())

            disc = await async_retry(_discover, max_attempts=3, operation_name="oidc_metadata")
            resolved_token_endpoint = resolved_token_endpoint or str(disc["token_endpoint"])
            resolved_jwks_uri = resolved_jwks_uri or str(disc["jwks_uri"])
            discovered_issuer = str(disc.get("issuer") or "")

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
                resp = await client.post(resolved_token_endpoint, data=form_data)
                resp.raise_for_status()
                return dict(resp.json())

        async def _jwks_call() -> dict[str, Any]:
            async with httpx.AsyncClient(timeout=8.0, verify=self.config.verify_ssl) as client:
                resp = await client.get(resolved_jwks_uri)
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
            _logger.warning(f"[onepam-api] OIDC callback HTTP failure: {exc}")
            raise

        id_token = str(token_payload.get("id_token", ""))
        if not id_token:
            raise ValueError("OIDC token response missing id_token")

        key_set = KeySet.import_key_set(jwks_payload)
        decoded = jwt.decode(id_token, key_set)
        jwt.JWTClaimsRegistry().validate(decoded.claims)
        claims = decoded.claims

        expected_issuer = (
            self.config.issuer.strip() or discovered_issuer.strip() or self.config.endpoint.strip()
        )
        token_issuer = str(claims.get("iss") or "").strip()
        if not expected_issuer or token_issuer != expected_issuer:
            raise ValueError(
                f"OIDC id_token issuer '{token_issuer}' does not match '{expected_issuer}'"
            )

        expected_client_id = self.config.client_id.strip()
        if not expected_client_id:
            raise ValueError("OIDC provider missing configured client_id")
        raw_aud = claims.get("aud")
        if isinstance(raw_aud, str):
            audiences = [raw_aud]
        elif isinstance(raw_aud, list):
            audiences = [str(item) for item in raw_aud]
        else:
            audiences = []
        if expected_client_id not in audiences:
            raise ValueError(
                f"OIDC id_token audience {audiences!r} does not contain '{expected_client_id}'"
            )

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
