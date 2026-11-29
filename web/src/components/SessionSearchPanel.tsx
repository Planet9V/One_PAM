"use client";

import React, { useEffect, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import {
  ChevronDown,
  ChevronUp,
  Clock,
  RefreshCw,
  Search,
  Sparkles,
  Terminal,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/context/LanguageContext";
import {
  fetchSearchStatus,
  fetchSessionDetail,
  fetchSessions,
  reindexSearch,
  searchAirlock,
  SearchResponse,
  SearchScope,
  SearchStatus,
  SessionDetail,
  SessionSummary,
} from "@/lib/api";

function riskBadgeVariant(score: number): "danger" | "accent" | "warning" | "success" {
  if (score >= 90) return "danger";
  if (score >= 70) return "accent";
  if (score >= 40) return "warning";
  return "success";
}

export function SessionSearchPanel() {
  const { t } = useLanguage();
  const [minimized, setMinimized] = useState(false);
  const [query, setQuery] = useState("exfiltrate production database with curl");
  const [scope, setScope] = useState<SearchScope>("all");
  const [searching, setSearching] = useState(false);
  const [reindexing, setReindexing] = useState(false);

  const [status, setStatus] = useState<SearchStatus | null>(null);
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [searchResult, setSearchResult] = useState<SearchResponse | null>(null);
  const [activeTranscript, setActiveTranscript] = useState<SessionDetail | null>(null);

  const loadInitial = async () => {
    const [st, sess] = await Promise.allSettled([fetchSearchStatus(), fetchSessions()]);
    if (st.status === "fulfilled") setStatus(st.value);
    if (sess.status === "fulfilled") setSessions(sess.value);
  };

  useEffect(() => {
    loadInitial();
  }, []);

  const runSearch = async (queryOverride?: string, scopeOverride?: SearchScope) => {
    const targetQuery = (queryOverride ?? query).trim();
    const targetScope = scopeOverride ?? scope;
    if (!targetQuery) return;
    if (queryOverride !== undefined) setQuery(queryOverride);
    if (scopeOverride !== undefined) setScope(scopeOverride);
    setSearching(true);
    try {
      const res = await searchAirlock(targetQuery, targetScope);
      setSearchResult(res);
    } finally {
      setSearching(false);
    }
  };

  const handleReindex = async () => {
    setReindexing(true);
    try {
      await reindexSearch();
      await loadInitial();
    } finally {
      setReindexing(false);
    }
  };

  const openTranscript = async (sessionId: string) => {
    try {
      const detail = await fetchSessionDetail(sessionId);
      setActiveTranscript(detail);
    } catch {
      // Errors logged by fetchWithRetry
    }
  };

  return (
    <Card className="w-full">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-dutchOrange" />
              {t("searchTitle")}
            </CardTitle>
            {status && (
              <Badge variant="info">
                {status.model} · {status.dimensions}D ·{" "}
                {status.qwen3_vectors > 0 ? "Qwen3 live" : "pgvector"}
              </Badge>
            )}
          </div>
          <CardDescription className="mt-1">{t("searchSubtitle")}</CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {status && (
            <Badge variant="default">
              {status.sessions_indexed} sessions · {status.events_indexed} events ·{" "}
              {status.catalog_docs_indexed} docs
            </Badge>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={reindexing}
            onClick={handleReindex}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${reindexing ? "animate-spin" : ""}`} />
            {t("reindexBtn")}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setMinimized((prev) => !prev)}
          >
            {minimized ? (
              <>
                <ChevronDown className="h-3.5 w-3.5" />
                {t("expand")}
              </>
            ) : (
              <>
                <ChevronUp className="h-3.5 w-3.5" />
                {t("minimize")}
              </>
            )}
          </Button>
        </div>
      </CardHeader>

      {!minimized && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-7">
            <div className="flex flex-wrap gap-1.5">
              {(["all", "sessions", "events", "catalog"] as SearchScope[]).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => runSearch(undefined, s)}
                  className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                    scope === s
                      ? "border-dutchOrange bg-action text-white"
                      : "border-hairline bg-subtle text-secondary hover:text-primary"
                  }`}
                >
                  {s === "all"
                    ? t("scopeAll")
                    : s === "sessions"
                    ? t("scopeSessions")
                    : s === "events"
                    ? t("scopeEvents")
                    : t("scopeCatalog")}
                </button>
              ))}
            </div>

            <div className="flex gap-2">
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") runSearch();
                }}
                placeholder={t("searchPlaceholder")}
              />
              <Button type="button" disabled={searching} onClick={() => runSearch()}>
                <Search className="h-4 w-4" />
                {searching ? t("searchingBtn") : t("searchBtn")}
              </Button>
            </div>

            <div className="flex flex-wrap gap-1.5 text-[11px]">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => runSearch("exfiltrate production database with curl")}
              >
                DB exfiltration
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => runSearch("SCADA RDP break-glass password rotation")}
              >
                SCADA RDP break-glass
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => runSearch("kubectl delete pod ingress")}
              >
                MCP kubectl delete
              </Button>
            </div>

            {searchResult && (
              <div className="space-y-2 rounded-md border border-hairline bg-subtle p-3">
                <div className="flex items-center justify-between text-[11px] text-muted">
                  <span>
                    {searchResult.total_hits} hits · provider={searchResult.provider} (
                    {searchResult.model})
                  </span>
                </div>
                <div className="max-h-[290px] space-y-2 overflow-y-auto pr-1">
                  {searchResult.hits.map((hit) => (
                    <div
                      key={`${hit.hit_type}:${hit.id}`}
                      className="rounded-md border border-hairline bg-surface p-2.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-primary">{hit.title}</span>
                        <div className="flex items-center gap-1.5">
                          <Badge variant="default">{hit.hit_type}</Badge>
                          <Badge variant="accent">
                            sim {hit.vector_score.toFixed(2)} · rrf {hit.combined_score.toFixed(2)}
                          </Badge>
                          {hit.risk_score > 0 && (
                            <Badge variant={riskBadgeVariant(hit.risk_score)}>
                              risk {hit.risk_score}
                            </Badge>
                          )}
                        </div>
                      </div>
                      <p className="mt-1 text-[11px] text-secondary">{hit.snippet}</p>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10px] text-muted">
                        <span className="font-mono">
                          zone={hit.zone} · protocol={hit.protocol || "-"}
                          {hit.mitre_tactic ? ` · ${hit.mitre_tactic}` : ""}
                        </span>
                        {hit.session_id && (
                          <button
                            type="button"
                            onClick={() => openTranscript(hit.session_id!)}
                            className="font-medium text-link hover:underline"
                          >
                            {t("viewTranscript")} →
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="space-y-2.5 lg:col-span-5">
            <h4 className="flex items-center gap-1.5 text-xs font-semibold text-primary">
              <Clock className="h-3.5 w-3.5 text-dutchOrange" />
              {t("sessionHistoryTitle")} ({sessions.length})
            </h4>
            <div className="max-h-[380px] space-y-2 overflow-y-auto pr-1">
              {sessions.map((sess) => (
                <div
                  key={sess.id}
                  onClick={() => openTranscript(sess.id)}
                  className="cursor-pointer rounded-md border border-hairline bg-subtle p-3 text-xs transition-colors hover:border-dutchOrange/50"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-primary">{sess.session_key}</span>
                    <Badge variant={riskBadgeVariant(sess.max_risk_score)}>
                      {sess.sentinel_action} ({sess.max_risk_score})
                    </Badge>
                  </div>
                  <p className="mt-1 font-medium text-secondary">
                    {sess.operator} → {sess.asset_name}
                  </p>
                  <p className="mt-1 line-clamp-2 text-[11px] text-muted">{sess.summary}</p>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-muted">
                    <span>
                      {sess.asset_zone} · {sess.protocol}
                    </span>
                    <span>
                      {sess.event_count} events · {sess.embedding_provider}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <Dialog.Root
        open={Boolean(activeTranscript)}
        onOpenChange={(open) => {
          if (!open) setActiveTranscript(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[85vh] w-[94vw] max-w-3xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-lg border border-hairline bg-surface p-5 shadow-plate">
            {activeTranscript && (
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <Dialog.Title className="flex items-center gap-2 text-base font-semibold text-primary">
                      <Terminal className="h-4 w-4 text-dutchOrange" />
                      {activeTranscript.session_key} · {activeTranscript.asset_name}
                    </Dialog.Title>
                    <p className="mt-1 text-xs text-muted">
                      {activeTranscript.operator} ({activeTranscript.identity_source}) ·{" "}
                      {activeTranscript.approval_mode}
                    </p>
                  </div>
                  <Dialog.Close asChild>
                    <button type="button" className="rounded p-1 text-muted hover:text-primary">
                      <X className="h-4 w-4" />
                    </button>
                  </Dialog.Close>
                </div>

                <div className="rounded-md border border-hairline bg-subtle p-3 text-xs text-secondary">
                  <p>{activeTranscript.summary}</p>
                  <p className="mt-1.5 font-mono text-[10px] text-muted">
                    recording={activeTranscript.recording_uri} · sha256=
                    {activeTranscript.recording_sha256.slice(0, 16)}...
                  </p>
                </div>

                <div className="space-y-2">
                  {activeTranscript.events.map((ev) => (
                    <div
                      key={ev.id}
                      className="rounded-md border border-hairline bg-canvas p-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-semibold text-primary">
                          #{ev.seq_num} [{ev.event_type}]
                        </span>
                        <div className="flex items-center gap-1.5">
                          {ev.mitre_tactic && <Badge variant="info">{ev.mitre_tactic}</Badge>}
                          <Badge variant={riskBadgeVariant(ev.risk_score)}>
                            {ev.sentinel_action} ({ev.risk_score})
                          </Badge>
                        </div>
                      </div>
                      <pre className="mt-1.5 whitespace-pre-wrap font-mono text-[11px] text-primary">
                        {ev.content}
                      </pre>
                      {ev.output_excerpt && (
                        <p className="mt-1 font-mono text-[11px] text-muted">
                          ↳ {ev.output_excerpt}
                        </p>
                      )}
                    </div>
                  ))}
                </div>

                <div className="flex justify-end">
                  <Button type="button" variant="outline" onClick={() => setActiveTranscript(null)}>
                    {t("close")}
                  </Button>
                </div>
              </div>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </Card>
  );
}
