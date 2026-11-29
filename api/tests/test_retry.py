"""Unit tests for bounded async_retry helper."""

from __future__ import annotations

import pytest

from onepam.core.retry import async_retry


async def test_async_retry_succeeds_after_transient_failures(
    capsys: pytest.CaptureFixture[str],
) -> None:
    """Retry up to 3 times, log failures to stderr, and return on eventual success."""
    attempts = 0

    async def flaky() -> str:
        nonlocal attempts
        attempts += 1
        if attempts < 3:
            raise ConnectionError("transient error")
        return "ok"

    result = await async_retry(flaky, max_attempts=3, base_delay=0.0, operation_name="flaky_op")
    assert result == "ok"
    assert attempts == 3
    err = capsys.readouterr().err
    assert "flaky_op failed on attempt 1/3" in err
    assert "flaky_op failed on attempt 2/3" in err


async def test_async_retry_exhausts_and_raises() -> None:
    """Raise the final exception when all retry attempts fail."""
    attempts = 0

    async def always_fail() -> None:
        nonlocal attempts
        attempts += 1
        raise RuntimeError("down")

    with pytest.raises(RuntimeError, match="down"):
        await async_retry(always_fail, max_attempts=3, base_delay=0.0, operation_name="dead_op")
    assert attempts == 3


async def test_async_retry_invalid_max_attempts() -> None:
    """Reject invalid max_attempts < 1."""
    async def noop() -> str:
        return "ok"

    with pytest.raises(ValueError):
        await async_retry(noop, max_attempts=0)
