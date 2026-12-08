"""Async Redis Streams embedding worker (`airlock:embeddings:jobs`) for non-blocking RAG."""

from __future__ import annotations

import asyncio
from contextlib import suppress
from typing import Any

import redis.asyncio as aioredis

from onepam.core.config import get_settings
from onepam.core.logging import get_logger
from onepam.search.embedder import Qwen3Embedder, format_pgvector
from onepam.search.store import SessionSearchStore

_logger = get_logger(__name__)

EMBEDDING_STREAM = "airlock:embeddings:jobs"
EMBEDDING_GROUP = "airlock-embedders"


async def enqueue_embedding_job(
    redis_url: str,
    *,
    entity_type: str,
    entity_id: str,
    text: str,
) -> str | None:
    """Publish a non-blocking embedding job onto Redis Streams (3x safety wrapper)."""
    if not redis_url or not text.strip():
        return None
    try:
        client = aioredis.from_url(redis_url, socket_timeout=1.5)
        try:
            msg_id = await client.xadd(
                EMBEDDING_STREAM,
                {
                    "entity_type": entity_type,
                    "entity_id": entity_id,
                    "text": text[:8000],
                },
                maxlen=10000,
                approximate=True,
            )
            return msg_id.decode("utf-8") if isinstance(msg_id, bytes) else str(msg_id)
        finally:
            await client.aclose()
    except Exception as exc:  # noqa: BLE001
        _logger.warning(f"[onepam-embedder] Enqueue skipped: {exc}")
        return None


class EmbeddingStreamWorker:
    """Consumes ``airlock:embeddings:jobs`` and refreshes pgvector embeddings in PG18."""

    def __init__(self, *, search_store: SessionSearchStore, redis_url: str) -> None:
        self.search_store = search_store
        self.redis_url = redis_url

    async def ensure_group(self, client: Any) -> None:
        """Create consumer group ``airlock-embedders`` if not yet registered."""
        try:
            await client.xgroup_create(
                name=EMBEDDING_STREAM,
                groupname=EMBEDDING_GROUP,
                id="0",
                mkstream=True,
            )
        except Exception as exc:  # noqa: BLE001
            if "BUSYGROUP" not in str(exc):
                _logger.warning(f"[onepam-embedder] xgroup_create warning: {exc}")

    async def process_one_entry(
        self,
        *,
        entry_id: str,
        fields: dict[Any, Any],
        redis_client: Any = None,
    ) -> dict[str, str]:
        """Compute embedding for a single Redis Stream item and upsert into PG18."""
        decoded = {
            (k.decode("utf-8") if isinstance(k, bytes) else str(k)): (
                v.decode("utf-8") if isinstance(v, bytes) else str(v)
            )
            for k, v in fields.items()
        }
        entity_type = decoded.get("entity_type", "search_doc")
        entity_id = decoded.get("entity_id", "")
        text = decoded.get("text", "")

        embs = await self.search_store.embedder.embed_batch([text], is_query=False)
        emb = embs[0]
        pool = getattr(self.search_store, "_pool", None)
        if pool is not None and entity_id:
            vec_lit = format_pgvector(emb.vector)
            async with pool.acquire() as conn:
                if entity_type == "session":
                    await conn.execute(
                        "UPDATE pam_sessions SET embedding = $1::vector, "
                        "embedding_provider = $2 WHERE id::text = $3 OR session_key = $3",
                        vec_lit,
                        emb.provider,
                        entity_id,
                    )
                elif entity_type == "search_doc":
                    await conn.execute(
                        "UPDATE pam_search_documents SET embedding = $1::vector, "
                        "embedding_provider = $2 WHERE doc_key = $3",
                        vec_lit,
                        emb.provider,
                        entity_id,
                    )
        if redis_client is not None:
            await redis_client.xack(EMBEDDING_STREAM, EMBEDDING_GROUP, entry_id)
        return {"entry_id": entry_id, "entity_id": entity_id, "provider": emb.provider}

    async def drain_once(
        self,
        client: Any,
        *,
        consumer_name: str = "worker-1",
        count: int = 25,
    ) -> list[dict[str, str]]:
        """Read and process up to ``count`` pending entries from Redis Streams."""
        await self.ensure_group(client)
        batches = await client.xreadgroup(
            groupname=EMBEDDING_GROUP,
            consumername=consumer_name,
            streams={EMBEDDING_STREAM: ">"},
            count=count,
            block=100,
        )
        processed: list[dict[str, str]] = []
        for _stream, entries in batches or []:
            for raw_id, fields in entries:
                entry_id = raw_id.decode("utf-8") if isinstance(raw_id, bytes) else str(raw_id)
                processed.append(
                    await self.process_one_entry(
                        entry_id=entry_id, fields=fields, redis_client=client
                    )
                )
        return processed

    async def run_forever(self) -> None:
        """Continuously consume embedding jobs until cancelled."""
        client = aioredis.from_url(self.redis_url, socket_timeout=5.0)
        try:
            while True:
                try:
                    await self.drain_once(client)
                    await asyncio.sleep(0.5)
                except asyncio.CancelledError:
                    raise
                except Exception as exc:  # noqa: BLE001
                    _logger.warning(f"[onepam-embedder] Worker iteration error: {exc}")
                    await asyncio.sleep(2.0)
        finally:
            with suppress(Exception):
                await client.aclose()


async def _main() -> None:
    cfg = get_settings()
    embedder = Qwen3Embedder(
        base_url=cfg.embed_base_url,
        model=cfg.embed_model,
        api_key=cfg.embed_api_key,
        provider=cfg.embed_provider,
        api_version=cfg.embed_api_version,
        extra_headers=cfg.embed_extra_headers,
        dimensions=cfg.embed_dimensions,
        timeout_seconds=cfg.embed_timeout_seconds,
        query_instruct=cfg.embed_query_instruct,
        verify_ssl=cfg.verify_ssl,
    )
    store = SessionSearchStore(database_url=cfg.database_url, embedder=embedder)
    await store.start()
    worker = EmbeddingStreamWorker(search_store=store, redis_url=cfg.redis_url)
    try:
        await worker.run_forever()
    finally:
        await store.close()


if __name__ == "__main__":
    asyncio.run(_main())
