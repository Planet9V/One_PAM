import { afterEach, describe, expect, it, vi } from "vitest";
import { discoverAiModels, fetchAiPresets, testAiProvider } from "@/lib/api";

function mockOkJson(payload: unknown) {
  const fn = vi.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => payload,
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

describe("Airlock v2.2.1 Multi-Provider AI API Contracts", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("fetches LLM and embedding provider presets", async () => {
    const mockFetch = mockOkJson({
      llm: [{ id: "openrouter", label: "OpenRouter" }],
      embed: [{ id: "local_lexical", label: "Local Lexical" }],
    });
    const res = await fetchAiPresets();
    expect(mockFetch).toHaveBeenCalledWith(
      "/api/backend/api/v1/admin/ai/presets",
      expect.objectContaining({ credentials: "include" })
    );
    expect(res.llm[0]?.id).toBe("openrouter");
    expect(res.embed[0]?.id).toBe("local_lexical");
  });

  it("posts draft probe overrides to /api/v1/admin/ai/test", async () => {
    const mockFetch = mockOkJson({
      ok: true,
      provider: "anthropic",
      model: "claude-sonnet-4-20250514",
      base_url: "https://api.anthropic.com",
      latency_ms: 42,
      detail: "Connected cleanly in 42 ms",
    });
    const res = await testAiProvider({
      kind: "llm",
      provider: "anthropic",
      model: "claude-sonnet-4-20250514",
      api_key: "sk-ant-test",
    });
    expect(mockFetch).toHaveBeenCalledWith(
      "/api/backend/api/v1/admin/ai/test",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          kind: "llm",
          provider: "anthropic",
          model: "claude-sonnet-4-20250514",
          api_key: "sk-ant-test",
        }),
      })
    );
    expect(res.ok).toBe(true);
    expect(res.latency_ms).toBe(42);
  });

  it("discovers models via /api/v1/admin/ai/models", async () => {
    const mockFetch = mockOkJson({
      ok: true,
      kind: "embed",
      provider: "ollama",
      models: ["qwen3-embedding:0.6b", "nomic-embed-text"],
    });
    const res = await discoverAiModels({
      kind: "embed",
      provider: "ollama",
      base_url: "http://localhost:11434/v1",
    });
    expect(mockFetch).toHaveBeenCalledWith(
      "/api/backend/api/v1/admin/ai/models",
      expect.objectContaining({ method: "POST" })
    );
    expect(res.models).toContain("nomic-embed-text");
  });
});
