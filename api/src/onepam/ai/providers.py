"""Preset catalog, TLS helpers, and header validation for AI/LLM and embedding providers."""

from __future__ import annotations

import json
import ssl
from typing import Any, Literal

from pydantic import BaseModel, Field

LLMProviderType = Literal[
    "ollama",
    "lmstudio",
    "vllm",
    "openrouter",
    "anthropic",
    "gemini",
    "openai",
    "azure_openai",
    "openai_compatible",
    "disabled",
]

EmbedProviderType = Literal[
    "ollama",
    "lmstudio",
    "vllm",
    "openrouter",
    "gemini",
    "openai",
    "azure_openai",
    "voyage",
    "openai_compatible",
    "local_lexical",
]

DEFAULT_QWEN3_QUERY_INSTRUCT = (
    "Given a security or PAM audit query about critical infrastructure sessions, "
    "commands, assets, or access paths, retrieve the most relevant records."
)


class ProviderPreset(BaseModel):
    """Metadata and sensible defaults for a local, hosted, or offline AI provider."""

    id: str
    label: str
    kind: Literal["llm", "embed"]
    deployment: Literal["local", "cloud", "custom", "offline"]
    default_base_url: str
    default_model: str
    sample_models: list[str] = Field(default_factory=list)
    requires_api_key: bool = False
    wire_protocol: str = "openai_compatible"
    default_api_version: str = ""
    default_query_instruct: str = ""
    notes: str = ""


LLM_PROVIDER_PRESETS: dict[str, ProviderPreset] = {
    "ollama": ProviderPreset(
        id="ollama",
        label="Ollama (Local GPU / CPU)",
        kind="llm",
        deployment="local",
        default_base_url="http://host.docker.internal:11434/v1",
        default_model="qwen3:8b",
        sample_models=["qwen3:8b", "llama3.3:70b", "mistral-nemo:12b", "deepseek-r1:14b"],
        requires_api_key=False,
        wire_protocol="ollama",
        notes=(
            "Local self-hosted inference via Ollama (/v1 or native /api/chat). Zero cloud egress."
        ),
    ),
    "lmstudio": ProviderPreset(
        id="lmstudio",
        label="LM Studio (Local Server)",
        kind="llm",
        deployment="local",
        default_base_url="http://host.docker.internal:1234/v1",
        default_model="local-model",
        sample_models=["local-model", "qwen/qwen3-8b", "meta-llama-3.1-8b-instruct"],
        requires_api_key=False,
        wire_protocol="openai_compatible",
        notes="Local desktop or LAN inference server via LM Studio OpenAI-compatible API.",
    ),
    "vllm": ProviderPreset(
        id="vllm",
        label="vLLM (Self-Hosted Cluster)",
        kind="llm",
        deployment="local",
        default_base_url="http://host.docker.internal:8000/v1",
        default_model="Qwen/Qwen3-8B",
        sample_models=["Qwen/Qwen3-8B", "Qwen/Qwen3-32B", "meta-llama/Llama-3.3-70B-Instruct"],
        requires_api_key=False,
        wire_protocol="openai_compatible",
        notes="High-throughput on-premise GPU cluster via vLLM OpenAI-compatible endpoint.",
    ),
    "openrouter": ProviderPreset(
        id="openrouter",
        label="OpenRouter (Multi-Model Gateway)",
        kind="llm",
        deployment="cloud",
        default_base_url="https://openrouter.ai/api/v1",
        default_model="qwen/qwen3-32b",
        sample_models=[
            "qwen/qwen3-32b",
            "anthropic/claude-sonnet-4",
            "google/gemini-2.5-flash",
            "meta-llama/llama-3.3-70b-instruct",
            "openai/gpt-4o-mini",
        ],
        requires_api_key=True,
        wire_protocol="openrouter",
        notes="Route cleanly to Qwen, Claude, Gemini, Llama, Mistral, or GPT via OpenRouter.",
    ),
    "anthropic": ProviderPreset(
        id="anthropic",
        label="Anthropic Claude (Messages API)",
        kind="llm",
        deployment="cloud",
        default_base_url="https://api.anthropic.com",
        default_model="claude-sonnet-4-20250514",
        sample_models=["claude-sonnet-4-20250514", "claude-3-5-haiku-20241022"],
        requires_api_key=True,
        wire_protocol="anthropic_messages",
        default_api_version="2023-06-01",
        notes="Direct Anthropic /v1/messages endpoint with x-api-key authentication.",
    ),
    "gemini": ProviderPreset(
        id="gemini",
        label="Google Gemini (Generative Language API)",
        kind="llm",
        deployment="cloud",
        default_base_url="https://generativelanguage.googleapis.com/v1beta",
        default_model="gemini-2.5-flash",
        sample_models=["gemini-2.5-flash", "gemini-2.5-pro"],
        requires_api_key=True,
        wire_protocol="gemini_generate",
        notes="Google Gemini REST API with structured JSON responseMimeType.",
    ),
    "openai": ProviderPreset(
        id="openai",
        label="OpenAI Platform",
        kind="llm",
        deployment="cloud",
        default_base_url="https://api.openai.com/v1",
        default_model="gpt-4o-mini",
        sample_models=["gpt-4o-mini", "gpt-4.1-mini", "o4-mini"],
        requires_api_key=True,
        wire_protocol="openai_compatible",
        notes="OpenAI /v1/chat/completions endpoint.",
    ),
    "azure_openai": ProviderPreset(
        id="azure_openai",
        label="Azure OpenAI Service",
        kind="llm",
        deployment="cloud",
        default_base_url="https://your-resource.openai.azure.com",
        default_model="gpt-4o-mini",
        sample_models=["gpt-4o-mini", "gpt-4o"],
        requires_api_key=True,
        wire_protocol="azure_openai",
        default_api_version="2024-10-21",
        notes="Azure Cognitive Services deployment endpoint using api-key & api-version.",
    ),
    "openai_compatible": ProviderPreset(
        id="openai_compatible",
        label="Custom OpenAI-Compatible (Groq / LiteLLM / llama.cpp)",
        kind="llm",
        deployment="custom",
        default_base_url="http://localhost:8080/v1",
        default_model="custom-model",
        sample_models=["llama-3.3-70b-versatile", "deepseek-chat", "mistral-large-latest"],
        requires_api_key=False,
        wire_protocol="openai_compatible",
        notes="Works with Groq, Together, Mistral, DeepSeek, Fireworks, LiteLLM, or llama.cpp.",
    ),
    "disabled": ProviderPreset(
        id="disabled",
        label="Disabled (Air-Gapped Deterministic Sentinel)",
        kind="llm",
        deployment="offline",
        default_base_url="",
        default_model="",
        sample_models=[],
        requires_api_key=False,
        wire_protocol="disabled",
        notes="Tier-1A rules and Tier-1B semantic threat vectors only; zero external LLM calls.",
    ),
}

