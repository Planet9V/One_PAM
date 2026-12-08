"""Tests for provider-agnostic LLM & Embedding adapters and Admin AI endpoints."""

from __future__ import annotations

import json
import math
from unittest.mock import AsyncMock, patch

import httpx
import pytest
from fastapi.testclient import TestClient

from onepam.ai.embed_client import UniversalEmbedder
from onepam.ai.llm_client import LLMProviderConfig, UniversalLLMClient
from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.factory import create_app


@pytest.mark.asyncio
async def test_universal_llm_all_provider_adapters() -> None:
    """Verify Ollama native, OpenRouter, Anthropic, Gemini, Azure, and 400 fallback adapters."""
    seen: list[tuple[str, dict[str, str], dict[str, object]]] = []
    fallback_attempt = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal fallback_attempt
        body = json.loads(request.content.decode("utf-8")) if request.content else {}
        seen.append((str(request.url), dict(request.headers), body))
        url = str(request.url)

        if url.endswith("/api/chat"):
            return httpx.Response(
                200,
                json={"message": {"content": '{"ok": true, "mode": "ollama_native"}'}},
            )
        if "anthropic.com/v1/messages" in url:
            return httpx.Response(
                200,
                json={
                    "content": [
                        {"type": "text", "text": '```json\n{"ok": true, "mode": "claude"}\n```'}
                    ]
                },
            )
        if "generativelanguage.googleapis.com" in url:
            return httpx.Response(
                200,
                json={
                    "candidates": [
                        {
                            "content": {
                                "parts": [{"text": '{"ok": true, "mode": "gemini"}'}]
                            }
                        }
                    ]
                },
            )
        if "openai.azure.com" in url:
            return httpx.Response(
                200,
                json={"choices": [{"message": {"content": '{"ok": true, "mode": "azure"}'}}]},
            )
        if "fallback.local" in url:
            fallback_attempt += 1
            if fallback_attempt == 1 and "response_format" in body:
                return httpx.Response(400, json={"error": "response_format unsupported"})
            return httpx.Response(
                200,
                json={
                    "choices": [
                        {
                            "message": {
                                "content": (
                                    "<think>reasoning</think>"
                                    '{"ok": true, "mode": "fallback"}'
                                )
                            }
                        }
                    ]
                },
            )
        return httpx.Response(
            200,
            json={"choices": [{"message": {"content": '{"ok": true, "mode": "openai"}'}}]},
        )

    transport = httpx.MockTransport(handler)
    client = UniversalLLMClient(
        client_factory=lambda **kw: httpx.AsyncClient(transport=transport, **kw)
    )

    # 1. Native Ollama root URL -> /api/chat
    res_ollama = await client.complete_json(
        config=LLMProviderConfig(
            provider="ollama", base_url="http://localhost:11434", model="llama3.3:70b"
        ),
        system_prompt="sys",
        user_prompt="usr",
    )
    assert res_ollama.parsed_json["mode"] == "ollama_native"

    # 2. OpenRouter sends HTTP-Referer & X-Title
    res_or = await client.complete_json(
        config=LLMProviderConfig(
            provider="openrouter",
            model="qwen/qwen3-32b",
            api_key="or-key-123",
            site_url="https://pam.utility.local",
            app_name="Utility Airlock",
        ),
        system_prompt="sys",
        user_prompt="usr",
    )
    assert res_or.parsed_json["ok"] is True
    assert seen[-1][0] == "https://openrouter.ai/api/v1/chat/completions"
    assert seen[-1][1]["http-referer"] == "https://pam.utility.local"
    assert seen[-1][1]["x-title"] == "Utility Airlock"
    assert seen[-1][1]["authorization"] == "Bearer or-key-123"

    # 3. Anthropic Messages API avoids duplicate /v1 & uses x-api-key
    res_claude = await client.complete_json(
        config=LLMProviderConfig(
            provider="anthropic",
            base_url="https://api.anthropic.com/v1",
            model="claude-sonnet-4-20250514",
            api_key="sk-ant-1",
        ),
        system_prompt="sys",
        user_prompt="usr",
    )
    assert res_claude.parsed_json["mode"] == "claude"
    assert seen[-1][0] == "https://api.anthropic.com/v1/messages"
    assert seen[-1][1]["x-api-key"] == "sk-ant-1"
    assert seen[-1][1]["anthropic-version"] == "2023-06-01"

    # 4. Google Gemini uses x-goog-api-key & :generateContent
    res_gem = await client.complete_json(
        config=LLMProviderConfig(
            provider="gemini", model="models/gemini-2.5-flash", api_key="gem-key-1"
        ),
        system_prompt="sys",
        user_prompt="usr",
    )
    assert res_gem.parsed_json["mode"] == "gemini"
    assert (
        seen[-1][0]
        == "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent"
    )
    assert seen[-1][1]["x-goog-api-key"] == "gem-key-1"

    # 5. Azure OpenAI uses deployment URL & api-key
    res_az = await client.complete_json(
        config=LLMProviderConfig(
            provider="azure_openai",
            base_url="https://plant.openai.azure.com",
            model="gpt-4o-mini",
            api_key="az-key",
            api_version="2024-10-21",
        ),
        system_prompt="sys",
        user_prompt="usr",
    )
    assert res_az.parsed_json["mode"] == "azure"
    assert (
        seen[-1][0]
        == "https://plant.openai.azure.com/openai/deployments/gpt-4o-mini/chat/completions?api-version=2024-10-21"
    )
    assert seen[-1][1]["api-key"] == "az-key"

    # 6. OpenAI-compatible 400 fallback retries without response_format and strips <think>
    res_fb = await client.complete_json(
        config=LLMProviderConfig(
            provider="openai_compatible",
            base_url="http://fallback.local/v1",
            model="custom-gguf",
        ),
        system_prompt="sys",
        user_prompt="usr",
    )
    assert res_fb.parsed_json["mode"] == "fallback"
    assert fallback_attempt == 2


