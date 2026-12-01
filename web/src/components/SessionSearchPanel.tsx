"use client";

import React, { useState } from "react";
import { AirlockTerminal } from "@/components/shared/AirlockTerminal";
import { Clock, RefreshCw, Search, Sparkles, Terminal } from "lucide-react";
import { AirlockPanel } from "@/components/shared/AirlockPanel";
import { DataState } from "@/components/shared/DataState";
import { RiskBadge } from "@/components/shared/StatusBadges";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/context/LanguageContext";
import {
  useReindexMutation,
  useSearchMutation,
  useSearchStatusQuery,
  useSessionsQuery,
} from "@/hooks/useAirlockQueries";
import { fetchSessionDetail, SearchScope, SessionDetail } from "@/lib/api";

export function SessionSearchPanel() {
  const { t } = useLanguage();
  const [query, setQuery] = useState("exfiltrate production database with curl");
  const [scope, setScope] = useState<SearchScope>("all");
  const [activeTranscript, setActiveTranscript] = useState<SessionDetail | null>(null);
  const [transcriptError, setTranscriptError] = useState<string | null>(null);

  const statusQuery = useSearchStatusQuery();
  const sessionsQuery = useSessionsQuery();
  const searchMutation = useSearchMutation();
  const reindexMutation = useReindexMutation();

  const status = statusQuery.data;
  const sessions = sessionsQuery.data ?? [];
  const searchResult = searchMutation.data;

  const runSearch = (queryOverride?: string, scopeOverride?: SearchScope) => {
    const targetQuery = (queryOverride ?? query).trim();
    const targetScope = scopeOverride ?? scope;
    if (!targetQuery) return;
    if (queryOverride !== undefined) setQuery(queryOverride);
    if (scopeOverride !== undefined) setScope(scopeOverride);
    searchMutation.mutate({ query: targetQuery, scope: targetScope });
  };

  const openTranscript = async (sessionId: string) => {
    setTranscriptError(null);
    try {
      const detail = await fetchSessionDetail(sessionId);
      setActiveTranscript(detail);
    } catch (err) {
      setTranscriptError(
        err instanceof Error ? err.message : "Failed to load session transcript."
      );
    }
  };

  const badges = status ? (
    <Badge variant="info">
      {status.model} · {status.dimensions}D ·{" "}
      {status.qwen3_vectors > 0 ? "Qwen3 live" : "pgvector"}
    </Badge>
  ) : null;

  const toolbarExtra = (
    <>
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
        disabled={reindexMutation.isPending}
        onClick={() => reindexMutation.mutate()}
      >
        <RefreshCw
          className={`size-3.5 ${reindexMutation.isPending ? "animate-spin" : ""}`}
          data-icon="inline-start"
        />
        {t("reindexBtn")}
      </Button>
    </>
  );

  return (
    <AirlockPanel
      icon={<Sparkles className="size-4 text-dutchOrange" />}
      title={t("searchTitle")}
      description={t("searchSubtitle")}
      badges={badges}
      toolbarExtra={toolbarExtra}
    >
      {(transcriptError || searchMutation.error || reindexMutation.error) && (
        <Alert variant="destructive" className="mb-3">
          <AlertDescription>
            {transcriptError ||
              (searchMutation.error instanceof Error ? searchMutation.error.message : null) ||
              (reindexMutation.error instanceof Error ? reindexMutation.error.message : null) ||
              "Search operation failed."}
          </AlertDescription>
        </Alert>
      )}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="flex flex-col gap-3 lg:col-span-7">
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
            <Button
              type="button"
              disabled={searchMutation.isPending}
              onClick={() => runSearch()}
            >
              <Search className="size-4" data-icon="inline-start" />
              {searchMutation.isPending ? t("searchingBtn") : t("searchBtn")}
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
            <div className="flex flex-col gap-2 rounded-md border border-hairline bg-subtle p-3">
              <div className="flex items-center justify-between text-[11px] text-muted">
                <span>
                  {searchResult.total_hits} hits · provider={searchResult.provider} (
                  {searchResult.model})
                </span>
              </div>
              <div className="flex max-h-[290px] flex-col gap-2 overflow-y-auto pr-1">
                {searchResult.hits.map((hit) => {
                  const rrf = hit.rrf_score ?? hit.combined_score;
                  return (
                    <div
                      key={`${hit.hit_type}:${hit.id}`}
                      className="flex flex-col gap-1.5 rounded-md border border-hairline bg-surface p-2.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-primary">{hit.title}</span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="default">{hit.hit_type}</Badge>
                          <Badge variant="accent">
                            sim {hit.vector_score.toFixed(2)} · lex {hit.lexical_score.toFixed(2)} ·
                            rrf {rrf.toFixed(4)}
                          </Badge>
                          {hit.risk_score > 0 && <RiskBadge score={hit.risk_score} />}
                        </div>
                      </div>
                      <p className="text-[11px] text-secondary">{hit.snippet}</p>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[10px] text-muted">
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
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-2.5 lg:col-span-5">
          <h4 className="flex items-center gap-1.5 text-xs font-semibold text-primary">
            <Clock className="size-3.5 text-dutchOrange" />
            {t("sessionHistoryTitle")} ({sessions.length})
          </h4>
          <DataState
            isLoading={sessionsQuery.isLoading}
            error={sessionsQuery.error}
            isEmpty={sessions.length === 0}
            emptyLabel="No recorded sessions indexed yet."
            onRetry={() => sessionsQuery.refetch()}
          >
            <div className="flex max-h-[380px] flex-col gap-2 overflow-y-auto pr-1">
              {sessions.map((sess) => (
                <button
                  key={sess.id}
                  type="button"
                  onClick={() => openTranscript(sess.id)}
                  className="flex w-full cursor-pointer flex-col gap-1.5 rounded-md border border-hairline bg-subtle p-3 text-left text-xs transition-colors hover:border-dutchOrange/50"
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-primary">{sess.session_key}</span>
                    <RiskBadge
                      score={sess.max_risk_score}
                      label={`${sess.sentinel_action} (${sess.max_risk_score})`}
                    />
                  </div>
                  <p className="font-medium text-secondary">
                    {sess.operator} → {sess.asset_name}
                  </p>
                  <p className="line-clamp-2 text-[11px] text-muted">{sess.summary}</p>
                  <div className="flex w-full flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-muted">
                    <span>
                      {sess.asset_zone} · {sess.protocol}
                    </span>
                    <span>
                      {sess.event_count} events · {sess.embedding_provider}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </DataState>
        </div>
      </div>

      <Dialog
        open={Boolean(activeTranscript)}
        onOpenChange={(open) => {
          if (!open) setActiveTranscript(null);
        }}
      >
        <DialogContent className="max-w-3xl">
          {activeTranscript && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <Terminal className="size-4 text-dutchOrange" />
                  <span>
                    {activeTranscript.session_key} · {activeTranscript.asset_name}
                  </span>
                </DialogTitle>
                <DialogDescription>
                  {activeTranscript.operator} ({activeTranscript.identity_source}) ·{" "}
                  {activeTranscript.approval_mode}
                </DialogDescription>
              </DialogHeader>

              <div className="flex flex-col gap-1.5 rounded-md border border-hairline bg-subtle p-3 text-xs text-secondary">
                <p>{activeTranscript.summary}</p>
                <p className="font-mono text-[10px] text-muted">
                  recording={activeTranscript.recording_uri} · sha256=
                  {activeTranscript.recording_sha256.slice(0, 16)}...
                </p>
              </div>

              <AirlockTerminal
                mode="replay"
                sessionKey={activeTranscript.session_key}
                events={activeTranscript.events}
              />
              <div className="flex flex-col gap-2">
                {activeTranscript.events.map((ev) => (
                  <div
                    key={ev.id}
                    className="flex flex-col gap-1.5 rounded-md border border-hairline bg-canvas p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold text-primary">
                        #{ev.seq_num} [{ev.event_type}]
                      </span>
                      <div className="flex items-center gap-1.5">
                        {ev.mitre_tactic && <Badge variant="info">{ev.mitre_tactic}</Badge>}
                        <RiskBadge
                          score={ev.risk_score}
                          label={`${ev.sentinel_action} (${ev.risk_score})`}
                        />
                      </div>
                    </div>
                    <pre className="whitespace-pre-wrap font-mono text-[11px] text-primary">
                      {ev.content}
                    </pre>
                    {ev.output_excerpt && (
                      <p className="font-mono text-[11px] text-muted">↳ {ev.output_excerpt}</p>
                    )}
                  </div>
                ))}
              </div>

              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setActiveTranscript(null)}>
                  {t("close")}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </AirlockPanel>
  );
}
