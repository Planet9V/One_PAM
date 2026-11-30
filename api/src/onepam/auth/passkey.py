"""FIDO2 / WebAuthn Passkey challenge and credential registration primitives."""

from __future__ import annotations

import base64
import json
import os
import time
from typing import Any

from pydantic import BaseModel, Field


class PasskeyChallenge(BaseModel):
    """WebAuthn challenge returned to ``@simplewebauthn/browser``.

    Attributes:
        challenge_b64url: Random 32-byte URL-safe base64 challenge.
        rp_id: Relying Party hostname bound to browser origin.
        rp_name: Display name shown during Passkey biometric prompt.
        username: Account registering or authenticating.
        expires_at: UNIX timestamp when the challenge expires.
    """

    challenge_b64url: str
    rp_id: str
    rp_name: str = "Eigenia Airlock"
    username: str
    expires_at: int


class PasskeyRegistrationIn(BaseModel):
    """Client WebAuthn registration payload."""

    username: str
    credential_id: str = Field(min_length=8)
    client_data_json_b64: str
    public_key_pem: str = Field(default="webauthn-es256-registered")
    device_label: str = Field(default="Hardware / Platform Passkey", max_length=80)


class PasskeyCredentialOut(BaseModel):
    """Registered WebAuthn Passkey metadata stored in PostgreSQL."""

    id: str
    username: str
    credential_id: str
    device_label: str
    sign_count: int
    created_at: str


class PasskeyManager:
    """Manages short-lived WebAuthn challenges and origin/challenge validation."""

    def __init__(self, *, rp_id: str = "localhost", allowed_origins: list[str] | None = None):
        """Initialize Passkey challenge manager.

        Args:
            rp_id: Expected Relying Party identifier.
            allowed_origins: Explicit WebAuthn browser origins allowed to assert credentials.
        """
        self.rp_id = rp_id
        self.allowed_origins = set(
            allowed_origins or ["http://localhost:4600", "http://127.0.0.1:4600"]
        )
        self._challenges: dict[str, PasskeyChallenge] = {}

    def issue_challenge(self, username: str, ttl_seconds: int = 300) -> PasskeyChallenge:
        """Issue and remember a fresh 32-byte WebAuthn challenge for a user."""
        raw = os.urandom(32)
        challenge_b64 = base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")
        challenge = PasskeyChallenge(
            challenge_b64url=challenge_b64,
            rp_id=self.rp_id,
            username=username,
            expires_at=int(time.time()) + ttl_seconds,
        )
        self._challenges[username] = challenge
        return challenge

    def verify_client_data(self, payload: PasskeyRegistrationIn) -> dict[str, Any]:
        """Validate WebAuthn ``clientDataJSON`` challenge match, type, and origin.

        Args:
            payload: Submitted browser Passkey registration payload.

        Returns:
            dict[str, Any]: Parsed ``clientDataJSON`` dictionary.

        Raises:
            ValueError: If challenge is missing, expired, mismatched, or origin is untrusted.
        """
        expected = self._challenges.get(payload.username)
        if expected is None or expected.expires_at < int(time.time()):
            raise ValueError("Passkey challenge missing or expired")

        pad = "=" * (-len(payload.client_data_json_b64) % 4)
        decoded = base64.urlsafe_b64decode(payload.client_data_json_b64 + pad).decode("utf-8")
        client_data = json.loads(decoded)

        if client_data.get("challenge") != expected.challenge_b64url:
            raise ValueError("Passkey challenge mismatch")
        if client_data.get("type") not in ("webauthn.create", "webauthn.get"):
            raise ValueError("Unsupported WebAuthn ceremony type")
        origin = str(client_data.get("origin", ""))
        if origin not in self.allowed_origins:
            raise ValueError(f"Untrusted Passkey origin '{origin}'")

        self._challenges.pop(payload.username, None)
        return client_data