@pytest.mark.asyncio
async def test_universal_embedder_adapters_padding_truncation_and_offline() -> None:
    """Verify Gemini, Ollama /api/embed fallback, dimension padding/truncation & local_lexical."""
    http_calls = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal http_calls
        http_calls += 1
        url = str(request.url)
        if url.endswith("/v1/embeddings"):
            return httpx.Response(404, json={"error": "not found"})
        if url.endswith("/api/embed"):
            return httpx.Response(200, json={"embeddings": [[3.0, 4.0] + [0.0] * 382]})
        if ":batchEmbedContents" in url:
            return httpx.Response(
                200,
                json={"embeddings": [{"values": [6.0, 8.0] + [0.0] * 1534}]},
            )
        return httpx.Response(200, json={"data": [{"index": 0, "embedding": [1.0, 0.0]}]})

    transport = httpx.MockTransport(handler)
    factory = lambda **kw: httpx.AsyncClient(transport=transport, **kw)  # noqa: E731

    # 1. Local lexical makes ZERO network calls
    offline = UniversalEmbedder(provider="local_lexical", dimensions=1024, client_factory=factory)
    res_off = await offline.embed("scada substation relay", is_query=True)
    assert res_off.provider == "local_lexical"
    assert len(res_off.vector) == 1024
    assert http_calls == 0

    # 2. Ollama /v1/embeddings 404 falls back to /api/embed and pads 384 -> 1024 L2 norm 1.0
    ollama = UniversalEmbedder(
        provider="ollama",
        base_url="http://localhost:11434/v1",
        model="nomic-embed-text",
        dimensions=1024,
        client_factory=factory,
    )
    assert ollama.format_input("valve status", is_query=True) == "valve status"
    res_ol = await ollama.embed("valve status", is_query=True)
    await ollama.close()
    assert res_ol.provider == "ollama"
    assert len(res_ol.vector) == 1024
    assert round(math.sqrt(sum(v * v for v in res_ol.vector)), 6) == 1.0
    assert round(res_ol.vector[0], 4) == 0.6

    # 3. Gemini :batchEmbedContents MRL truncates 1536 -> 1024 with unit norm
    gemini = UniversalEmbedder(
        provider="gemini",
        model="gemini-embedding-001",
        api_key="gem-secret",
        dimensions=1024,
        client_factory=factory,
    )
    res_gem = await gemini.embed("audit switch config")
    await gemini.close()
    assert res_gem.provider == "gemini"
    assert len(res_gem.vector) == 1024
    assert round(res_gem.vector[0], 4) == 0.6


