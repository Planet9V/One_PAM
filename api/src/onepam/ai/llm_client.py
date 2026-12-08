"""Provider-agnostic async LLM client supporting local and cloud inference endpoints."""

from __future__ import annotations

import json
import time
from collections.abc import Callable
from typing import Any

import httpx
from pydantic import BaseModel, Field

from onepam.ai.providers import (
    LLM_PROVIDER_PRESETS,
    build_ssl_context,
    get_llm_preset,
    parse_extra_headers,
)
from onepam.core.logging import get_logger
from onepam.core.retry import async_retry

_logger = get_logger(__name__)


class LLMProviderConfig(BaseModel):
    """Runtime configuration for calling a Tier-2 or diagnostic LLM provider."""

    provider: str = "openai_compatible"
    base_url: str = ""
    model: str = "qwen3:8b"
    api_key: str = ""
    api_version: str = ""
    extra_headers: str | dict[str, str] = Field(default="")
    site_url: str = ""
    app_name: str = "Eigenia Airlock"
    timeout_seconds: float = 8.0
    verify_ssl: bool = True
    extra_ca_pems: list[str] = Field(default_factory=list)

    def normalized_provider(self) -> str:
        """Return canonical lowercase provider identifier."""
        raw = (self.provider or "openai_compatible").strip().lower()
        return raw if raw in LLM_PROVIDER_PRESETS else "openai_compatible"

    def resolved_base_url(self) -> str:
        """Resolve explicit ``base_url`` or fallback to preset default URL if set."""
        explicit = self.base_url.strip().rstrip("/")
        if explicit:
            return explicit
        preset = get_llm_preset(self.normalized_provider())
        if preset and preset.id not in {"disabled", "openai_compatible"}:
            return preset.default_base_url.rstrip("/")
        return ""

    def resolved_model(self) -> str:
        """Resolve explicit ``model`` or preset default model."""
        explicit = self.model.strip()
        if explicit:
            return explicit
        preset = get_llm_preset(self.normalized_provider())
        return preset.default_model if preset else ""

    def resolved_api_version(self) -> str:
        """Resolve API version for Anthropic / Azure OpenAI endpoints."""
        explicit = self.api_version.strip()
        if explicit:
            return explicit
        preset = get_llm_preset(self.normalized_provider())
        return preset.default_api_version if preset else ""


class LLMCompletionResult(BaseModel):
    """Normalized JSON-oriented completion result returned by ``UniversalLLMClient``."""

    content: str
    parsed_json: dict[str, Any] = Field(default_factory=dict)
    provider: str
    model: str
    latency_ms: int = 0


def _strip_reasoning_and_fences(raw_content: str) -> str:
    """Remove model thinking tags and Markdown code fences around JSON output."""
    text = raw_content.strip()
    if "</think>" in text:
        text = text.split("</think>", 1)[1].strip()
    if text.startswith("```"):
        lines = text.splitlines()
        if len(lines) >= 2 and lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip().startswith("```"):
            lines = lines[:-1]
        text = "\n".join(lines).strip()
    if "{" in text and "}" in text:
        text = text[text.find("{") : text.rfind("}") + 1]
    return text


class _NonTransientHTTPError(RuntimeError):
    """Sentinel wrapper so client 4xx validation errors bypass 3x retry."""

    def __init__(self, original: Exception) -> None:
        self.original = original
        super().__init__(str(original))


def _is_transient_http_error(exc: Exception) -> bool:
    """Return True for network errors or 5xx/429 responses worth retrying."""
    if isinstance(exc, httpx.HTTPStatusError):
        code = exc.response.status_code
        return code == 429 or code >= 500
    return isinstance(exc, (httpx.TransportError, httpx.TimeoutException, ConnectionError))


