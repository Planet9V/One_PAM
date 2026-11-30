"""Redis-backed with in-memory sliding-window fallback login rate limiter."""

from __future__ import annotations

import hashlib
import math
import sys
import time
from collections import defaultdict, deque

import redis.asyncio as aioredis


class LoginRateLimiter:
    """Protect authentication endpoints against credential-stuffing and brute-force attacks.

    Uses atomic Redis counters when reachable, and fails back gracefully to an in-memory
    sliding window keyed by ``(username, client_ip)`` with a 30-second Redis circuit breaker.
    """

    def __init__(
        self,
        *,
        redis_url: str = "",
        max_attempts: int = 5,
        window_seconds: int = 300,
    ) -> None:
        self.redis_url = redis_url.strip()
        self.max_attempts = max(1, max_attempts)
        self.window_seconds = max(1, window_seconds)
        self._memory_failures: dict[str, deque[float]] = defaultdict(deque)
        self._redis_disabled_until: float = 0.0

    @staticmethod
    def _key_for(username: str, client_ip: str) -> str:
        digest = hashlib.sha256(
            f"{username.strip().lower()}|{client_ip.strip()}".encode()
        ).hexdigest()[:24]
        return f"airlock:login_fail:{digest}"

    def _prune_memory(self, key: str, now: float) -> deque[float]:
        bucket = self._memory_failures[key]
        cutoff = now - self.window_seconds
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()
        return bucket

    def _use_redis(self) -> bool:
        return bool(self.redis_url) and time.monotonic() >= self._redis_disabled_until

    def _trip_redis_circuit(self, exc: Exception) -> None:
        self._redis_disabled_until = time.monotonic() + 30.0
        print(
            f"[onepam-api] LoginRateLimiter falling back to memory (Redis error): {exc}",
            file=sys.stderr,
        )

    async def check_allowed(self, username: str, client_ip: str) -> tuple[bool, int]:
        """Return ``(allowed, retry_after_seconds)`` for a login attempt."""
        key = self._key_for(username, client_ip)
        now = time.monotonic()

        if self._use_redis():
            client = None
            try:
                client = aioredis.from_url(
                    self.redis_url,
                    socket_connect_timeout=1.0,
                    socket_timeout=1.0,
                )
                raw_count = await client.get(key)
                count = int(raw_count) if raw_count is not None else 0
                if count >= self.max_attempts:
                    ttl = await client.ttl(key)
                    retry_after = max(1, int(ttl) if ttl and ttl > 0 else self.window_seconds)
                    return False, retry_after
                return True, 0
            except Exception as exc:  # noqa: BLE001
                self._trip_redis_circuit(exc)
            finally:
                if client is not None:
                    await client.aclose()

        bucket = self._prune_memory(key, now)
        if len(bucket) >= self.max_attempts:
            oldest = bucket[0]
            retry_after = max(1, math.ceil(self.window_seconds - (now - oldest)))
            return False, retry_after
        return True, 0

    async def record_failure(self, username: str, client_ip: str) -> tuple[int, bool]:
        """Record a failed login attempt and return ``(attempt_count, newly_locked)``."""
        key = self._key_for(username, client_ip)
        now = time.monotonic()

        if self._use_redis():
            client = None
            try:
                client = aioredis.from_url(
                    self.redis_url,
                    socket_connect_timeout=1.0,
                    socket_timeout=1.0,
                )
                count = int(await client.incr(key))
                if count == 1:
                    await client.expire(key, self.window_seconds)
                return count, count == self.max_attempts
            except Exception as exc:  # noqa: BLE001
                self._trip_redis_circuit(exc)
            finally:
                if client is not None:
                    await client.aclose()

        bucket = self._prune_memory(key, now)
        bucket.append(now)
        count = len(bucket)
        return count, count == self.max_attempts

    async def reset(self, username: str, client_ip: str) -> None:
        """Clear failed login counters after successful authentication."""
        key = self._key_for(username, client_ip)
        self._memory_failures.pop(key, None)

        if self._use_redis():
            client = None
            try:
                client = aioredis.from_url(
                    self.redis_url,
                    socket_connect_timeout=1.0,
                    socket_timeout=1.0,
                )
                await client.delete(key)
            except Exception as exc:  # noqa: BLE001
                self._trip_redis_circuit(exc)
            finally:
                if client is not None:
                    await client.aclose()