def test_admin_ai_presets_test_models_and_hot_reload() -> None:
    """Verify Admin AI presets, /ai/test masked-key reuse, /ai/models, and hot-reload reset."""
    master_key = generate_master_key()
    settings = AirlockSettings(
        allowed_hosts=["testserver", "localhost"],
        master_key=master_key,
        database_url="",
        redis_url="",
        llm_api_key="saved-secret-key",
    )
    app = create_app(settings=settings)
    client = TestClient(app, base_url="http://localhost")

    with client:
        presets_res = client.get("/api/v1/admin/ai/presets")
        assert presets_res.status_code == 200
        body = presets_res.json()
        llm_ids = {p["id"] for p in body["llm"]}
        embed_ids = {p["id"] for p in body["embed"]}
        assert {"ollama", "openrouter", "anthropic", "gemini", "openai", "disabled"} <= llm_ids
        assert {"ollama", "openrouter", "gemini", "openai", "voyage", "local_lexical"} <= embed_ids

        # Test connection with masked "***" reuses saved llm_api_key
        captured_auth: list[str] = []

        async def _fake_complete(_self, *, config, **_kwargs):
            captured_auth.append(config.api_key)
            from onepam.ai.llm_client import LLMCompletionResult

            return LLMCompletionResult(
                content='{"ok": true}',
                parsed_json={"ok": True},
                provider=config.normalized_provider(),
                model=config.resolved_model(),
                latency_ms=12,
            )

        with patch(
            "onepam.ai.llm_client.UniversalLLMClient.complete_json",
            new=_fake_complete,
        ):
            probe = client.post(
                "/api/v1/admin/ai/test",
                json={
                    "kind": "llm",
                    "provider": "openrouter",
                    "model": "anthropic/claude-sonnet-4",
                    "api_key": "***",
                },
            )
            assert probe.status_code == 200
            assert probe.json()["ok"] is True
            assert captured_auth == ["saved-secret-key"]

        with patch(
            "onepam.ai.llm_client.UniversalLLMClient.list_models",
            new=AsyncMock(return_value=["qwen/qwen3-32b", "anthropic/claude-sonnet-4"]),
        ):
            models_res = client.post(
                "/api/v1/admin/ai/models",
                json={"kind": "llm", "provider": "openrouter"},
            )
            assert models_res.status_code == 200
            assert "qwen/qwen3-32b" in models_res.json()["models"]

        # Reject invalid provider & malformed extra_headers
        bad_prov = client.put(
            "/api/v1/admin/settings",
            json={"settings": {"llm_provider": "nonexistent"}},
        )
        assert bad_prov.status_code == 400

        bad_hdrs = client.put(
            "/api/v1/admin/settings",
            json={"settings": {"llm_extra_headers": "{bad json"}},
        )
        assert bad_hdrs.status_code == 400

        # Trip LLM circuit breaker, then hot-reload AI settings -> circuit breaker resets
        app.state.airlock.sequence_monitor.consecutive_llm_failures = 3
        app.state.airlock.sequence_monitor.circuit_open = True

        upd = client.put(
            "/api/v1/admin/settings",
            json={
                "settings": {
                    "llm_provider": "openrouter",
                    "llm_model": "anthropic/claude-sonnet-4",
                    "embed_provider": "local_lexical",
                }
            },
        )
        assert upd.status_code == 200
        assert "llm" in upd.json()["hot_reloaded"]
        assert "embedder" in upd.json()["hot_reloaded"]
        assert app.state.airlock.sequence_monitor.circuit_open is False
        assert app.state.airlock.search_store.embedder.normalized_provider() == "local_lexical"
