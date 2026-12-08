"""Built-in 6-digit phone authenticator (RFC 6238 TOTP) enrollment and replay guard."""

from __future__ import annotations

import hmac
import secrets
import time
from typing import Any

import pyotp
import redis.asyncio as aioredis
from pydantic import BaseModel

from onepam.core.crypto import (
    EnvelopeCrypto,
    generate_totp_secret,
    generate_totp_uri,
    hash_password,
    verify_password,
    verify_totp_code,
)
from onepam.core.errors import ControlPlaneStorageError
from onepam.core.logging import get_logger

_logger = get_logger(__name__)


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

    _TOTP_STEP_TTL_SECONDS = 90

    def __init__(self, *, strict_persistent: bool = False) -> None:
        """Initialize in-memory, Redis, and PostgreSQL 18 replay-guard state."""
        self.strict_persistent = strict_persistent
        self._consumed_steps: dict[str, int] = {}
        self._pool: Any | None = None
        self._redis_url: str = ""
        self._schema_ensured: bool = False

    def attach_pool(self, pool: Any | None) -> None:
        """Attach a PostgreSQL 18 asyncpg pool for durable TOTP replay protection."""
        self._pool = pool
        self._schema_ensured = False

    def attach_redis(self, redis_url: str | None) -> None:
        """Attach a Valkey/Redis URL for atomic cross-replica TOTP step locking."""
        self._redis_url = (redis_url or "").strip()

    async def ensure_schema(self) -> None:
        """Create ``pam_totp_consumed_steps`` table if a PostgreSQL pool is attached."""
        if self._pool is None:
            return
        async with self._pool.acquire() as conn:
            await conn.execute(
                """
                CREATE TABLE IF NOT EXISTS pam_totp_consumed_steps (
                    username TEXT NOT NULL,
                    time_step BIGINT NOT NULL,
                    consumed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                    PRIMARY KEY (username, time_step)
                );
                """
            )
        self._schema_ensured = True

    @staticmethod
    def _find_matched_step(secret: str, code: str, effective_ts: int) -> int | None:
        """Validate a 6-digit TOTP code and return the matching 30-second step index."""
        cleaned = code.strip().replace(" ", "")
        if not verify_totp_code(secret, cleaned, valid_window=1, for_time=effective_ts):
            return None
        totp = pyotp.TOTP(secret)
        base_step = effective_ts // 30
        for offset in (0, -1, 1):
            candidate_step = base_step + offset
            if candidate_step >= 0 and hmac.compare_digest(
                totp.at(candidate_step * 30), cleaned
            ):
                return candidate_step
        return base_step

    async def _claim_redis_step(self, username: str, step: int) -> bool | None:
        """Attempt atomic Redis SETNX claim; returns None if Redis is unavailable."""
        if not self._redis_url:
            return None
        client = None
        try:
            client = aioredis.from_url(
                self._redis_url,
                socket_connect_timeout=1.0,
                socket_timeout=1.0,
            )
            key = f"airlock:totp_step:{username}:{step}"
            claimed = await client.set(key, "1", ex=self._TOTP_STEP_TTL_SECONDS, nx=True)
            return bool(claimed)
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-api] TOTP Redis replay-guard fallback: {exc}")
            return None
        finally:
            if client is not None:
                await client.aclose()

    async def _claim_pg_step(self, username: str, step: int) -> bool | None:
        """Attempt atomic PostgreSQL step claim; returns None if DB is unavailable."""
        if self._pool is None:
            return None
        try:
            if not self._schema_ensured:
                await self.ensure_schema()
            async with self._pool.acquire() as conn:
                row = await conn.fetchrow(
                    """
                    INSERT INTO pam_totp_consumed_steps (username, time_step)
                    VALUES ($1, $2)
                    ON CONFLICT (username, time_step) DO NOTHING
                    RETURNING time_step
                    """,
                    username,
                    step,
                )
            return row is not None
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-api] TOTP PG18 replay-guard fallback: {exc}")
            return None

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
        matched_step = self._find_matched_step(secret, code, effective_ts)
        if matched_step is None:
            return False
        last_step = self._consumed_steps.get(username)
        if last_step is not None and last_step >= matched_step:
            return False
        self._consumed_steps[username] = matched_step
        return True

    async def verify_with_replay_guard_async(
        self,
        *,
        username: str,
        encrypted_secret: str,
        code: str,
        crypto: EnvelopeCrypto,
        now_ts: int | None = None,
    ) -> bool:
        """Verify 6-digit TOTP code and enforce replay guard across Redis and PG18.

        Args:
            username: Username owning the secret.
            encrypted_secret: Encrypted base32 TOTP envelope.
            code: 6-digit numeric TOTP input.
            crypto: Deployment ``EnvelopeCrypto`` instance.
            now_ts: Optional UNIX timestamp override for deterministic tests.

        Returns:
            bool: ``True`` when valid and atomically claimed across active backends.
        """
        secret = crypto.decrypt_secret(encrypted_secret, aad=f"onepam:totp:{username}")
        effective_ts = now_ts if now_ts is not None else int(time.time())
        matched_step = self._find_matched_step(secret, code, effective_ts)
        if matched_step is None:
            return False

        last_step = self._consumed_steps.get(username)
        if last_step is not None and last_step >= matched_step:
            return False

        redis_claimed = await self._claim_redis_step(username, matched_step)
        if redis_claimed is False:
            return False

        pg_claimed = await self._claim_pg_step(username, matched_step)
        if pg_claimed is False:
            return False

        if self.strict_persistent and redis_claimed is None and pg_claimed is None:
            raise ControlPlaneStorageError(
                subsystem="totp_replay",
                operation="claim_step",
                cause="Neither Redis nor PostgreSQL replay guard available",
            )

        self._consumed_steps[username] = matched_step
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
