"use client";

import React, { useEffect, useState } from "react";
import { Activity, Database, Lock, Moon, Server, Sun } from "lucide-react";
import { AccessPathsPreview } from "@/components/AccessPathsPreview";
import { OnboardingKanbanBoard } from "@/components/OnboardingKanbanBoard";
import { SentinelSandbox } from "@/components/SentinelSandbox";
import { SessionSearchPanel } from "@/components/SessionSearchPanel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useLanguage } from "@/context/LanguageContext";
import { useTheme } from "@/context/ThemeContext";
import {
  BoardBlueprint,
  fetchBoardBlueprint,
  fetchHealth,
  fetchMeta,
  fetchTopology,
  HealthResponse,
  MetaResponse,
  TopologyResponse,
} from "@/lib/api";
import { LOCALE_LABELS, SupportedLocale } from "@/locales/translations";

const LOCALES: SupportedLocale[] = ["en", "nl", "de", "fr", "it", "es"];

export function AirlockShell() {
  const { locale, setLocale, t } = useLanguage();
  const { theme, toggleTheme } = useTheme();
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [meta, setMeta] = useState<MetaResponse | null>(null);
  const [topology, setTopology] = useState<TopologyResponse | null>(null);
  const [blueprint, setBlueprint] = useState<BoardBlueprint | null>(null);
  const [selectedGraphNodeId, setSelectedGraphNodeId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      fetchHealth(),
      fetchMeta(),
      fetchTopology(),
      fetchBoardBlueprint(),
    ]).then(([healthRes, metaRes, topoRes, boardRes]) => {
      if (!active) return;
      if (healthRes.status === "fulfilled") setHealth(healthRes.value);
      if (metaRes.status === "fulfilled") setMeta(metaRes.value);
      if (topoRes.status === "fulfilled") setTopology(topoRes.value);
      if (boardRes.status === "fulfilled") setBlueprint(boardRes.value);
    });
    return () => {
      active = false;
    };
  }, []);

  const overallOk = health?.status === "ok";

  return (
    <div className="min-h-screen bg-canvas text-primary">
      <header className="sticky top-0 z-30 border-b border-hairline bg-surface/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-md bg-action text-white">
              <Lock className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-semibold tracking-tight">{t("brand")}</span>
                <Badge variant="accent">{t("singleTenantBadge")}</Badge>
                {meta && <Badge variant="default">v{meta.version}</Badge>}
              </div>
              <p className="text-xs text-muted">{t("subtitle")}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center rounded-md border border-hairline bg-subtle p-0.5">
              {LOCALES.map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLocale(code)}
                  className={`rounded px-2 py-1 text-xs font-medium transition-colors ${
                    locale === code
                      ? "bg-action text-white"
                      : "text-secondary hover:text-primary"
                  }`}
                >
                  {LOCALE_LABELS[code]}
                </button>
              ))}
            </div>
            <Button type="button" variant="outline" size="sm" onClick={toggleTheme}>
              {theme === "dark" ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              {theme === "dark" ? t("themeLight") : t("themeDark")}
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-6 py-6">
        <section className="grid gap-4 md:grid-cols-3">
          <Card>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-medium text-secondary">
                <Activity className="h-4 w-4 text-dutchOrange" />
                {meta?.organization || "Eigenia Critical Infrastructure"}
              </div>
              <Badge variant={health ? (overallOk ? "success" : "warning") : "default"}>
                {health
                  ? overallOk
                    ? t("statusOnline")
                    : t("statusDegraded")
                  : t("statusChecking")}
              </Badge>
            </div>
            <p className="mt-2 font-mono text-xs text-muted">
              tenant_mode={meta?.tenant_mode || "single"}
            </p>
          </Card>

          <Card>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-medium text-secondary">
                <Database className="h-4 w-4 text-dutchOrange" />
                {t("pgLabel")}
              </div>
              <Badge variant={health?.postgres.healthy ? "success" : "default"}>
                {health?.postgres.pgvector ? "pgvector + ltree" : "pending"}
              </Badge>
            </div>
            <p className="mt-2 font-mono text-xs text-muted">
              latency={health?.postgres.latency_ms ?? "-"} ms
            </p>
          </Card>

          <Card>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-medium text-secondary">
                <Server className="h-4 w-4 text-dutchOrange" />
                {t("redisLabel")}
              </div>
              <Badge variant={health?.redis.healthy ? "success" : "default"}>
                {health?.redis.healthy ? t("statusOnline") : t("statusChecking")}
              </Badge>
            </div>
            <p className="mt-2 font-mono text-xs text-muted">
              latency={health?.redis.latency_ms ?? "-"} ms
            </p>
          </Card>
        </section>

        <AccessPathsPreview
          topology={topology}
          selectedNodeId={selectedGraphNodeId}
          onSelectNode={setSelectedGraphNodeId}
        />

        <OnboardingKanbanBoard
          blueprint={blueprint}
          selectedGraphNodeId={selectedGraphNodeId}
          onSelectGraphNode={setSelectedGraphNodeId}
        />

        <SessionSearchPanel />

        <SentinelSandbox />
      </main>
    </div>
  );
}
