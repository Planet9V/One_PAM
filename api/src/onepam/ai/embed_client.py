"""Provider-agnostic embedding client supporting local, cloud, and air-gapped vectors."""

from __future__ import annotations

import hashlib
import math
import re
import time
from collections.abc import Callable
from typing import Any

import httpx
from pydantic import BaseModel

from onepam.ai.providers import (
    DEFAULT_QWEN3_QUERY_INSTRUCT,
    EMBED_PROVIDER_PRESETS,
    build_ssl_context,
    get_embed_preset,
    parse_extra_headers,
)
from onepam.core.logging import get_logger
from onepam.core.retry import async_retry

_logger = get_logger(__name__)
_TOKEN_RE = re.compile(r"[a-z0-9_./:-]+", re.IGNORECASE)


class EmbeddingResult(BaseModel):
    """Normalized embedding vector paired with provider provenance metadata.

    Attributes:
        vector: L2-normalized embedding vector matching target PostgreSQL dimension.
        dimensions: Vector length.
        provider: Provider identifier (``"qwen3"``, ``"ollama"``, ``"openrouter"``, etc.)
            or ``"lexical_fallback"`` / ``"local_lexical"``.
        model: Model name used to produce the vector.
    """

    vector: list[float]
    dimensions: int
    provider: str
    model: str


def l2_normalize(vec: list[float]) -> list[float]:
    """Return the unit L2-normalized copy of a vector.

    Args:
        vec: Input float vector.

    Returns:
        list[float]: Normalized vector (or zero vector if input norm is zero).
    """
    norm = math.sqrt(sum(v * v for v in vec))
    if norm <= 0.0:
        return [0.0 for _ in vec]
    return [v / norm for v in vec]


def adapt_vector_dimensions(raw: list[float], target_dimensions: int) -> list[float]:
    """Adapt any embedding length via MRL truncation or zero-padding, then L2-normalize.

    Args:
        raw: Raw float vector returned by an upstream embedding provider.
        target_dimensions: Target ``pgvector`` column width (default ``1024``).

    Returns:
        list[float]: Unit L2-normalized vector of exact length ``target_dimensions``.
    """
    if len(raw) > target_dimensions:
        resized = raw[:target_dimensions]
    elif len(raw) < target_dimensions:
        resized = list(raw) + [0.0] * (target_dimensions - len(raw))
    else:
        resized = list(raw)
    return l2_normalize(resized)


def lexical_hash_embedding(text: str, dimensions: int = 1024) -> list[float]:
    """Compute a deterministic sparse-hashed lexical vector for offline/air-gapped use.

    Args:
        text: Input document or query text.
        dimensions: Output vector size.

    Returns:
        list[float]: L2-normalized vector of length ``dimensions``.
    """
    vec = [0.0] * dimensions
    lowered = text.lower().strip()
    if not lowered:
        return vec

    tokens = _TOKEN_RE.findall(lowered)
    features: list[tuple[str, float]] = [(tok, 2.0) for tok in tokens]
    for tok in tokens:
        if len(tok) >= 3:
            for idx in range(len(tok) - 2):
                features.append((f"3g:{tok[idx : idx + 3]}", 0.5))

    for feat, weight in features:
        digest = hashlib.sha256(feat.encode("utf-8")).digest()
        bucket = int.from_bytes(digest[:4], "big") % dimensions
        sign = 1.0 if (digest[4] & 1) == 0 else -1.0
        vec[bucket] += sign * weight

    return l2_normalize(vec)


def format_pgvector(vec: list[float]) -> str:
    """Serialize a float vector into PostgreSQL ``pgvector`` literal format."""
    return "[" + ",".join(f"{v:.6f}" for v in vec) + "]"