class UniversalLLMClient:
    """Multi-provider async JSON completion & discovery client using ``httpx``."""

    def __init__(
        self,
        *,
        client_factory: Callable[..., httpx.AsyncClient] | None = None,
    ) -> None:
        """Initialize client wrapper with optional HTTP client factory for testing."""
        self._client_factory = client_factory

    def _new_client(self, config: LLMProviderConfig) -> httpx.AsyncClient:
        verify = build_ssl_context(config.verify_ssl, config.extra_ca_pems)
        kwargs: dict[str, Any] = {"timeout": config.timeout_seconds, "verify": verify}
        if self._client_factory is not None:
            return self._client_factory(**kwargs)
        return httpx.AsyncClient(**kwargs)

    @staticmethod
    def _build_base_headers(config: LLMProviderConfig) -> dict[str, str]:
        headers = {"Content-Type": "application/json"}
        headers.update(parse_extra_headers(config.extra_headers))
        return headers

    @staticmethod
    def _is_native_ollama_url(base_url: str) -> bool:
        lowered = base_url.rstrip("/").lower()
        return lowered.endswith("/api") or not lowered.endswith("/v1")

    @staticmethod
    def _ollama_root(base_url: str) -> str:
        clean = base_url.rstrip("/")
        if clean.lower().endswith("/v1"):
            return clean[:-3]
        if clean.lower().endswith("/api"):
            return clean[:-4]
        return clean

    async def complete_json(
        self,
        *,
        config: LLMProviderConfig,
        system_prompt: str,
        user_prompt: str,
        temperature: float = 0.0,
    ) -> LLMCompletionResult:
        """Invoke the configured LLM provider and return structured JSON content."""
        provider = config.normalized_provider()
        if provider == "disabled":
            raise RuntimeError("LLM provider is set to disabled")

        base_url = config.resolved_base_url()
        if not base_url:
            raise RuntimeError(f"Base URL is not configured for LLM provider '{provider}'")

        model = config.resolved_model()
        if not model:
            raise RuntimeError(f"Model is not configured for LLM provider '{provider}'")

        headers = self._build_base_headers(config)
        started = time.perf_counter()

        async def _dispatch() -> str:
            async with self._new_client(config) as client:
                if provider == "anthropic":
                    return await self._call_anthropic(
                        client,
                        base_url=base_url,
                        model=model,
                        api_key=config.api_key.strip(),
                        api_version=config.resolved_api_version() or "2023-06-01",
                        headers=headers,
                        system_prompt=system_prompt,
                        user_prompt=user_prompt,
                        temperature=temperature,
                    )
                if provider == "gemini":
                    return await self._call_gemini(
                        client,
                        base_url=base_url,
                        model=model,
                        api_key=config.api_key.strip(),
                        headers=headers,
                        system_prompt=system_prompt,
                        user_prompt=user_prompt,
                        temperature=temperature,
                    )
                if provider == "azure_openai":
                    return await self._call_azure(
                        client,
                        base_url=base_url,
                        model=model,
                        api_key=config.api_key.strip(),
                        api_version=config.resolved_api_version() or "2024-10-21",
                        headers=headers,
                        system_prompt=system_prompt,
                        user_prompt=user_prompt,
                        temperature=temperature,
                    )
                if provider == "ollama" and self._is_native_ollama_url(base_url):
                    return await self._call_ollama_native(
                        client,
                        base_url=base_url,
                        model=model,
                        api_key=config.api_key.strip(),
                        headers=headers,
                        system_prompt=system_prompt,
                        user_prompt=user_prompt,
                        temperature=temperature,
                    )
                return await self._call_openai_compatible(
                    client,
                    provider=provider,
                    base_url=base_url,
                    model=model,
                    api_key=config.api_key.strip(),
                    site_url=config.site_url.strip(),
                    app_name=config.app_name.strip() or "Eigenia Airlock",
                    headers=headers,
                    system_prompt=system_prompt,
                    user_prompt=user_prompt,
                    temperature=temperature,
                )

        async def _retryable() -> str:
            try:
                return await _dispatch()
            except Exception as exc:  # noqa: BLE001
                if not _is_transient_http_error(exc):
                    raise _NonTransientHTTPError(exc) from exc
                raise

        try:
            raw_content = await async_retry(
                _retryable,
                max_attempts=3,
                base_delay=0.15,
                operation_name=f"llm_{provider}({model})",
            )
        except _NonTransientHTTPError as wrapper:
            raise wrapper.original from wrapper

        latency_ms = int((time.perf_counter() - started) * 1000)
        cleaned = _strip_reasoning_and_fences(raw_content)
        parsed = json.loads(cleaned)
        if not isinstance(parsed, dict):
            raise ValueError("LLM response did not decode to a JSON object")
        return LLMCompletionResult(
            content=cleaned,
            parsed_json=parsed,
            provider=provider,
            model=model,
            latency_ms=latency_ms,
        )

    async def _call_anthropic(
        self,
        client: httpx.AsyncClient,
        *,
        base_url: str,
        model: str,
        api_key: str,
        api_version: str,
        headers: dict[str, str],
        system_prompt: str,
        user_prompt: str,
        temperature: float,
    ) -> str:
        req_headers = dict(headers)
        if api_key:
            req_headers["x-api-key"] = api_key
        req_headers.setdefault("anthropic-version", api_version)
        endpoint = f"{base_url}/messages" if base_url.endswith("/v1") else f"{base_url}/v1/messages"
        payload = {
            "model": model,
            "max_tokens": 512,
            "temperature": temperature,
            "system": system_prompt,
            "messages": [{"role": "user", "content": user_prompt}],
        }
        resp = await client.post(endpoint, headers=req_headers, json=payload)
        resp.raise_for_status()
        body = resp.json()
        blocks = body.get("content") or []
        return "".join(
            str(b.get("text", ""))
            for b in blocks
            if isinstance(b, dict) and b.get("type") == "text"
        )

    async def _call_gemini(
        self,
        client: httpx.AsyncClient,
        *,
        base_url: str,
        model: str,
        api_key: str,
        headers: dict[str, str],
        system_prompt: str,
        user_prompt: str,
        temperature: float,
    ) -> str:
        req_headers = dict(headers)
        if api_key:
            req_headers["x-goog-api-key"] = api_key
        clean_model = model.removeprefix("models/")
        endpoint = f"{base_url}/models/{clean_model}:generateContent"
        payload = {
            "systemInstruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
            "generationConfig": {
                "temperature": temperature,
                "responseMimeType": "application/json",
            },
        }
        resp = await client.post(endpoint, headers=req_headers, json=payload)
        resp.raise_for_status()
        body = resp.json()
        parts = body["candidates"][0]["content"]["parts"]
        return "".join(str(p.get("text", "")) for p in parts if isinstance(p, dict))

    async def _call_azure(
        self,
        client: httpx.AsyncClient,
        *,
        base_url: str,
        model: str,
        api_key: str,
        api_version: str,
        headers: dict[str, str],
        system_prompt: str,
        user_prompt: str,
        temperature: float,
    ) -> str:
        req_headers = dict(headers)
        if api_key:
            req_headers["api-key"] = api_key
        endpoint = (
            f"{base_url}/openai/deployments/{model}/chat/completions?api-version={api_version}"
        )
        payload = {
            "temperature": temperature,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        }
        resp = await client.post(endpoint, headers=req_headers, json=payload)
        if resp.status_code in {400, 422}:
            payload.pop("response_format", None)
            resp = await client.post(endpoint, headers=req_headers, json=payload)
        resp.raise_for_status()
        body = resp.json()
        return str(body["choices"][0]["message"]["content"])

    async def _call_ollama_native(
        self,
        client: httpx.AsyncClient,
        *,
        base_url: str,
        model: str,
        api_key: str,
        headers: dict[str, str],
        system_prompt: str,
        user_prompt: str,
        temperature: float,
    ) -> str:
        req_headers = dict(headers)
        if api_key:
            req_headers["Authorization"] = f"Bearer {api_key}"
        endpoint = f"{self._ollama_root(base_url)}/api/chat"
        payload = {
            "model": model,
            "stream": False,
            "format": "json",
            "options": {"temperature": temperature},
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        }
        resp = await client.post(endpoint, headers=req_headers, json=payload)
        resp.raise_for_status()
        body = resp.json()
        msg = body.get("message") or {}
        return str(msg.get("content", ""))

    async def _call_openai_compatible(
        self,
        client: httpx.AsyncClient,
        *,
        provider: str,
        base_url: str,
        model: str,
        api_key: str,
        site_url: str,
        app_name: str,
        headers: dict[str, str],
        system_prompt: str,
        user_prompt: str,
        temperature: float,
    ) -> str:
        req_headers = dict(headers)
        if api_key:
            req_headers["Authorization"] = f"Bearer {api_key}"
        if provider == "openrouter":
            req_headers.setdefault("HTTP-Referer", site_url or "https://airlock.eigenia.local")
            req_headers.setdefault("X-Title", app_name or "Eigenia Airlock")

        endpoint = f"{base_url}/chat/completions"
        payload: dict[str, Any] = {
            "model": model,
            "temperature": temperature,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        }
        resp = await client.post(endpoint, headers=req_headers, json=payload)
        if resp.status_code in {400, 422}:
            payload.pop("response_format", None)
            resp = await client.post(endpoint, headers=req_headers, json=payload)
        resp.raise_for_status()
        body = resp.json()
        return str(body["choices"][0]["message"]["content"])

    async def list_models(self, config: LLMProviderConfig) -> list[str]:
        """Discover models available from the configured LLM endpoint or preset list."""
        provider = config.normalized_provider()
        preset = get_llm_preset(provider)
        fallback_models = list(preset.sample_models) if preset else []
        if provider in {"disabled", "anthropic", "azure_openai"}:
            return fallback_models

        base_url = config.resolved_base_url()
        if not base_url:
            return fallback_models

        headers = self._build_base_headers(config)
        api_key = config.api_key.strip()
        if provider == "gemini" and api_key:
            headers["x-goog-api-key"] = api_key
        elif api_key:
            headers["Authorization"] = f"Bearer {api_key}"

        try:
            async with self._new_client(config) as client:
                if provider == "ollama":
                    root = self._ollama_root(base_url)
                    resp = await client.get(f"{root}/api/tags", headers=headers)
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
                        if isinstance(item, dict) and item.get("name")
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
            _logger.warning(f"[onepam-ai] Model discovery fallback for {provider}: {exc}")
        return fallback_models

    async def test_connection(self, config: LLMProviderConfig) -> dict[str, Any]:
        """Run a lightweight diagnostic prompt against the configured LLM provider."""
        provider = config.normalized_provider()
        base_url = config.resolved_base_url()
        model = config.resolved_model()
        if provider == "disabled":
            return {
                "ok": True,
                "provider": provider,
                "model": "",
                "base_url": "",
                "latency_ms": 0,
                "detail": "Tier-2 LLM disabled; deterministic Tier-1A/1B sentinel rules active.",
            }
        try:
            res = await self.complete_json(
                config=config,
                system_prompt='Respond ONLY with JSON: {"ok": true}',
                user_prompt='Return {"ok": true} to confirm connectivity.',
                temperature=0.0,
            )
            return {
                "ok": True,
                "provider": res.provider,
                "model": res.model,
                "base_url": base_url,
                "latency_ms": res.latency_ms,
                "detail": f"Connected cleanly in {res.latency_ms} ms",
            }
        except Exception as exc:  # noqa: BLE001
            return {
                "ok": False,
                "provider": provider,
                "model": model,
                "base_url": base_url,
                "latency_ms": 0,
                "detail": f"{type(exc).__name__}: {exc}",
            }
