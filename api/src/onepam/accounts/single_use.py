"""Four single-use / zero-standing-privilege credential & session brokering modes."""

from __future__ import annotations

import hmac
import json
import secrets
import time
from datetime import UTC, datetime
from typing import Any, Literal

import asyncpg
import redis.asyncio as aioredis
from pydantic import BaseModel, Field

from onepam.accounts.vault import SSHCAIssuer, VaultAccountStore
from onepam.core.logging import get_logger

_logger = get_logger(__name__)

SingleUseMode = Literal[
    "connection_token",
    "break_glass_rotate",
    "ephemeral_ssh_ca",
    "guest_share_link",
]


class SingleUseIssueIn(BaseModel):
    """Request payload issuing one of the 4 Airlock single-use mechanisms."""

    username: str = Field(default="admin", min_length=1, max_length=64)
    asset_id: str
    account_id: str
    protocol: str = "SSH/SFTP"
    mode: SingleUseMode = "connection_token"
    ttl_seconds: int = Field(default=120, ge=30, le=3600)


class SingleUseTokenOut(BaseModel):
    """Issued ephemeral connection token, SSH one-time password, or SSH CA payload."""

    token_id: str
    one_time_ssh_password: str
    mode: SingleUseMode
    username: str
    asset_id: str
    account_id: str
    protocol: str
    expires_at: int
    consumed: bool = False
    ephemeral_cert: dict[str, object] | None = None


class GuestShareOut(BaseModel):
    """Single-use audited guest / vendor support share link."""

    share_id: str
    session_id: str
    host_username: str
    vendor_email: str
    verification_code: str
    expires_at: int
    consumed: bool = False
    revoked: bool = False
    ticket_ref: str = ""
    bundled_assets: list[dict[str, Any]] = Field(default_factory=list)
    sentinel_mode: str = "soft_freeze"


