"""Multi-worker NetworkX graph materialization and Redis pub/sub invalidation."""

from __future__ import annotations

import asyncio
from collections.abc import Callable

import redis.asyncio as aioredis

from onepam.core.logging import get_logger

_logger = get_logger(__name__)

GRAPH_INVALIDATION_CHANNEL = "airlock:graph:invalidate"


async def publish_graph_invalidation(redis_url: str, *, reason: str) -> None:
    """Broadcast a privilege-graph invalidation event across all API workers."""
    if not redis_url:
        return
    try:
        client = aioredis.from_url(redis_url, socket_timeout=1.5)
        await client.publish(GRAPH_INVALIDATION_CHANNEL, reason)
        await client.aclose()
    except Exception as exc:  # noqa: BLE001
        _logger.warning(f"[onepam-api] Graph invalidation publish skipped: {exc}")


async def run_graph_invalidation_subscriber(
    redis_url: str,
    on_invalidate: Callable[[str], None],
) -> None:
    """Subscribe to ``airlock:graph:invalidate`` and invoke ``on_invalidate`` per event."""
    if not redis_url:
        return
    backoff = 1.0
    while True:
        pubsub = None
        client = None
        try:
            client = aioredis.from_url(redis_url, socket_timeout=5.0)
            pubsub = client.pubsub()
            await pubsub.subscribe(GRAPH_INVALIDATION_CHANNEL)
            backoff = 1.0
            async for message in pubsub.listen():
                if message.get("type") == "message":
                    data = message.get("data")
                    reason = (
                        data.decode("utf-8", errors="ignore")
                        if isinstance(data, bytes)
                        else str(data or "")
                    )
                    on_invalidate(reason)
        except asyncio.CancelledError:
            raise
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-graph] Redis pub/sub listener error: {exc}")
            await asyncio.sleep(backoff)
            backoff = min(backoff * 2.0, 15.0)
        finally:
            if pubsub is not None:
                try:
                    await pubsub.aclose()
                except Exception:  # noqa: BLE001
                    pass
            if client is not None:
                try:
                    await client.aclose()
                except Exception:  # noqa: BLE001
                    pass


def start_graph_invalidation_subscriber(
    redis_url: str,
    on_invalidate: Callable[[str], None],
) -> asyncio.Task[None] | None:
    """Spawn background asyncio task listening for graph invalidation broadcasts."""
    if not redis_url:
        return None
    return asyncio.create_task(
        run_graph_invalidation_subscriber(redis_url, on_invalidate),
        name="onepam-graph-pubsub",
    )
