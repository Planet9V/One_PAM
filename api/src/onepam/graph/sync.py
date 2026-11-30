"""Multi-worker NetworkX graph materialization and Redis pub/sub invalidation."""

from __future__ import annotations

import sys

import redis.asyncio as aioredis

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
        print(f"[onepam-api] Graph invalidation publish skipped: {exc}", file=sys.stderr)