class SingleUseAccessManager:
    """Manages atomic 1-use ConnectionTokens, Break-Glass rotation, SSH CA, and Vendor links."""

    def __init__(
        self,
        *,
        vault_store: VaultAccountStore,
        ssh_ca: SSHCAIssuer,
        redis_url: str = "",
    ) -> None:
        self.vault_store = vault_store
        self.ssh_ca = ssh_ca
        self.redis_url = redis_url
        self._pool: asyncpg.Pool | None = None
        self._tokens: dict[str, SingleUseTokenOut] = {}
        self._shares: dict[str, GuestShareOut] = {}

    def attach_pool(self, pool: asyncpg.Pool | None) -> None:
        """Attach shared PostgreSQL connection pool for durable single-use tracking."""
        self._pool = pool

    async def ensure_schema_and_load(self) -> None:
        """Create ``pam_single_use_tokens`` table if needed and hydrate recent tokens."""
        if self._pool is None:
            return
        async with self._pool.acquire() as conn:
            await conn.execute(
                """
                CREATE TABLE IF NOT EXISTS pam_single_use_tokens (
                    token_id TEXT PRIMARY KEY,
                    asset_id TEXT NOT NULL,
                    account_id TEXT NOT NULL,
                    principal TEXT NOT NULL,
                    mode TEXT NOT NULL,
                    consumed BOOLEAN NOT NULL DEFAULT FALSE,
                    expires_at TIMESTAMPTZ NOT NULL,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
                );
                """
            )
            rows = await conn.fetch(
                """
                SELECT token_id, asset_id, account_id, principal, mode, consumed, expires_at
                FROM pam_single_use_tokens
                WHERE expires_at > now() - interval '1 day'
                ORDER BY created_at DESC
                LIMIT 500
                """
            )
            await conn.execute(
                """
                CREATE TABLE IF NOT EXISTS pam_guest_shares (
                    share_id TEXT PRIMARY KEY,
                    session_id TEXT NOT NULL,
                    host_username TEXT NOT NULL DEFAULT 'admin',
                    vendor_email TEXT NOT NULL,
                    verification_code TEXT NOT NULL,
                    expires_at BIGINT NOT NULL,
                    consumed BOOLEAN NOT NULL DEFAULT FALSE,
                    revoked BOOLEAN NOT NULL DEFAULT FALSE,
                    ticket_ref TEXT NOT NULL DEFAULT '',
                    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
                );
                """
            )
            await conn.execute(
                """
                ALTER TABLE pam_guest_shares
                ADD COLUMN IF NOT EXISTS ticket_ref TEXT NOT NULL DEFAULT '',
                ADD COLUMN IF NOT EXISTS bundled_assets JSONB NOT NULL DEFAULT '[]'::jsonb,
                ADD COLUMN IF NOT EXISTS sentinel_mode TEXT NOT NULL DEFAULT 'soft_freeze';
                """
            )
            share_rows = await conn.fetch(
                """
                SELECT share_id, session_id, host_username, vendor_email,
                       verification_code, expires_at, consumed, revoked, ticket_ref,
                       bundled_assets, sentinel_mode
                FROM pam_guest_shares
                ORDER BY created_at DESC
                LIMIT 500
                """
            )
        for srow in share_rows:
            srow_ticket = (
                str(srow["ticket_ref"])
                if "ticket_ref" in srow and srow["ticket_ref"] is not None
                else ""
            )
            raw_bundled = srow["bundled_assets"] if "bundled_assets" in srow else []
            bundled_list = (
                json.loads(raw_bundled)
                if isinstance(raw_bundled, str)
                else list(raw_bundled or [])
            )
            srow_sentinel = (
                str(srow["sentinel_mode"])
                if "sentinel_mode" in srow and srow["sentinel_mode"]
                else "soft_freeze"
            )
            gshare = GuestShareOut(
                share_id=str(srow["share_id"]),
                session_id=str(srow["session_id"]),
                host_username=str(srow["host_username"]),
                vendor_email=str(srow["vendor_email"]),
                verification_code=str(srow["verification_code"]),
                expires_at=int(srow["expires_at"]),
                consumed=bool(srow["consumed"]),
                revoked=bool(srow["revoked"]),
                ticket_ref=srow_ticket,
                bundled_assets=bundled_list,
                sentinel_mode=srow_sentinel,
            )
            self._shares[gshare.share_id] = gshare
        for row in rows:
            tok = SingleUseTokenOut(
                token_id=row["token_id"],
                one_time_ssh_password=f"AL-{row['token_id']}",
                mode=row["mode"],
                username=row["principal"],
                asset_id=row["asset_id"],
                account_id=row["account_id"],
                protocol="SSH/SFTP",
                expires_at=int(row["expires_at"].timestamp()),
                consumed=bool(row["consumed"]),
                ephemeral_cert=None,
            )
            self._tokens[tok.token_id] = tok

    async def issue_token(self, payload: SingleUseIssueIn) -> SingleUseTokenOut:
        """Issue an atomic single-use ConnectionToken or ephemeral SSH CA grant."""
        token_id = f"tok_{secrets.token_urlsafe(12)}"
        expires_at = int(time.time()) + payload.ttl_seconds
        cert = None
        if payload.mode == "ephemeral_ssh_ca":
            cert = self.ssh_ca.sign_ephemeral_certificate(
                username=payload.username,
                asset_id=payload.asset_id,
                ttl_seconds=payload.ttl_seconds,
            )

        record = SingleUseTokenOut(
            token_id=token_id,
            one_time_ssh_password=f"AL-{token_id}",
            mode=payload.mode,
            username=payload.username,
            asset_id=payload.asset_id,
            account_id=payload.account_id,
            protocol=payload.protocol,
            expires_at=expires_at,
            consumed=False,
            ephemeral_cert=cert,
        )
        self._tokens[token_id] = record

        if self._pool is not None:
            try:
                async with self._pool.acquire() as conn:
                    await conn.execute(
                        """
                        INSERT INTO pam_single_use_tokens (
                            token_id, asset_id, account_id, principal, mode, consumed, expires_at
                        ) VALUES ($1, $2, $3, $4, $5, FALSE, $6)
                        ON CONFLICT (token_id) DO NOTHING
                        """,
                        token_id,
                        payload.asset_id,
                        payload.account_id,
                        payload.username,
                        payload.mode,
                        datetime.fromtimestamp(expires_at, tz=UTC),
                    )
            except Exception as exc:  # noqa: BLE001
                _logger.warning(f"[onepam-api] PG single-use insert skipped: {exc}")

        if self.redis_url:
            try:
                client = aioredis.from_url(self.redis_url, socket_timeout=1.5)
                await client.setex(f"onepam:sut:{token_id}", payload.ttl_seconds, "1")
                await client.aclose()
            except Exception as exc:  # noqa: BLE001
                _logger.warning(f"[onepam-api] Redis single-use setex skipped: {exc}")

        return record

    async def consume_token(self, token_id: str) -> dict[str, Any]:
        """Atomically consume a single-use token (blocks any second connection attempt).

        Returns:
            dict[str, Any]: Target asset/secret/ephemeral-cert metadata for KoKo handshake.

        Raises:
            KeyError: If token does not exist.
            ValueError: If token is expired or already consumed.
        """
        cleaned = token_id.removeprefix("AL-").removeprefix("JMS-")
        record = self._tokens.get(cleaned)
        if record is not None:
            if record.consumed:
                raise ValueError("Single-use token already consumed (replay rejected)")
            if record.expires_at < int(time.time()):
                raise ValueError("Single-use token expired")
        elif self._pool is None:
            raise KeyError("Single-use token not found")

        if self._pool is not None:
            async with self._pool.acquire() as conn:
                consumed_row = await conn.fetchrow(
                    """
                    UPDATE pam_single_use_tokens
                    SET consumed = TRUE
                    WHERE token_id = $1 AND consumed = FALSE AND expires_at > now()
                    RETURNING token_id, asset_id, account_id, principal, mode, expires_at
                    """,
                    cleaned,
                )
                if consumed_row is None:
                    if record is None:
                        existing = await conn.fetchrow(
                            """
                            SELECT consumed, expires_at
                            FROM pam_single_use_tokens
                            WHERE token_id = $1
                            """,
                            cleaned,
                        )
                        if existing is None:
                            raise KeyError("Single-use token not found")
                    raise ValueError("Single-use token already consumed or expired in PG18")
            if record is None:
                exp_val = consumed_row["expires_at"]
                exp_ts = (
                    int(exp_val.timestamp())
                    if isinstance(exp_val, datetime)
                    else int(exp_val)
                )
                record = SingleUseTokenOut(
                    token_id=str(consumed_row["token_id"]),
                    one_time_ssh_password=f"AL-{cleaned}",
                    mode=consumed_row["mode"],
                    username=str(consumed_row["principal"]),
                    asset_id=str(consumed_row["asset_id"]),
                    account_id=str(consumed_row["account_id"]),
                    protocol="SSH/SFTP",
                    expires_at=exp_ts,
                    consumed=False,
                    ephemeral_cert=None,
                )

        assert record is not None

        if self.redis_url:
            try:
                client = aioredis.from_url(self.redis_url, socket_timeout=1.5)
                val = await client.getdel(f"onepam:sut:{cleaned}")
                await client.aclose()
                if val is None and record.consumed:
                    raise ValueError("Single-use token already consumed in Redis")
            except ValueError:
                raise
            except Exception as exc:  # noqa: BLE001
                _logger.warning(f"[onepam-api] Redis GETDEL skipped: {exc}")

        self._tokens[cleaned] = record.model_copy(update={"consumed": True})
        secret = await self.vault_store.reveal_secret(record.account_id)
        if record.mode == "break_glass_rotate":
            # Mark immediate rotation pending after break-glass checkout
            await self.vault_store.mark_rotated(
                record.account_id, f"AutoRot!{secrets.token_urlsafe(12)}"
            )

        return {
            "token_id": record.token_id,
            "mode": record.mode,
            "username": record.username,
            "asset_id": record.asset_id,
            "account_id": record.account_id,
            "protocol": record.protocol,
            "secret": secret,
            "ephemeral_cert": record.ephemeral_cert,
            "consumed": True,
        }

    def check_token(self, token_id: str) -> dict[str, Any]:
        """Inspect single-use token status without consuming it."""
        cleaned = token_id.removeprefix("AL-").removeprefix("JMS-")
        record = self._tokens.get(cleaned)
        if record is None:
            return {"valid": False, "reason": "not_found"}
        expired = record.expires_at < int(time.time())
        return {
            "valid": (not record.consumed) and (not expired),
            "consumed": record.consumed,
            "expired": expired,
            "expires_at": record.expires_at,
        }

    def issue_guest_share(
        self,
        *,
        session_id: str,
        host_username: str,
        vendor_email: str,
        ttl_seconds: int = 1800,
        ticket_ref: str = "",
        bundled_assets: list[dict[str, Any]] | None = None,
        sentinel_mode: str = "soft_freeze",
    ) -> GuestShareOut:
        """Issue a single-use audited guest/vendor session share link."""
        share_id = f"shr_{secrets.token_urlsafe(10)}"
        code = f"{secrets.randbelow(900000) + 100000}"
        share = GuestShareOut(
            share_id=share_id,
            session_id=session_id,
            host_username=host_username,
            vendor_email=vendor_email,
            verification_code=code,
            expires_at=int(time.time()) + ttl_seconds,
            ticket_ref=ticket_ref.strip(),
            bundled_assets=list(bundled_assets or []),
            sentinel_mode=sentinel_mode or "soft_freeze",
        )
        self._shares[share_id] = share
        return share

    def join_guest_share(self, *, share_id: str, verification_code: str) -> GuestShareOut:
        """Consume a single-use guest share link after verifying the host code."""
        share = self._shares.get(share_id)
        if share is None:
            raise KeyError("Guest share link not found")
        if share.revoked or share.consumed or share.expires_at < int(time.time()):
            raise ValueError("Guest share link already consumed, revoked, or expired")
        if not hmac.compare_digest(share.verification_code, verification_code.strip()):
            raise ValueError("Invalid guest verification code")
        consumed = share.model_copy(update={"consumed": True})
        self._shares[share_id] = consumed
        return consumed

    def revoke_guest_share(self, share_id: str) -> GuestShareOut:
        """Immediately revoke an active vendor share link."""
        share = self._shares.get(share_id)
        if share is None:
            raise KeyError("Guest share link not found")
        revoked = share.model_copy(update={"revoked": True})
        self._shares[share_id] = revoked
        return revoked

    def get_guest_share(self, share_id: str) -> GuestShareOut | None:
        """Return a guest share record by ID if present."""
        return self._shares.get(share_id)

    async def _persist_share(self, share: GuestShareOut) -> None:
        """Upsert a guest share record into PostgreSQL."""
        if self._pool is None:
            return
        async with self._pool.acquire() as conn:
            await conn.execute(
                """
                INSERT INTO pam_guest_shares (
                    share_id, session_id, host_username, vendor_email,
                    verification_code, expires_at, consumed, revoked, ticket_ref,
                    bundled_assets, sentinel_mode
                ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11)
                ON CONFLICT (share_id) DO UPDATE SET
                    consumed = EXCLUDED.consumed,
                    revoked = EXCLUDED.revoked,
                    expires_at = EXCLUDED.expires_at,
                    ticket_ref = EXCLUDED.ticket_ref,
                    bundled_assets = EXCLUDED.bundled_assets,
                    sentinel_mode = EXCLUDED.sentinel_mode
                """,
                share.share_id,
                share.session_id,
                share.host_username,
                share.vendor_email,
                share.verification_code,
                share.expires_at,
                share.consumed,
                share.revoked,
                share.ticket_ref,
                json.dumps(share.bundled_assets),
                share.sentinel_mode,
            )

    async def issue_guest_share_async(
        self,
        *,
        session_id: str,
        host_username: str,
        vendor_email: str,
        ttl_seconds: int = 1800,
        ticket_ref: str = "",
        bundled_assets: list[dict[str, Any]] | None = None,
        sentinel_mode: str = "soft_freeze",
    ) -> GuestShareOut:
        """Create and durably persist a single-use guest share link."""
        share = self.issue_guest_share(
            session_id=session_id,
            host_username=host_username,
            vendor_email=vendor_email,
            ttl_seconds=ttl_seconds,
            ticket_ref=ticket_ref,
            bundled_assets=bundled_assets,
            sentinel_mode=sentinel_mode,
        )
        await self._persist_share(share)
        return share

    async def join_guest_share_async(
        self,
        *,
        share_id: str,
        verification_code: str,
    ) -> GuestShareOut:
        """Atomically consume a single-use guest share link in PG18 and return redacted view."""
        share = self._shares.get(share_id)
        if share is None and self._pool is None:
            raise KeyError("Guest share link not found")
        now_ts = int(time.time())
        clean_code = verification_code.strip()

        if self._pool is not None:
            async with self._pool.acquire() as conn:
                if share is None:
                    row = await conn.fetchrow(
                        """
                        SELECT share_id, session_id, host_username, vendor_email,
                               verification_code, expires_at, consumed, revoked, ticket_ref,
                               bundled_assets, sentinel_mode
                        FROM pam_guest_shares
                        WHERE share_id = $1
                        """,
                        share_id,
                    )
                    if row is None:
                        raise KeyError("Guest share link not found")
                    row_ticket = (
                        str(row["ticket_ref"])
                        if "ticket_ref" in row and row["ticket_ref"] is not None
                        else ""
                    )
                    raw_bundled = row["bundled_assets"] if "bundled_assets" in row else []
                    bundled_list = (
                        json.loads(raw_bundled)
                        if isinstance(raw_bundled, str)
                        else list(raw_bundled or [])
                    )
                    row_sentinel = (
                        str(row["sentinel_mode"])
                        if "sentinel_mode" in row and row["sentinel_mode"]
                        else "soft_freeze"
                    )
                    share = GuestShareOut(
                        share_id=str(row["share_id"]),
                        session_id=str(row["session_id"]),
                        host_username=str(row["host_username"]),
                        vendor_email=str(row["vendor_email"]),
                        verification_code=str(row["verification_code"]),
                        expires_at=int(row["expires_at"]),
                        consumed=bool(row["consumed"]),
                        revoked=bool(row["revoked"]),
                        ticket_ref=row_ticket,
                        bundled_assets=bundled_list,
                        sentinel_mode=row_sentinel,
                    )
                if share.revoked or share.consumed or share.expires_at < now_ts:
                    raise ValueError("Guest share link already consumed, revoked, or expired")
                if not hmac.compare_digest(share.verification_code, clean_code):
                    raise ValueError("Invalid guest verification code")
                consumed_row = await conn.fetchrow(
                    """
                    UPDATE pam_guest_shares
                    SET consumed = TRUE
                    WHERE share_id = $1
                      AND consumed = FALSE
                      AND revoked = FALSE
                      AND expires_at >= $2
                    RETURNING share_id
                    """,
                    share_id,
                    now_ts,
                )
                if consumed_row is None:
                    raise ValueError("Guest share link already consumed, revoked, or expired")
            consumed = share.model_copy(update={"consumed": True})
            self._shares[share_id] = consumed
        else:
            consumed = self.join_guest_share(
                share_id=share_id,
                verification_code=clean_code,
            )

        return consumed.model_copy(update={"verification_code": ""})

    async def revoke_guest_share_async(self, share_id: str) -> GuestShareOut:
        """Revoke a guest share link and persist revocation state."""
        revoked = self.revoke_guest_share(share_id)
        await self._persist_share(revoked)
        return revoked
