"""Built-in 6-digit phone authenticator (RFC 6238 TOTP) enrollment and replay guard."""

from __future__ import annotations

import secrets
import time

from pydantic import BaseModel

from onepam.core.crypto import (
    EnvelopeCrypto,
    generate_totp_secret,
    generate_totp_uri,
    hash_password,
    verify_password,
    verify_totp_code,
)


class TOTPEnrollmentBundle(BaseModel):
    """Generated phone authenticator enrollment package.

    Attributes:
        username: Account identifier encoded in the provisioning URI.
        issuer: Display issuer shown in Google/Microsoft Authenticator.
        otpauth_uri: Standard RFC 6238 URI encoded into the UI QR code.
        encrypted_secret: AES-256-GCM envelope-encrypted base32 TOTP secret.
        secret_masked: Partially masked secret for manual troubleshooting.
        recovery_codes: Plaintext single-use recovery codes (shown once).
        recovery_code_hashes: Argon2id hashes persisted in PostgreSQL.
    """

    username: str
    issuer: str
    otpauth_uri: str
    encrypted_secret: str
    secret_masked: str
    recovery_codes: list[str]
    recovery_code_hashes: list[str]


class ReplayGuardedTOTP:
    """Enforces 6-digit TOTP verification while preventing 30-second window code replay."""

    def __init__(self) -> None:
        """Initialize the in-memory consumed time-step cache."""
        self._consumed_steps: dict[str, int] = {}

    def enroll(
        self,
        *,
        username: str,
        crypto: EnvelopeCrypto,
        issuer: str = "Eigenia Airlock",
        recovery_count: int = 8,
    ) -> TOTPEnrollmentBundle:
        """Create a new encrypted phone authenticator secret and 8 recovery codes.

        Args:
            username: Target operator account identifier.
            crypto: Deployment ``EnvelopeCrypto`` instance.
            issuer: Authenticator app issuer label.
            recovery_count: Number of backup single-use codes to generate.

        Returns:
            TOTPEnrollmentBundle: Provisioning URI, encrypted secret, and backup codes.
        """
        secret = generate_totp_secret()
        uri = generate_totp_uri(username=username, secret=secret, issuer=issuer)
        encrypted = crypto.encrypt_secret(secret, aad=f"onepam:totp:{username}")
        codes = [
            f"{secrets.token_hex(2).upper()}-{secrets.token_hex(2).upper()}"
            for _ in range(recovery_count)
        ]
        hashes = [hash_password(code) for code in codes]
        masked = f"{secret[:4]}...{secret[-4:]}"
        return TOTPEnrollmentBundle(
            username=username,
            issuer=issuer,
            otpauth_uri=uri,
            encrypted_secret=encrypted,
            secret_masked=masked,
            recovery_codes=codes,
            recovery_code_hashes=hashes,
        )

    def verify_with_replay_guard(
        self,
        *,
        username: str,
        encrypted_secret: str,
        code: str,
        crypto: EnvelopeCrypto,
        now_ts: int | None = None,
    ) -> bool:
        """Verify a 6-digit phone authenticator code and block reuse within the same 30s step.

        Args:
            username: Username owning the secret.
            encrypted_secret: Encrypted base32 TOTP envelope.
            code: 6-digit numeric TOTP input.
            crypto: Deployment ``EnvelopeCrypto`` instance.
            now_ts: Optional UNIX timestamp override for deterministic tests.

        Returns:
            bool: ``True`` if code matches and was not already consumed in this time-step.
        """
        secret = crypto.decrypt_secret(encrypted_secret, aad=f"onepam:totp:{username}")
        effective_ts = now_ts if now_ts is not None else int(time.time())
        if not verify_totp_code(secret, code, valid_window=1, for_time=effective_ts):
            return False
        current_step = effective_ts // 30
        last_step = self._consumed_steps.get(username)
        if last_step is not None and last_step >= current_step:
            return False
        self._consumed_steps[username] = current_step
        return True

    @staticmethod
    def consume_recovery_code(
        *,
        candidate_code: str,
        stored_hashes: list[str],
    ) -> tuple[bool, list[str]]:
        """Consume a single-use backup recovery code if valid.

        Args:
            candidate_code: Backup recovery string supplied by the user.
            stored_hashes: Remaining Argon2id hashes for the account.

        Returns:
            tuple[bool, list[str]]: ``(matched, remaining_hashes)``.
        """
        cleaned = candidate_code.strip().upper()
        for idx, digest in enumerate(stored_hashes):
            if verify_password(cleaned, digest):
                remaining = stored_hashes[:idx] + stored_hashes[idx + 1 :]
                return True, remaining
        return False, stored_hashes
