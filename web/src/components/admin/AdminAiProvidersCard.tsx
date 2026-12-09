"use client";

import React, { useEffect, useState } from "react";
import { Cpu, PlugZap, RefreshCw, Save, Sparkles } from "lucide-react";
import { DataState } from "@/components/shared/DataState";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  useAdminSettingsQuery,
  useAiPresetsQuery,
  useDiscoverAiModelsMutation,
  useTestAiProviderMutation,
  useUpdateAdminSettingsMutation,
} from "@/hooks/useAirlockQueries";
import { AiProviderPreset, AiTestResponse } from "@/lib/api";

interface SectionDraft {
  provider: string;
  base_url: string;
  model: string;
  api_key: string;
  api_version: string;
  extra_headers: string;
  timeout_seconds: string;
  site_url: string;
  app_name: string;
  query_instruct: string;
}

const EMPTY_DRAFT: SectionDraft = {
  provider: "ollama",
  base_url: "",
  model: "",
  api_key: "",
  api_version: "",
  extra_headers: "",
  timeout_seconds: "8",
  site_url: "",
  app_name: "Eigenia Airlock",
  query_instruct: "",
};

function readAiStr(ai: Record<string, unknown>, key: string, fallback = ""): string {
  const val = ai[key];
  if (val === null || val === undefined) return fallback;
  return String(val);
}

