"""FIDO2 / WebAuthn Passkey challenge, cryptographic signature, and clone-guard primitives."""

from __future__ import annotations

import base64
import hashlib
import json
import os
import time
from typing import Any

from fido2 import cbor
from fido2.cose import CoseKey
from fido2.webauthn import AuthenticatorData, CollectedClientData
from pydantic import BaseModel, Field


def _b64url_decode(val: str) -> bytes:
    pad = "=" * (-len(val) % 4)
    return base64.urlsafe_b64decode(val + pad)


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


class PasskeyChallenge(BaseModel):
    """WebAuthn challenge returned to ``@simplewebauthn/browser``."""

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
    cose_key_b64: str = Field(default="")


class PasskeyAssertionIn(BaseModel):
    """Client WebAuthn FIDO2 assertion payload for cryptographic passwordless login."""

    username: str
    credential_id: str
    client_data_json_b64: str
    authenticator_data_b64: str
    signature_b64: str


class PasskeyCredentialOut(BaseModel):
    """Registered WebAuthn Passkey metadata stored in PostgreSQL."""

    id: str
    username: str
    credential_id: str
    device_label: str
    sign_count: int
    created_at: str


class PasskeyManager:
    """Manages short-lived WebAuthn challenges, FIDO2 signature checks, and origin binding."""

    def __init__(self, *, rp_id: str = "localhost", allowed_origins: list[str] | None = None):
        """Initialize Passkey challenge manager."""
        self.rp_id = rp_id
        self.allowed_origins = set(
            allowed_origins or ["http://localhost:4600", "http://127.0.0.1:4600"]
        )
        self._challenges: dict[str, PasskeyChallenge] = {}

    def issue_challenge(self, username: str, ttl_seconds: int = 300) -> PasskeyChallenge:
        """Issue and remember a fresh 32-byte WebAuthn challenge for a user."""
        raw = os.urandom(32)
        challenge = PasskeyChallenge(
            challenge_b64url=_b64url_encode(raw),
            rp_id=self.rp_id,
            username=username,
            expires_at=int(time.time()) + ttl_seconds,
        )
        self._challenges[username] = challenge
        return challenge

    def verify_client_data(self, payload: PasskeyRegistrationIn) -> dict[str, Any]:
        """Validate WebAuthn ``clientDataJSON`` challenge match, type, and origin."""
        expected = self._challenges.get(payload.username)
        if expected is None or expected.expires_at < int(time.time()):
            raise ValueError("Passkey challenge missing or expired")

        client_data = json.loads(_b64url_decode(payload.client_data_json_b64).decode("utf-8"))
        if client_data.get("challenge") != expected.challenge_b64url:
            raise ValueError("Passkey challenge mismatch")
        if client_data.get("type") not in ("webauthn.create", "webauthn.get"):
            raise ValueError("Unsupported WebAuthn ceremony type")
        origin = str(client_data.get("origin", ""))
        if origin not in self.allowed_origins:
            raise ValueError(f"Untrusted Passkey origin '{origin}'")

        self._challenges.pop(payload.username, None)
        return client_data

    def verify_fido2_assertion(
        self,
        *,
        payload: PasskeyAssertionIn,
        cose_key_b64: str,
        previous_sign_count: int,
    ) -> int:
        """Cryptographically verify a FIDO2/WebAuthn assertion using ``fido2`` & update counter.

        Returns the new monotonic ``sign_count`` and rejects cloned authenticators.
        """
        expected = self._challenges.get(payload.username)
        if expected is None or expected.expires_at < int(time.time()):
            raise ValueError("Passkey assertion challenge missing or expired")

        client_bytes = _b64url_decode(payload.client_data_json_b64)
        collected = CollectedClientData(client_bytes)
        if collected.type != "webauthn.get":
            raise ValueError("Invalid WebAuthn assertion type")
        if _b64url_encode(collected.challenge) != expected.challenge_b64url:
            raise ValueError("Passkey assertion challenge mismatch")
        if collected.origin not in self.allowed_origins:
            raise ValueError(f"Untrusted Passkey assertion origin '{collected.origin}'")

        auth_data = AuthenticatorData(_b64url_decode(payload.authenticator_data_b64))
        expected_rp_hash = hashlib.sha256(self.rp_id.encode("utf-8")).digest()
        if auth_data.rp_id_hash != expected_rp_hash:
            raise ValueError("Passkey RP ID hash mismatch")
        if not auth_data.is_user_present():
            raise ValueError("WebAuthn User Presence flag missing")

        raw_cose = _b64url_decode(cose_key_b64)
        cose_map = cbor.decode(raw_cose)
        cose_key = CoseKey.parse(cose_map)
        signature = _b64url_decode(payload.signature_b64)
        signed_data = bytes(auth_data) + collected.hash
        cose_key.verify(signed_data, signature)

        if previous_sign_count > 0 and auth_data.counter <= previous_sign_count:
            raise ValueError("Passkey cloned authenticator detected (sign_count did not increment)")

        self._challenges.pop(payload.username, None)
        return int(auth_data.counter)