class UniversalEmbedder:
    """Client for local, cloud, or air-gapped semantic search embeddings."""

    def __init__(
        self,
        *,
        base_url: str = "",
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
        client_factory: Callable[..., httpx.AsyncClient] | None = None,
        legacy_qwen3_provenance: bool = False,
    ) -> None:
        """Initialize the multi-provider embedder client."""
        self.provider = (provider or "ollama").strip().lower()
        self.base_url = base_url.rstrip("/")
        self.model = model
        self.api_key = api_key
        self.api_version = api_version
        self.extra_headers = extra_headers
        self.dimensions = dimensions
        self.timeout_seconds = timeout_seconds
        self.query_instruct = query_instruct
        self.verify_ssl = verify_ssl
        self.extra_ca_pems = list(extra_ca_pems or [])
        self._client_factory = client_factory
        self._legacy_qwen3_provenance = legacy_qwen3_provenance
        self._client: httpx.AsyncClient | None = None

    def normalized_provider(self) -> str:
        """Return canonical lowercase provider identifier."""
        raw = (self.provider or "ollama").strip().lower()
        return raw if raw in EMBED_PROVIDER_PRESETS else "openai_compatible"

    def resolved_base_url(self) -> str:
        """Resolve configured base URL or preset default URL."""
        explicit = self.base_url.strip().rstrip("/")
        if explicit:
            return explicit
        preset = get_embed_preset(self.normalized_provider())
        if preset and preset.id not in {"local_lexical", "openai_compatible"}:
            return preset.default_base_url.rstrip("/")
        return ""

    async def _get_client(self) -> httpx.AsyncClient:
        """Return or lazily initialize the persistent ``httpx.AsyncClient``."""
        if self._client is None:
            verify = build_ssl_context(self.verify_ssl, self.extra_ca_pems)
            if self._client_factory is not None:
                self._client = self._client_factory(
                    timeout=self.timeout_seconds,
                    verify=verify,
                )
            else:
                self._client = httpx.AsyncClient(
                    timeout=self.timeout_seconds,
                    verify=verify,
                )
        return self._client

    async def close(self) -> None:
        """Close the persistent HTTP client if open so config reloads pick up new TLS/timeouts."""
        if self._client is not None:
            await self._client.aclose()
            self._client = None

    def format_input(self, text: str, *, is_query: bool = False) -> str:
        """Apply instruction framing when appropriate for query-instruct embedding models."""
        if not is_query or not self.query_instruct.strip():
            return text
        lowered_model = self.model.lower()
        is_instruct_model = (
            "qwen" in lowered_model
            or "instruct" in lowered_model
            or "e5" in lowered_model
            or self.query_instruct != DEFAULT_QWEN3_QUERY_INSTRUCT
        )
        if is_instruct_model:
            return f"Instruct: {self.query_instruct}\nQuery: {text}"
        return text

    @staticmethod
    def _ollama_root(base_url: str) -> str:
        clean = base_url.rstrip("/")
        if clean.lower().endswith("/v1"):
            return clean[:-3]
        if clean.lower().endswith("/api"):
            return clean[:-4]
        return clean

    async def _request_embeddings(self, formatted: list[str]) -> tuple[list[list[float]], int]:
        """Dispatch embedding request for the configured provider wire protocol."""
        provider = self.normalized_provider()
        base_url = self.resolved_base_url()
        if not base_url:
            raise RuntimeError(f"Base URL not configured for embedding provider '{provider}'")

        client = await self._get_client()
        headers = {"Content-Type": "application/json"}
        headers.update(parse_extra_headers(self.extra_headers))

        if provider == "gemini":
            if self.api_key:
                headers["x-goog-api-key"] = self.api_key
            clean_model = self.model.removeprefix("models/")
            model_path = f"models/{clean_model}"
            endpoint = f"{base_url}/{model_path}:batchEmbedContents"
            payload = {
                "requests": [
                    {
                        "model": model_path,
                        "content": {"parts": [{"text": text}]},
                        "outputDimensionality": self.dimensions,
                    }
                    for text in formatted
                ]
            }
            resp = await client.post(endpoint, headers=headers, json=payload)
            resp.raise_for_status()
            body = resp.json()
            raw_vecs = [
                [float(x) for x in item["values"]]
                for item in (body.get("embeddings") or [])
            ]
            raw_dim = len(raw_vecs[0]) if raw_vecs else self.dimensions
            return [adapt_vector_dimensions(v, self.dimensions) for v in raw_vecs], raw_dim

        if provider == "azure_openai":
            if self.api_key:
                headers["api-key"] = self.api_key
            api_ver = self.api_version.strip() or "2024-10-21"
            endpoint = (
                f"{base_url}/openai/deployments/{self.model}/embeddings?api-version={api_ver}"
            )
            payload = {"input": formatted if len(formatted) > 1 else formatted[0]}
            resp = await client.post(endpoint, headers=headers, json=payload)
            resp.raise_for_status()
            return self._parse_openai_embeddings(resp.json())

        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"
        if provider == "openrouter":
            headers.setdefault("HTTP-Referer", "https://airlock.eigenia.local")
            headers.setdefault("X-Title", "Eigenia Airlock")

        if provider == "ollama" and not base_url.lower().endswith("/v1"):
            endpoint = f"{self._ollama_root(base_url)}/api/embed"
            body_input = formatted if len(formatted) > 1 else formatted[0]
            resp = await client.post(
                endpoint,
                headers=headers,
                json={"model": self.model, "input": body_input},
            )
            resp.raise_for_status()
            return self._parse_ollama_embed(resp.json())

        endpoint = f"{base_url}/embeddings"
        payload = {
            "model": self.model,
            "input": formatted if len(formatted) > 1 else formatted[0],
            "encoding_format": "float",
        }
        resp = await client.post(endpoint, headers=headers, json=payload)
        if provider == "ollama" and getattr(resp, "status_code", 200) == 404:
            native_endpoint = f"{self._ollama_root(base_url)}/api/embed"
            body_input = formatted if len(formatted) > 1 else formatted[0]
            resp = await client.post(
                native_endpoint,
                headers=headers,
                json={"model": self.model, "input": body_input},
            )
            resp.raise_for_status()
            return self._parse_ollama_embed(resp.json())
        if getattr(resp, "status_code", 200) in {400, 422}:
            payload.pop("encoding_format", None)
            resp = await client.post(endpoint, headers=headers, json=payload)
        resp.raise_for_status()
        return self._parse_openai_embeddings(resp.json())

    def _parse_openai_embeddings(self, body: dict[str, Any]) -> tuple[list[list[float]], int]:
        data_items = sorted(
            enumerate(body["data"]),
            key=lambda pair: int(pair[1].get("index", pair[0])),
        )
        raw_vecs = [[float(x) for x in item["embedding"]] for _, item in data_items]
        raw_dim = len(raw_vecs[0]) if raw_vecs else self.dimensions
        return [adapt_vector_dimensions(v, self.dimensions) for v in raw_vecs], raw_dim

    def _parse_ollama_embed(self, body: dict[str, Any]) -> tuple[list[list[float]], int]:
        raw_list = body.get("embeddings")
        if raw_list is None and "embedding" in body:
            raw_list = [body["embedding"]]
        raw_vecs = [[float(x) for x in item] for item in (raw_list or [])]
        raw_dim = len(raw_vecs[0]) if raw_vecs else self.dimensions
        return [adapt_vector_dimensions(v, self.dimensions) for v in raw_vecs], raw_dim

    def _provenance_label(self) -> str:
        provider = self.normalized_provider()
        if self._legacy_qwen3_provenance and provider == "ollama" and "qwen" in self.model.lower():
            return "qwen3"
        return provider

    async def _embed_chunk(
        self, chunk: list[str], *, is_query: bool = False
    ) -> list[EmbeddingResult]:
        """Embed a single batch chunk via persistent HTTP client with 3x retry."""
        provider = self.normalized_provider()
        if provider == "local_lexical":
            return [
                EmbeddingResult(
                    vector=lexical_hash_embedding(item, dimensions=self.dimensions),
                    dimensions=self.dimensions,
                    provider="local_lexical",
                    model="lexical-hash-v1",
                )
                for item in chunk
            ]

        formatted = [self.format_input(item, is_query=is_query) for item in chunk]

        async def _call() -> list[list[float]]:
            vectors, _ = await self._request_embeddings(formatted)
            if len(vectors) != len(chunk):
                raise ValueError(
                    f"Expected {len(chunk)} embeddings from endpoint, got {len(vectors)}"
                )
            return vectors

        try:
            vectors = await async_retry(
                _call,
                max_attempts=3,
                base_delay=0.15,
                operation_name=f"{provider}_embed_batch({self.model})",
            )
            prov = self._provenance_label()
            return [
                EmbeddingResult(
                    vector=vec,
                    dimensions=self.dimensions,
                    provider=prov,
                    model=self.model,
                )
                for vec in vectors
            ]
        except Exception as exc:  # noqa: BLE001
            _logger.warning(
                f"[onepam-api] Falling back to lexical embedding because {provider} failed: {exc}"
            )
            return [
                EmbeddingResult(
                    vector=lexical_hash_embedding(item, dimensions=self.dimensions),
                    dimensions=self.dimensions,
                    provider="lexical_fallback",
                    model="lexical-hash-v1",
                )
                for item in chunk
            ]

    async def embed_batch(
        self,
        texts: list[str],
        *,
        is_query: bool = False,
        batch_size: int = 32,
    ) -> list[EmbeddingResult]:
        """Generate L2-normalized embeddings across a batch of texts."""
        if not texts:
            return []
        effective_batch = max(1, batch_size)
        results: list[EmbeddingResult] = []
        for idx in range(0, len(texts), effective_batch):
            chunk = texts[idx : idx + effective_batch]
            results.extend(await self._embed_chunk(chunk, is_query=is_query))
        return results

    async def embed(self, text: str, *, is_query: bool = False) -> EmbeddingResult:
        """Generate a single L2-normalized embedding with 3x retry and lexical fallback."""
        results = await self.embed_batch([text], is_query=is_query)
        return results[0]

    async def list_models(self) -> list[str]:
        """Discover available embedding models or return preset sample models."""
        provider = self.normalized_provider()
        preset = get_embed_preset(provider)
        fallback_models = list(preset.sample_models) if preset else []
        if provider in {"local_lexical", "azure_openai", "voyage"}:
            return fallback_models

        base_url = self.resolved_base_url()
        if not base_url:
            return fallback_models

        headers = {"Content-Type": "application/json"}
        headers.update(parse_extra_headers(self.extra_headers))
        if provider == "gemini" and self.api_key:
            headers["x-goog-api-key"] = self.api_key
        elif self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"

        try:
            client = await self._get_client()
            if provider == "ollama":
                resp = await client.get(f"{self._ollama_root(base_url)}/api/tags", headers=headers)
                if resp.status_code == 200:
                    data = resp.json()
                    names = [
                        str(item["name"])
                        for item in (data.get("models") or [])
                        if isinstance(item, dict) and item.get("name")
                    ]
                    if names:
                        return sorted(dict.fromkeys(names))
            if provider == "gemini":
                resp = await client.get(f"{base_url}/models", headers=headers)
                resp.raise_for_status()
                data = resp.json()
                names = [
                    str(item["name"]).removeprefix("models/")
                    for item in (data.get("models") or [])
                    if isinstance(item, dict) and "embed" in str(item.get("name", "")).lower()
                ]
                return names or fallback_models

            resp = await client.get(f"{base_url}/models", headers=headers)
            resp.raise_for_status()
            data = resp.json()
            raw_items = data.get("data") if isinstance(data, dict) else data
            if isinstance(raw_items, list):
                names = [
                    str(item.get("id") or item.get("name"))
                    for item in raw_items
                    if isinstance(item, dict) and (item.get("id") or item.get("name"))
                ]
                if names:
                    return names[:200]
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-ai] Embed model discovery fallback for {provider}: {exc}")
        return fallback_models

    async def test_connection(self) -> dict[str, Any]:
        """Verify embedding endpoint connectivity and vector width safely."""
        provider = self.normalized_provider()
        base_url = self.resolved_base_url()
        if provider == "local_lexical":
            return {
                "ok": True,
                "provider": "local_lexical",
                "model": "lexical-hash-v1",
                "base_url": "",
                "latency_ms": 0,
                "vector_dimensions": self.dimensions,
                "raw_dimensions": self.dimensions,
                "detail": "Zero-network air-gapped lexical hashing active.",
            }
        started = time.perf_counter()
        try:
            vectors, raw_dim = await self._request_embeddings(["airlock connectivity probe"])
            latency_ms = int((time.perf_counter() - started) * 1000)
            return {
                "ok": True,
                "provider": provider,
                "model": self.model,
                "base_url": base_url,
                "latency_ms": latency_ms,
                "vector_dimensions": len(vectors[0]) if vectors else self.dimensions,
                "raw_dimensions": raw_dim,
                "detail": (
                    f"Connected in {latency_ms} ms "
                    f"(raw {raw_dim}-dim -> pgvector {self.dimensions}-dim)"
                ),
            }
        except Exception as exc:  # noqa: BLE001
            return {
                "ok": False,
                "provider": provider,
                "model": self.model,
                "base_url": base_url,
                "latency_ms": 0,
                "vector_dimensions": self.dimensions,
                "raw_dimensions": 0,
                "detail": f"{type(exc).__name__}: {exc}",
            }
