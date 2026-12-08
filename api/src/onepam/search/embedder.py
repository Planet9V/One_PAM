"""Backward-compatible Qwen3Embedder wrapper backed by UniversalEmbedder."""

from __future__ import annotations

import httpx

from onepam.ai.embed_client import (
    EmbeddingResult,
    UniversalEmbedder,
    format_pgvector,
    l2_normalize,
    lexical_hash_embedding,
)
from onepam.ai.providers import DEFAULT_QWEN3_QUERY_INSTRUCT


class Qwen3Embedder(UniversalEmbedder):
    """OpenAI-compatible & multi-provider embedder preserving ``Qwen3Embedder`` API."""

    def __init__(
        self,
        *,
        base_url: str = "http://host.docker.internal:11434/v1",
        model: str = "qwen3-embedding:0.6b",
        api_key: str = "",
        provider: str = "ollama",
        api_version: str = "",
        extra_headers: str | dict[str, str] = "",
        dimensions: int = 1024,
        timeout_seconds: float = 15.0,
        query_instruct: str = DEFAULT_QWEN3_QUERY_INSTRUCT,
        verify_ssl: bool = True,
        extra_ca_pems: list[str] | None = None,
    ) -> None:
        """Initialize the embedder while keeping ``onepam.search.embedder.httpx`` hookable."""
        super().__init__(
            base_url=base_url,
            model=model,
            api_key=api_key,
            provider=provider,
            api_version=api_version,
            extra_headers=extra_headers,
            dimensions=dimensions,
            timeout_seconds=timeout_seconds,
            query_instruct=query_instruct,
            verify_ssl=verify_ssl,
            extra_ca_pems=extra_ca_pems,
            client_factory=lambda **kw: httpx.AsyncClient(**kw),
            legacy_qwen3_provenance=True,
        )


__all__ = [
    "EmbeddingResult",
    "Qwen3Embedder",
    "UniversalEmbedder",
    "format_pgvector",
    "l2_normalize",
    "lexical_hash_embedding",
]
