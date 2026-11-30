"""HMAC-SHA256 signed JWT-compatible session and agent token helpers."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time
from typing import Literal

from pydantic import BaseModel

TokenType = Literal["access", "mfa_pending", "mcp_agent"]


class TokenError(Exception):
    """Raised when a bearer token is malformed, expired, or has an invalid signature."""


class TokenPayload(BaseModel):
    """Verified token claims payload.

    Attributes:
        sub: Username or service subject identifier.
        role: Assigned single-tenant RBAC role.
        token_type: Scope category (``access``, ``mfa_pending``, ``mcp_agent``).
        zones: Optional list of permitted infrastructure zones.
        mfa_verified: Whether second-factor verification completed.
        iat: Issued-at UNIX timestamp (seconds).
        exp: Expiration UNIX timestamp (seconds).
    """

    sub: str
    role: str
    token_type: TokenType = "access"
    zones: list[str] = []
    mfa_verified: bool = True
    iat: int
    exp: int


def _b64url_encode(raw: bytes) -> str:
    """Encode bytes as unpadded URL-safe base64."""
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(segment: str) -> bytes:
    """Decode unpadded URL-safe base64 segment."""
    pad = "=" * (-len(segment) % 4)
    return base64.urlsafe_b64decode((segment + pad).encode("ascii"))


def _derive_hmac_key(master_key_b64: str) -> bytes:
    """Derive a domain-separated HMAC-SHA256 signing key from the master key."""
    return hashlib.sha256(f"onepam:jwt:v1:{master_key_b64}".encode()).digest()


def issue_token(
    *,
    subject: str,
    role: str,
    master_key_b64: str,
    token_type: TokenType = "access",
    zones: list[str] | None = None,
    mfa_verified: bool = True,
    ttl_seconds: int = 3600,
) -> str:
    """Issue an HMAC-SHA256 signed session or agent token.

    Args:
        subject: Authenticated username or client ID.
        role: Single-tenant RBAC role name.
        master_key_b64: Master key used to derive the signing key.
        token_type: Token purpose category.
        zones: Optional allowed asset zones.
        mfa_verified: Whether MFA verification succeeded.
        ttl_seconds: Lifetime in seconds.

    Returns:
        str: Compact JWT-formatted token string.
    """
    now = int(time.time())
    header_json = json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode()
    header = _b64url_encode(header_json)
    payload_model = TokenPayload(
        sub=subject,
        role=role,
        token_type=token_type,
        zones=zones or ["*"],
        mfa_verified=mfa_verified,
        iat=now,
        exp=now + ttl_seconds,
    )
    body = _b64url_encode(payload_model.model_dump_json().encode("utf-8"))
    signing_input = f"{header}.{body}".encode("ascii")
    sig = hmac.new(_derive_hmac_key(master_key_b64), signing_input, hashlib.sha256).digest()
    return f"{header}.{body}.{_b64url_encode(sig)}"


def verify_token(token: str, *, master_key_b64: str) -> TokenPayload:
    """Verify signature and expiration of an Airlock bearer token.

    Args:
        token: Compact JWT token string.
        master_key_b64: Deployment master key.

    Returns:
        TokenPayload: Validated token claims.

    Raises:
        TokenError: If token structure, signature, or expiry check fails.
    """
    parts = token.split(".")
    if len(parts) != 3:
        raise TokenError("Malformed bearer token")
    header_b64, body_b64, sig_b64 = parts
    signing_input = f"{header_b64}.{body_b64}".encode("ascii")
    expected = hmac.new(_derive_hmac_key(master_key_b64), signing_input, hashlib.sha256).digest()
    try:
        actual = _b64url_decode(sig_b64)
        if not hmac.compare_digest(expected, actual):
            raise TokenError("Invalid token signature")
        payload = TokenPayload.model_validate_json(_b64url_decode(body_b64).decode("utf-8"))
    except TokenError:
        raise
    except Exception as exc:  # noqa: BLE001
        raise TokenError("Invalid token payload") from exc

    if payload.exp < int(time.time()):
        raise TokenError("Token expired")
    return payload
