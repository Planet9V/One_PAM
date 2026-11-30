"use client";

import React, { useState } from "react";
import { Activity, Database, Lock, LogIn, LogOut, Moon, Server, Sun, UserCheck } from "lucide-react";
import { AccessPathsPreview } from "@/components/AccessPathsPreview";
import { AirlockLoginPage } from "@/components/AirlockLoginPage";
import { AuthGateModal } from "@/components/AuthGateModal";
import { ComplianceMcpPanel } from "@/components/ComplianceMcpPanel";
import { IdentityAuthPanel } from "@/components/IdentityAuthPanel";
import { OnboardingKanbanBoard } from "@/components/OnboardingKanbanBoard";
import { SentinelSandbox } from "@/components/SentinelSandbox";
import { SessionSearchPanel } from "@/components/SessionSearchPanel";
import { DataState } from "@/components/shared/DataState";
import { WorkflowBuilderPanel } from "@/components/WorkflowBuilderPanel";
import { WorkspacePanel } from "@/components/WorkspacePanel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useTheme } from "@/context/ThemeContext";
import {
  useBoardBlueprintQuery,
  useHealthQuery,
  useMetaQuery,
  useTopologyQuery,
} from "@/hooks/useAirlockQueries";
import { LOCALE_LABELS, SupportedLocale } from "@/locales/translations";

const LOCALES: SupportedLocale[] = ["en", "nl", "de", "fr", "it", "es"];

export function AirlockShell() {
  const { loading, requiresSignIn } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas text-xs text-muted">
        Eigenia Airlock...
      </div>
    );
  }
  if (requiresSignIn) {
    return <AirlockLoginPage />;
  }
  return <AirlockDashboardShell />;
}

function AirlockDashboardShell() {
  const { locale, setLocale, t } = useLanguage();
  const { theme, toggleTheme } = useTheme();
  const { principal, openLoginModal, signOut } = useAuth();
  const [selectedGraphNodeId, setSelectedGraphNodeId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState("overview");

  const healthQuery = useHealthQuery();
  const metaQuery = useMetaQuery();
  const topologyQuery = useTopologyQuery();
  const boardQuery = useBoardBlueprintQuery();

  const health = healthQuery.data ?? null;
  const meta = metaQuery.data ?? null;
  const overallOk = health?.status === "ok";

  const renderGraph = () => (
    <DataState
      isLoading={topologyQuery.isLoading}
      error={topologyQuery.error}
      onRetry={() => topologyQuery.refetch()}
    >
      <AccessPathsPreview
        topology={topologyQuery.data ?? null}
        selectedNodeId={selectedGraphNodeId}
        onSelectNode={setSelectedGraphNodeId}
      />
    </DataState>
  );

  const renderBoard = () => (
    <DataState
      isLoading={boardQuery.isLoading}
      error={boardQuery.error}
      onRetry={() => boardQuery.refetch()}
    >
      <OnboardingKanbanBoard
        blueprint={boardQuery.data ?? null}
        selectedGraphNodeId={selectedGraphNodeId}
        onSelectGraphNode={setSelectedGraphNodeId}
      />
    </DataState>
  );

  return (
    <div className="min-h-screen bg-canvas text-primary">
      <header className="sticky top-0 z-30 border-b border-hairline bg-surface/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex size-9 items-center justify-center rounded-md bg-action text-white">
              <Lock className="size-4" />
            </div>
            <div className="flex flex-col gap-0.5">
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
              {theme === "dark" ? (
                <Sun className="size-3.5" data-icon="inline-start" />
              ) : (
                <Moon className="size-3.5" data-icon="inline-start" />
              )}
              {theme === "dark" ? t("themeLight") : t("themeDark")}
            </Button>
            {principal?.authenticated ? (
              <div className="flex items-center gap-1.5">
                <Badge variant="success">
                  <UserCheck className="mr-1 size-3" />
                  {principal.username} ({principal.role})
                </Badge>
                <Button type="button" variant="outline" size="sm" onClick={() => void signOut()}>
                  <LogOut className="size-3.5" data-icon="inline-start" />
                  {t("signOut")}
                </Button>
              </div>
            ) : (
              <Button type="button" variant="outline" size="sm" onClick={openLoginModal}>
                <LogIn className="size-3.5" data-icon="inline-start" />
                {t("signIn")}
              </Button>
            )}
          </div>
        </div>
      </header>
      <AuthGateModal />

      <main className="mx-auto flex max-w-7xl flex-col gap-6 px-6 py-6">
        <section className="grid gap-4 md:grid-cols-3">
          <Card>
            <CardContent className="gap-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-medium text-secondary">
                  <Activity className="size-4 text-dutchOrange" />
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
              <p className="font-mono text-xs text-muted">
                tenant_mode={meta?.tenant_mode || "single"}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="gap-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-medium text-secondary">
                  <Database className="size-4 text-dutchOrange" />
                  {t("pgLabel")}
                </div>
                <Badge variant={health?.postgres.healthy ? "success" : "default"}>
                  {health?.postgres.pgvector ? "pgvector + ltree" : "pending"}
                </Badge>
              </div>
              <p className="font-mono text-xs text-muted">
                latency={health?.postgres.latency_ms ?? "-"} ms
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="gap-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-medium text-secondary">
                  <Server className="size-4 text-dutchOrange" />
                  {t("redisLabel")}
                </div>
                <Badge variant={health?.redis.healthy ? "success" : "default"}>
                  {health?.redis.healthy ? t("statusOnline") : t("statusChecking")}
                </Badge>
              </div>
              <p className="font-mono text-xs text-muted">
                latency={health?.redis.latency_ms ?? "-"} ms
              </p>
            </CardContent>
          </Card>
        </section>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList>
            <TabsTrigger value="overview">{t("tabOverview")}</TabsTrigger>
            <TabsTrigger value="graph">{t("tabGraph")}</TabsTrigger>
            <TabsTrigger value="onboarding">{t("tabOnboarding")}</TabsTrigger>
            <TabsTrigger value="workspace">{t("tabWorkspace")}</TabsTrigger>
            <TabsTrigger value="identity">{t("tabIdentity")}</TabsTrigger>
            <TabsTrigger value="sessions">{t("tabSessions")}</TabsTrigger>
            <TabsTrigger value="sentinel">{t("tabSentinel")}</TabsTrigger>
          </TabsList>

          <TabsContent value="overview">
            {renderGraph()}
            {renderBoard()}
            <SessionSearchPanel />
            <SentinelSandbox />
          </TabsContent>

          <TabsContent value="graph">
            {renderGraph()}
            <WorkflowBuilderPanel />
          </TabsContent>

          <TabsContent value="onboarding">{renderBoard()}</TabsContent>

          <TabsContent value="workspace">
            <WorkspacePanel />
          </TabsContent>

          <TabsContent value="identity">
            <IdentityAuthPanel />
          </TabsContent>

          <TabsContent value="sessions">
            <SessionSearchPanel />
          </TabsContent>

          <TabsContent value="sentinel">
            <SentinelSandbox />
            <ComplianceMcpPanel />
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}
