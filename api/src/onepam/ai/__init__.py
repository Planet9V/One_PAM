"""Provider-agnostic LLM and embedding clients and presets for Eigenia Airlock."""

from __future__ import annotations

from onepam.ai.embed_client import (
    EmbeddingResult,
    UniversalEmbedder,
    format_pgvector,
    l2_normalize,
    lexical_hash_embedding,
)
from onepam.ai.llm_client import LLMCompletionResult, LLMProviderConfig, UniversalLLMClient
from onepam.ai.providers import (
    EMBED_PROVIDER_PRESETS,
    LLM_PROVIDER_PRESETS,
    EmbedProviderType,
    LLMProviderType,
    ProviderPreset,
    build_ssl_context,
    get_embed_preset,
    get_llm_preset,
    list_ai_presets_payload,
    parse_extra_headers,
)

__all__ = [
    "EMBED_PROVIDER_PRESETS",
    "EmbeddingResult",
    "EmbedProviderType",
    "LLMCompletionResult",
    "LLMProviderConfig",
    "LLMProviderType",
    "LLM_PROVIDER_PRESETS",
    "ProviderPreset",
    "UniversalEmbedder",
    "UniversalLLMClient",
    "build_ssl_context",
    "format_pgvector",
    "get_embed_preset",
    "get_llm_preset",
    "l2_normalize",
    "lexical_hash_embedding",
    "list_ai_presets_payload",
    "parse_extra_headers",
]