EMBED_PROVIDER_PRESETS: dict[str, ProviderPreset] = {
    "ollama": ProviderPreset(
        id="ollama",
        label="Ollama (Local Embeddings)",
        kind="embed",
        deployment="local",
        default_base_url="http://host.docker.internal:11434/v1",
        default_model="qwen3-embedding:0.6b",
        sample_models=["qwen3-embedding:0.6b", "nomic-embed-text", "mxbai-embed-large", "bge-m3"],
        requires_api_key=False,
        wire_protocol="ollama",
        default_query_instruct=DEFAULT_QWEN3_QUERY_INSTRUCT,
        notes="Local Ollama embeddings (/v1/embeddings or /api/embed). Auto-adapts to 1024 dims.",
    ),
    "lmstudio": ProviderPreset(
        id="lmstudio",
        label="LM Studio (Local Embeddings)",
        kind="embed",
        deployment="local",
        default_base_url="http://host.docker.internal:1234/v1",
        default_model="text-embedding-nomic-embed-text-v1.5",
        sample_models=[
            "text-embedding-nomic-embed-text-v1.5",
            "text-embedding-qwen3-embedding-0.6b",
        ],
        requires_api_key=False,
        wire_protocol="openai_compatible",
        notes="Local LM Studio embedding server.",
    ),
    "vllm": ProviderPreset(
        id="vllm",
        label="vLLM (Self-Hosted Embeddings)",
        kind="embed",
        deployment="local",
        default_base_url="http://host.docker.internal:8000/v1",
        default_model="Qwen/Qwen3-Embedding-0.6B",
        sample_models=["Qwen/Qwen3-Embedding-0.6B", "BAAI/bge-m3"],
        requires_api_key=False,
        wire_protocol="openai_compatible",
        default_query_instruct=DEFAULT_QWEN3_QUERY_INSTRUCT,
        notes="On-premise vLLM embedding deployment.",
    ),
    "openrouter": ProviderPreset(
        id="openrouter",
        label="OpenRouter (Hosted Embeddings)",
        kind="embed",
        deployment="cloud",
        default_base_url="https://openrouter.ai/api/v1",
        default_model="qwen/qwen3-embedding-8b",
        sample_models=[
            "qwen/qwen3-embedding-8b",
            "openai/text-embedding-3-small",
            "mistralai/mistral-embed",
        ],
        requires_api_key=True,
        wire_protocol="openrouter",
        default_query_instruct=DEFAULT_QWEN3_QUERY_INSTRUCT,
        notes="Hosted multi-provider embeddings via OpenRouter API.",
    ),
    "gemini": ProviderPreset(
        id="gemini",
        label="Google Gemini Embeddings",
        kind="embed",
        deployment="cloud",
        default_base_url="https://generativelanguage.googleapis.com/v1beta",
        default_model="gemini-embedding-001",
        sample_models=["gemini-embedding-001", "text-embedding-004"],
        requires_api_key=True,
        wire_protocol="gemini_embed",
        notes="Google Gemini batchEmbedContents endpoint with native dimensionality control.",
    ),
    "openai": ProviderPreset(
        id="openai",
        label="OpenAI Embeddings",
        kind="embed",
        deployment="cloud",
        default_base_url="https://api.openai.com/v1",
        default_model="text-embedding-3-small",
        sample_models=["text-embedding-3-small", "text-embedding-3-large"],
        requires_api_key=True,
        wire_protocol="openai_compatible",
        notes="OpenAI /v1/embeddings endpoint.",
    ),
    "azure_openai": ProviderPreset(
        id="azure_openai",
        label="Azure OpenAI Embeddings",
        kind="embed",
        deployment="cloud",
        default_base_url="https://your-resource.openai.azure.com",
        default_model="text-embedding-3-small",
        sample_models=["text-embedding-3-small", "text-embedding-3-large"],
        requires_api_key=True,
        wire_protocol="azure_openai",
        default_api_version="2024-10-21",
        notes="Azure Cognitive Services embedding deployment.",
    ),
    "voyage": ProviderPreset(
        id="voyage",
        label="Voyage AI Embeddings",
        kind="embed",
        deployment="cloud",
        default_base_url="https://api.voyageai.com/v1",
        default_model="voyage-3-lite",
        sample_models=["voyage-3-lite", "voyage-3", "voyage-code-3"],
        requires_api_key=True,
        wire_protocol="openai_compatible",
        notes="Voyage AI embeddings API.",
    ),
    "openai_compatible": ProviderPreset(
        id="openai_compatible",
        label="Custom OpenAI-Compatible Embeddings",
        kind="embed",
        deployment="custom",
        default_base_url="http://localhost:8080/v1",
        default_model="custom-embedding-model",
        sample_models=["bge-m3", "nomic-embed-text-v1.5"],
        requires_api_key=False,
        wire_protocol="openai_compatible",
        notes="Any TEI, LiteLLM, infinity, llama.cpp, or LocalAI /v1/embeddings server.",
    ),
    "local_lexical": ProviderPreset(
        id="local_lexical",
        label="Local Lexical Hash (Zero-Network Air-Gapped)",
        kind="embed",
        deployment="offline",
        default_base_url="",
        default_model="lexical-hash-v1",
        sample_models=["lexical-hash-v1"],
        requires_api_key=False,
        wire_protocol="local_lexical",
        notes="Deterministic offline SHA-256 character/token hashing for air-gapped sites.",
    ),
}


