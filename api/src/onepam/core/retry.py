"""Bounded retry helpers that log external failures to stderr."""

from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable

from onepam.core.logging import get_logger

_logger = get_logger(__name__)


async def async_retry[T](
    operation: Callable[[], Awaitable[T]],
    *,
    max_attempts: int = 3,
    base_delay: float = 0.15,
    operation_name: str = "external_call",
) -> T:
    """Execute an async external call with bounded retries and stderr error logging.

    Args:
        operation: Zero-argument coroutine factory to execute.
        max_attempts: Maximum number of attempts before re-raising (defaults to 3).
        base_delay: Initial backoff delay in seconds; doubles after each failure.
        operation_name: Human-readable label included in stderr diagnostics.

    Returns:
        T: The return value of ``operation`` when an attempt succeeds.

    Raises:
        ValueError: If ``max_attempts`` is less than 1.
        Exception: Re-raises the final exception when all attempts fail.
    """
    if max_attempts < 1:
        raise ValueError("max_attempts must be >= 1")

    last_exc: Exception | None = None
    for attempt in range(1, max_attempts + 1):
        try:
            return await operation()
        except Exception as exc:  # noqa: BLE001
            last_exc = exc
            _logger.warning(f"[onepam-api] {operation_name} failed on attempt "
                f"{attempt}/{max_attempts}: {exc}")
            if attempt < max_attempts and base_delay > 0:
                await asyncio.sleep(base_delay * (2 ** (attempt - 1)))

    assert last_exc is not None
    raise last_exc