export function AdminAiProvidersCard() {
  const settingsQuery = useAdminSettingsQuery();
  const presetsQuery = useAiPresetsQuery();
  const updateSettings = useUpdateAdminSettingsMutation();
  const testAi = useTestAiProviderMutation();
  const discoverModels = useDiscoverAiModelsMutation();

  const [llm, setLlm] = useState<SectionDraft>({ ...EMPTY_DRAFT });
  const [embed, setEmbed] = useState<SectionDraft>({
    ...EMPTY_DRAFT,
    timeout_seconds: "15",
  });
  const [llmModels, setLlmModels] = useState<string[]>([]);
  const [embedModels, setEmbedModels] = useState<string[]>([]);
  const [conciergeEnabled, setConciergeEnabled] = useState<boolean>(true);
  const [llmTestResult, setLlmTestResult] = useState<AiTestResponse | null>(null);
  const [embedTestResult, setEmbedTestResult] = useState<AiTestResponse | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const llmPresets: AiProviderPreset[] = presetsQuery.data?.llm ?? [];
  const embedPresets: AiProviderPreset[] = presetsQuery.data?.embed ?? [];

  useEffect(() => {
    const ai = settingsQuery.data?.categories?.ai;
    if (!ai) return;
    setLlm({
      provider: readAiStr(ai, "llm_provider", "openai_compatible"),
      base_url: readAiStr(ai, "llm_base_url", ""),
      model: readAiStr(ai, "llm_model", "qwen3:8b"),
      api_key: readAiStr(ai, "llm_api_key", ""),
      api_version: readAiStr(ai, "llm_api_version", ""),
      extra_headers: readAiStr(ai, "llm_extra_headers", ""),
      timeout_seconds: readAiStr(ai, "llm_timeout_seconds", "8"),
      site_url: readAiStr(ai, "llm_site_url", ""),
      app_name: readAiStr(ai, "llm_app_name", "Eigenia Airlock"),
      query_instruct: "",
    });
    setEmbed({
      provider: readAiStr(ai, "embed_provider", "ollama"),
      base_url: readAiStr(ai, "embed_base_url", ""),
      model: readAiStr(ai, "embed_model", "qwen3-embedding:0.6b"),
      api_key: readAiStr(ai, "embed_api_key", ""),
      api_version: readAiStr(ai, "embed_api_version", ""),
      extra_headers: readAiStr(ai, "embed_extra_headers", ""),
      timeout_seconds: readAiStr(ai, "embed_timeout_seconds", "15"),
      site_url: "",
      app_name: "",
      query_instruct: readAiStr(ai, "embed_query_instruct", ""),
    });
    const rawConcierge = ai.ai_concierge_enabled;
    setConciergeEnabled(rawConcierge === undefined ? true : Boolean(rawConcierge));
  }, [settingsQuery.data]);

  const activeLlmPreset = llmPresets.find((p) => p.id === llm.provider) ?? null;
  const activeEmbedPreset = embedPresets.find((p) => p.id === embed.provider) ?? null;

  const handleSelectLlmPreset = (providerId: string) => {
    const preset = llmPresets.find((p) => p.id === providerId);
    setLlmTestResult(null);
    setLlmModels(preset?.sample_models ?? []);
    setLlm((prev) => ({
      ...prev,
      provider: providerId,
      base_url: preset ? preset.default_base_url : prev.base_url,
      model: preset ? preset.default_model : prev.model,
      api_version: preset ? (preset.default_api_version ?? "") : "",
      api_key: preset && !preset.requires_api_key ? "" : prev.api_key === "***" ? "" : prev.api_key,
    }));
  };

  const handleSelectEmbedPreset = (providerId: string) => {
    const preset = embedPresets.find((p) => p.id === providerId);
    setEmbedTestResult(null);
    setEmbedModels(preset?.sample_models ?? []);
    setEmbed((prev) => ({
      ...prev,
      provider: providerId,
      base_url: preset ? preset.default_base_url : prev.base_url,
      model: preset ? preset.default_model : prev.model,
      api_version: preset ? (preset.default_api_version ?? "") : "",
      query_instruct: preset?.default_query_instruct ?? prev.query_instruct,
      api_key: preset && !preset.requires_api_key ? "" : prev.api_key === "***" ? "" : prev.api_key,
    }));
  };

  const handleFetchModels = async (kind: "llm" | "embed") => {
    const draft = kind === "llm" ? llm : embed;
    const res = await discoverModels.mutateAsync({
      kind,
      provider: draft.provider,
      base_url: draft.base_url,
      model: draft.model,
      api_key: draft.api_key,
      api_version: draft.api_version,
      extra_headers: draft.extra_headers,
      timeout_seconds: Number(draft.timeout_seconds) || 10,
    });
    if (kind === "llm") {
      setLlmModels(res.models);
    } else {
      setEmbedModels(res.models);
    }
  };

  const handleTest = async (kind: "llm" | "embed") => {
    const draft = kind === "llm" ? llm : embed;
    const res = await testAi.mutateAsync({
      kind,
      provider: draft.provider,
      base_url: draft.base_url,
      model: draft.model,
      api_key: draft.api_key,
      api_version: draft.api_version,
      extra_headers: draft.extra_headers,
      site_url: draft.site_url,
      app_name: draft.app_name,
      timeout_seconds: Number(draft.timeout_seconds) || 10,
      query_instruct: draft.query_instruct,
    });
    if (kind === "llm") {
      setLlmTestResult(res);
    } else {
      setEmbedTestResult(res);
    }
  };

  const handleSaveAi = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveNotice(null);
    setSaveError(null);
    const payload: Record<string, unknown> = {
      llm_provider: llm.provider,
      llm_base_url: llm.base_url,
      llm_model: llm.model,
      llm_api_version: llm.api_version,
      llm_extra_headers: llm.extra_headers,
      llm_site_url: llm.site_url,
      llm_app_name: llm.app_name,
      llm_timeout_seconds: llm.timeout_seconds,
      embed_provider: embed.provider,
      embed_base_url: embed.base_url,
      embed_model: embed.model,
      embed_api_version: embed.api_version,
      embed_extra_headers: embed.extra_headers,
      embed_query_instruct: embed.query_instruct,
      embed_timeout_seconds: embed.timeout_seconds,
      ai_concierge_enabled: conciergeEnabled,
    };
    if (llm.api_key !== "***") payload.llm_api_key = llm.api_key;
    if (embed.api_key !== "***") payload.embed_api_key = embed.api_key;

    try {
      const res = await updateSettings.mutateAsync(payload);
      setSaveNotice(
        `Saved & hot-reloaded AI providers (${res.hot_reloaded.join(", ") || "persisted"}).`
      );
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Failed to save AI provider settings.");
    }
  };

  const llmChipOptions = Array.from(
    new Set([...(llmModels.length > 0 ? llmModels : []), ...(activeLlmPreset?.sample_models ?? [])])
  ).slice(0, 8);
  const embedChipOptions = Array.from(
    new Set([
      ...(embedModels.length > 0 ? embedModels : []),
      ...(activeEmbedPreset?.sample_models ?? []),
    ])
  ).slice(0, 8);

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Sparkles className="size-4 text-dutchOrange" />
            AI &amp; Embedding Providers (Local Ollama / vLLM / OpenRouter / Claude / Gemini / OpenAI)
          </CardTitle>
          <div className="flex flex-wrap gap-1.5">
            <Badge variant="default">Zero Vendor Lock-In</Badge>
            <Badge variant="accent">Hot-Reload</Badge>
          </div>
        </div>
      </CardHeader>
      <CardContent className="gap-4">
        <DataState
          isLoading={settingsQuery.isLoading || presetsQuery.isLoading}
          error={settingsQuery.error ?? presetsQuery.error}
          onRetry={() => {
            void settingsQuery.refetch();
            void presetsQuery.refetch();
          }}
        >
          <form onSubmit={handleSaveAi} className="flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-hairline bg-canvas p-3.5">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-primary">
                  <span>Enable Airlock Concierge Crew (Agentic Mode)</span>
                  <Badge variant={conciergeEnabled ? "success" : "default"}>
                    {conciergeEnabled ? "Enabled" : "Disabled"}
                  </Badge>
                </div>
                <p className="text-[11px] text-secondary">
                  Runs multi-thread specialists across OpenRouter, Ollama, vLLM, LM Studio, or offline fallback with human-confirmed actions.
                </p>
              </div>
              <label className="flex items-center gap-2 text-xs font-medium text-primary cursor-pointer">
                <input
                  type="checkbox"
                  checked={conciergeEnabled}
                  onChange={async (e) => {
                    const nextVal = e.target.checked;
                    setConciergeEnabled(nextVal);
                    try {
                      await updateSettings.mutateAsync({ ai_concierge_enabled: nextVal });
                      setSaveNotice(
                        `Airlock Concierge Crew ${nextVal ? "enabled" : "disabled"} and hot-reloaded.`
                      );
                    } catch (err) {
                      setSaveError(
                        err instanceof Error ? err.message : "Failed to update Concierge toggle."
                      );
                    }
                  }}
                />
                <span>{conciergeEnabled ? "Active" : "Off (Read-Only Fallback)"}</span>
              </label>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="flex flex-col gap-3 rounded-md border border-hairline bg-subtle p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-primary">
                    <Cpu className="size-3.5 text-dutchOrange" />
                    Tier-2 Sentinel LLM
                  </span>
                  {activeLlmPreset && (
                    <Badge variant="default">{activeLlmPreset.deployment}</Badge>
                  )}
                </div>

                <Field>
                  <FieldLabel>LLM Provider Preset</FieldLabel>
                  <Select value={llm.provider} onValueChange={handleSelectLlmPreset}>
                    <SelectTrigger aria-label="LLM Provider Preset">
                      <SelectValue placeholder="Choose LLM provider" />
                    </SelectTrigger>
                    <SelectContent>
                      {llmPresets.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {activeLlmPreset && (
                    <span className="text-[11px] text-muted">{activeLlmPreset.notes}</span>
                  )}
                </Field>

                <div className="grid gap-3 sm:grid-cols-2">
                  <Field>
                    <FieldLabel>Base URL</FieldLabel>
                    <Input
                      value={llm.base_url}
                      disabled={llm.provider === "disabled"}
                      placeholder="https://openrouter.ai/api/v1"
                      onChange={(e) => setLlm((p) => ({ ...p, base_url: e.target.value }))}
                    />
                  </Field>
                  <Field>
                    <FieldLabel>Model ID</FieldLabel>
                    <Input
                      value={llm.model}
                      disabled={llm.provider === "disabled"}
                      placeholder="qwen/qwen3-32b"
                      onChange={(e) => setLlm((p) => ({ ...p, model: e.target.value }))}
                    />
                  </Field>
                </div>

                {llmChipOptions.length > 0 && llm.provider !== "disabled" && (
                  <div className="flex flex-wrap gap-1">
                    {llmChipOptions.map((m) => (
                      <Button
                        key={m}
                        type="button"
                        size="sm"
                        variant={llm.model === m ? "default" : "outline"}
                        className="h-6 px-2 font-mono text-[10px]"
                        onClick={() => setLlm((p) => ({ ...p, model: m }))}
                      >
                        {m}
                      </Button>
                    ))}
                  </div>
                )}

                <div className="grid gap-3 sm:grid-cols-2">
                  <Field>
                    <FieldLabel>API Key (Encrypted at Rest)</FieldLabel>
                    <Input
                      type="password"
                      value={llm.api_key}
                      disabled={llm.provider === "disabled"}
                      placeholder={
                        activeLlmPreset?.requires_api_key
                          ? "sk-... or *** (unchanged)"
                          : "Optional for local endpoints"
                      }
                      onChange={(e) => setLlm((p) => ({ ...p, api_key: e.target.value }))}
                    />
                  </Field>
                  <Field>
                    <FieldLabel>Timeout (sec)</FieldLabel>
                    <Input
                      value={llm.timeout_seconds}
                      onChange={(e) => setLlm((p) => ({ ...p, timeout_seconds: e.target.value }))}
                    />
                  </Field>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <Field>
                    <FieldLabel>API Version (Anthropic / Azure)</FieldLabel>
                    <Input
                      value={llm.api_version}
                      placeholder="2023-06-01 or 2024-10-21"
                      onChange={(e) => setLlm((p) => ({ ...p, api_version: e.target.value }))}
                    />
                  </Field>
                  <Field>
                    <FieldLabel>Extra Headers (JSON)</FieldLabel>
                    <Input
                      value={llm.extra_headers}
                      placeholder='{"HTTP-Referer":"https://..."}'
                      onChange={(e) => setLlm((p) => ({ ...p, extra_headers: e.target.value }))}
                    />
                  </Field>
                </div>

                {llm.provider === "openrouter" && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field>
                      <FieldLabel>OpenRouter HTTP-Referer</FieldLabel>
                      <Input
                        value={llm.site_url}
                        placeholder="https://airlock.company.local"
                        onChange={(e) => setLlm((p) => ({ ...p, site_url: e.target.value }))}
                      />
                    </Field>
                    <Field>
                      <FieldLabel>OpenRouter X-Title</FieldLabel>
                      <Input
                        value={llm.app_name}
                        placeholder="Eigenia Airlock"
                        onChange={(e) => setLlm((p) => ({ ...p, app_name: e.target.value }))}
                      />
                    </Field>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={testAi.isPending}
                    onClick={() => void handleTest("llm")}
                  >
                    <PlugZap className="size-3.5" data-icon="inline-start" />
                    Test LLM Connection
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={discoverModels.isPending || llm.provider === "disabled"}
                    onClick={() => void handleFetchModels("llm")}
                  >
                    <RefreshCw className="size-3.5" data-icon="inline-start" />
                    Fetch Models
                  </Button>
                </div>

                {llmTestResult && (
                  <Alert variant={llmTestResult.ok ? "info" : "destructive"}>
                    <AlertDescription className="text-xs">
                      <strong>{llmTestResult.ok ? "LLM OK:" : "LLM Error:"}</strong>{" "}
                      {llmTestResult.detail}
                    </AlertDescription>
                  </Alert>
                )}
              </div>

              <div className="flex flex-col gap-3 rounded-md border border-hairline bg-subtle p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-primary">
                    <Sparkles className="size-3.5 text-dutchOrange" />
                    Semantic Search Embeddings
                  </span>
                  {activeEmbedPreset && (
                    <Badge variant="default">{activeEmbedPreset.deployment}</Badge>
                  )}
                </div>

                <Field>
                  <FieldLabel>Embedding Provider Preset</FieldLabel>
                  <Select value={embed.provider} onValueChange={handleSelectEmbedPreset}>
                    <SelectTrigger aria-label="Embedding Provider Preset">
                      <SelectValue placeholder="Choose embedding provider" />
                    </SelectTrigger>
                    <SelectContent>
                      {embedPresets.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {activeEmbedPreset && (
                    <span className="text-[11px] text-muted">{activeEmbedPreset.notes}</span>
                  )}
                </Field>

                <div className="grid gap-3 sm:grid-cols-2">
                  <Field>
                    <FieldLabel>Base URL</FieldLabel>
                    <Input
                      value={embed.base_url}
                      disabled={embed.provider === "local_lexical"}
                      placeholder="http://host.docker.internal:11434/v1"
                      onChange={(e) => setEmbed((p) => ({ ...p, base_url: e.target.value }))}
                    />
                  </Field>
                  <Field>
                    <FieldLabel>Model ID</FieldLabel>
                    <Input
                      value={embed.model}
                      disabled={embed.provider === "local_lexical"}
                      placeholder="qwen3-embedding:0.6b"
                      onChange={(e) => setEmbed((p) => ({ ...p, model: e.target.value }))}
                    />
                  </Field>
                </div>

                {embedChipOptions.length > 0 && embed.provider !== "local_lexical" && (
                  <div className="flex flex-wrap gap-1">
                    {embedChipOptions.map((m) => (
                      <Button
                        key={m}
                        type="button"
                        size="sm"
                        variant={embed.model === m ? "default" : "outline"}
                        className="h-6 px-2 font-mono text-[10px]"
                        onClick={() => setEmbed((p) => ({ ...p, model: m }))}
                      >
                        {m}
                      </Button>
                    ))}
                  </div>
                )}

                <div className="grid gap-3 sm:grid-cols-2">
                  <Field>
                    <FieldLabel>API Key (Encrypted at Rest)</FieldLabel>
                    <Input
                      type="password"
                      value={embed.api_key}
                      disabled={embed.provider === "local_lexical"}
                      placeholder={
                        activeEmbedPreset?.requires_api_key
                          ? "sk-... or *** (unchanged)"
                          : "Optional for local endpoints"
                      }
                      onChange={(e) => setEmbed((p) => ({ ...p, api_key: e.target.value }))}
                    />
                  </Field>
                  <Field>
                    <FieldLabel>Timeout (sec)</FieldLabel>
                    <Input
                      value={embed.timeout_seconds}
                      onChange={(e) =>
                        setEmbed((p) => ({ ...p, timeout_seconds: e.target.value }))
                      }
                    />
                  </Field>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <Field>
                    <FieldLabel>API Version (Azure)</FieldLabel>
                    <Input
                      value={embed.api_version}
                      placeholder="2024-10-21"
                      onChange={(e) => setEmbed((p) => ({ ...p, api_version: e.target.value }))}
                    />
                  </Field>
                  <Field>
                    <FieldLabel>Extra Headers (JSON)</FieldLabel>
                    <Input
                      value={embed.extra_headers}
                      placeholder='{"X-Custom":"value"}'
                      onChange={(e) =>
                        setEmbed((p) => ({ ...p, extra_headers: e.target.value }))
                      }
                    />
                  </Field>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={testAi.isPending}
                    onClick={() => void handleTest("embed")}
                  >
                    <PlugZap className="size-3.5" data-icon="inline-start" />
                    Test Embeddings
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={discoverModels.isPending || embed.provider === "local_lexical"}
                    onClick={() => void handleFetchModels("embed")}
                  >
                    <RefreshCw className="size-3.5" data-icon="inline-start" />
                    Fetch Models
                  </Button>
                </div>

                {embedTestResult && (
                  <Alert variant={embedTestResult.ok ? "info" : "destructive"}>
                    <AlertDescription className="text-xs">
                      <strong>{embedTestResult.ok ? "Embeddings OK:" : "Embeddings Error:"}</strong>{" "}
                      {embedTestResult.detail}
                    </AlertDescription>
                  </Alert>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button type="submit" disabled={updateSettings.isPending}>
                <Save className="size-3.5" data-icon="inline-start" />
                Save &amp; Hot-Reload AI Config
              </Button>
            </div>

            {saveError && (
              <Alert variant="destructive">
                <AlertDescription>{saveError}</AlertDescription>
              </Alert>
            )}
            {saveNotice && (
              <Alert variant="info">
                <AlertDescription>{saveNotice}</AlertDescription>
              </Alert>
            )}
          </form>
        </DataState>
      </CardContent>
    </Card>
  );
}