def get_llm_preset(provider_id: str) -> ProviderPreset | None:
    """Return the LLM preset definition matching ``provider_id``, if any."""
    return LLM_PROVIDER_PRESETS.get((provider_id or "").strip().lower())


def get_embed_preset(provider_id: str) -> ProviderPreset | None:
    """Return the embedding preset definition matching ``provider_id``, if any."""
    return EMBED_PROVIDER_PRESETS.get((provider_id or "").strip().lower())


def list_ai_presets_payload() -> dict[str, list[dict[str, Any]]]:
    """Return serializable LLM and embedding presets for the Admin Settings UI."""
    return {
        "llm": [preset.model_dump() for preset in LLM_PROVIDER_PRESETS.values()],
        "embed": [preset.model_dump() for preset in EMBED_PROVIDER_PRESETS.values()],
    }


def parse_extra_headers(raw: str | dict[str, str] | None) -> dict[str, str]:
    """Parse optional custom HTTP headers from a JSON object string or dict.

    Args:
        raw: JSON object string (e.g., ``'{"X-Custom": "val"}'``) or mapping.

    Returns:
        dict[str, str]: Normalized string header key/value pairs.

    Raises:
        ValueError: If ``raw`` is non-empty JSON that fails parsing or is not a flat object.
    """
    if raw is None:
        return {}
    if isinstance(raw, dict):
        return {str(k).strip(): str(v).strip() for k, v in raw.items() if str(k).strip()}
    cleaned = raw.strip()
    if not cleaned:
        return {}
    try:
        parsed = json.loads(cleaned)
    except json.JSONDecodeError as exc:
        raise ValueError(f"extra_headers must be a valid JSON object: {exc}") from exc
    if not isinstance(parsed, dict):
        raise ValueError("extra_headers must be a JSON object mapping header names to strings")
    return {str(k).strip(): str(v).strip() for k, v in parsed.items() if str(k).strip()}


def build_ssl_context(
    verify_ssl: bool,
    extra_ca_pems: list[str] | None = None,
) -> bool | ssl.SSLContext:
    """Build an ``httpx`` ``verify`` argument honoring custom enterprise CA bundles.

    Args:
        verify_ssl: When ``False``, disables certificate verification (lab/self-signed only).
        extra_ca_pems: Optional enabled PEM bundles from ``pam_ca_certs``.

    Returns:
        bool | ssl.SSLContext: ``False`` when verification is disabled, custom ``SSLContext``
            when extra PEM CA certs are configured, or ``True`` otherwise.
    """
    if not verify_ssl:
        return False
    pems = [p.strip() for p in (extra_ca_pems or []) if p and "BEGIN CERTIFICATE" in p]
    if not pems:
        return True
    ctx = ssl.create_default_context()
    ctx.load_verify_locations(cadata="\n".join(pems))
    return ctx
