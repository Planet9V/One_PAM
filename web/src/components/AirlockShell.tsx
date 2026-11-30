"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Activity,
  Bot,
  Database,
  GitBranch,
  KeyRound,
  Kanban,
  Layers,
  LayoutDashboard,
  Lock,
  LogIn,
  LogOut,
  Monitor,
  Moon,
  Network,
  Search,
  Server,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Terminal,
  UserCheck,
} from "lucide-react";
import { AccessPathsPreview } from "@/components/AccessPathsPreview";
import { AirlockLoginPage } from "@/components/AirlockLoginPage";
import { ComplianceMcpPanel } from "@/components/ComplianceMcpPanel";
import { IdentityAuthPanel } from "@/components/IdentityAuthPanel";
import { OnboardingKanbanBoard } from "@/components/OnboardingKanbanBoard";
import { OtGatewaysPanel } from "@/components/OtGatewaysPanel";
import { PolicyAclsPanel } from "@/components/PolicyAclsPanel";
import { SectorPacksPanel } from "@/components/SectorPacksPanel";
import { SentinelSandbox } from "@/components/SentinelSandbox";
import { SessionSearchPanel } from "@/components/SessionSearchPanel";
import { AirlockRdpCanvas } from "@/components/shared/AirlockRdpCanvas";
import { DataState } from "@/components/shared/DataState";
import { WorkflowBuilderPanel } from "@/components/WorkflowBuilderPanel";
import { WorkspacePanel } from "@/components/WorkspacePanel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useTheme } from "@/context/ThemeContext";
import {
  useBoardBlueprintQuery,
  useHealthQuery,
  useMetaQuery,
  useSectorPacksQuery,
  useTopologyQuery,
} from "@/hooks/useAirlockQueries";
import { createGuestShare, GuestShareStatus } from "@/lib/api";
import { LOCALE_LABELS, SupportedLocale } from "@/locales/translations";

export type AirlockSection =
  | "overview"
  | "graph"
  | "onboarding"
  | "packs"
  | "workspace"
  | "gateways"
  | "identity"
  | "workflows"
  | "policies"
  | "sessions"
  | "sentinel";

const LOCALES: SupportedLocale[] = ["en", "nl", "de", "fr", "it", "es"];

interface NavItem {
  id: AirlockSection;
  href: string;
  labelKey:
    | "tabOverview"
    | "tabGraph"
    | "tabOnboarding"
    | "tabPacks"
    | "tabWorkspace"
    | "tabGateways"
    | "tabIdentity"
    | "tabWorkflows"
    | "tabPolicies"
    | "tabSessions"
    | "tabSentinel";
  Icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: "overview", href: "/", labelKey: "tabOverview", Icon: LayoutDashboard },
  { id: "graph", href: "/graph", labelKey: "tabGraph", Icon: GitBranch },
  { id: "onboarding", href: "/onboarding", labelKey: "tabOnboarding", Icon: Kanban },
  { id: "packs", href: "/packs", labelKey: "tabPacks", Icon: Layers },
  { id: "workspace", href: "/workspace", labelKey: "tabWorkspace", Icon: Terminal },
  { id: "gateways", href: "/gateways", labelKey: "tabGateways", Icon: Network },
  { id: "identity", href: "/identity", labelKey: "tabIdentity", Icon: KeyRound },
  { id: "workflows", href: "/workflows", labelKey: "tabWorkflows", Icon: SlidersHorizontal },
  { id: "policies", href: "/policies", labelKey: "tabPolicies", Icon: ShieldCheck },
  { id: "sessions", href: "/sessions", labelKey: "tabSessions", Icon: Search },
  { id: "sentinel", href: "/sentinel", labelKey: "tabSentinel", Icon: Bot },
];

export function AirlockShell({ activeSection = "overview" }: { activeSection?: AirlockSection }) {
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
  return <AirlockDashboardShell activeSection={activeSection} />;
}

function SessionsRdpAndShareToolbox() {
  const { t } = useLanguage();
  const [rdpOpen, setRdpOpen] = useState(false);
  const [targetSessionId, setTargetSessionId] = useState("ast:scada-hmi");
  const [vendorEmail, setVendorEmail] = useState("");
  const [issuedShare, setIssuedShare] = useState<GuestShareStatus | null>(null);
  const [shareError, setShareError] = useState("");
  const [copiedInvite, setCopiedInvite] = useState(false);

  const handleIssueShare = async (e: React.FormEvent) => {
    e.preventDefault();
    setShareError("");
    setCopiedInvite(false);
    if (!vendorEmail.trim()) {
      setShareError("Enter the external vendor email address.");
      return;
    }
    try {
      const share = await createGuestShare({
        session_id: targetSessionId.trim() || "ast:scada-hmi",
        vendor_email: vendorEmail.trim(),
        ttl_seconds: 1800,
      });
      setIssuedShare(share);
    } catch {
      setShareError("Sign in as Admin/Operator to issue single-use guest share links.");
    }
  };

  const copyVendorInvite = () => {
    if (!issuedShare) return;
    const shareUrl = `${window.location.origin}/share/${issuedShare.share_id}`;
    void navigator.clipboard?.writeText(
      `Eigenia Airlock Vendor Pass\nURL: ${shareUrl}\n6-Digit Code: ${issuedShare.verification_code}`
    );
    setCopiedInvite(true);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Monitor className="size-4 text-dutchOrange" />
                {t("rdpTitle")}
              </CardTitle>
              <Button type="button" size="sm" onClick={() => setRdpOpen((prev) => !prev)}>
                {rdpOpen ? t("close") : t("rdpLaunch")}
              </Button>
            </div>
            <CardDescription>
              Zero-client Guacamole WebSocket tunnel guarded by AssetAccess & Clipboard ACLs.
            </CardDescription>
          </CardHeader>
          {rdpOpen && (
            <CardContent>
              <AirlockRdpCanvas
                sessionId="rdp-scada-hmi"
                zone="ot-scada"
                assetId="ast:scada-hmi"
                protocol="rdp"
                onClose={() => setRdpOpen(false)}
              />
            </CardContent>
          )}
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <Share2 className="size-4 text-dutchOrange" />
              {t("guestShareTitle")}
            </CardTitle>
            <CardDescription>
              Create an audited single-use link + 6-digit verification code for external vendors.
            </CardDescription>
          </CardHeader>
          <CardContent className="gap-3">
            <form onSubmit={handleIssueShare} className="flex flex-wrap items-center gap-2">
              <Input
                value={targetSessionId}
                onChange={(e) => setTargetSessionId(e.target.value)}
                placeholder="Target Asset / Session ID"
                className="w-40 font-mono text-xs"
              />
              <Input
                value={vendorEmail}
                onChange={(e) => setVendorEmail(e.target.value)}
                placeholder="vendor@partner.eu"
                className="flex-1"
              />
              <Button type="submit" size="sm">
                {t("guestShareIssue")}
              </Button>
            </form>
            {issuedShare && (
              <div className="flex flex-col gap-2 rounded border border-hairline bg-canvas p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <Link
                    href={`/share/${issuedShare.share_id}`}
                    className="font-mono font-semibold text-dutchOrange underline"
                  >
                    /share/{issuedShare.share_id}
                  </Link>
                  <div className="flex items-center gap-1.5">
                    <Badge variant="success">Code: {issuedShare.verification_code}</Badge>
                    <Button type="button" size="sm" variant="outline" onClick={copyVendorInvite}>
                      {copiedInvite ? "Copied" : "Copy Invite"}
                    </Button>
                  </div>
                </div>
                <span className="text-muted">Single-use · {issuedShare.vendor_email}</span>
              </div>
            )}
            {shareError && <p className="text-xs text-danger">{shareError}</p>}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function AirlockDashboardShell({ activeSection }: { activeSection: AirlockSection }) {
  const { locale, setLocale, t } = useLanguage();
  const { theme, toggleTheme } = useTheme();
  const { principal, signOut } = useAuth();
  const [selectedGraphNodeId, setSelectedGraphNodeId] = useState<string | null>(null);

  const healthQuery = useHealthQuery();
  const metaQuery = useMetaQuery();
  const packsQuery = useSectorPacksQuery();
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

  const renderSectionContent = () => {
    switch (activeSection) {
      case "graph":
        return (
          <div className="flex flex-col gap-6">
            {renderGraph()}
            <WorkflowBuilderPanel />
          </div>
        );
      case "onboarding":
        return renderBoard();
      case "packs":
        return <SectorPacksPanel />;
      case "workspace":
        return <WorkspacePanel />;
      case "gateways":
        return <OtGatewaysPanel />;
      case "identity":
        return <IdentityAuthPanel />;
      case "workflows":
        return <WorkflowBuilderPanel />;
      case "policies":
        return <PolicyAclsPanel />;
      case "sessions":
        return (
          <div className="flex flex-col gap-6">
            <SessionsRdpAndShareToolbox />
            <SessionSearchPanel />
          </div>
        );
      case "sentinel":
        return (
          <div className="flex flex-col gap-6">
            <SentinelSandbox />
            <ComplianceMcpPanel />
          </div>
        );
      default:
        return (
          <div className="flex flex-col gap-6">
            {renderGraph()}
            {renderBoard()}
            <SessionSearchPanel />
          </div>
        );
    }
  };

  return (
    <div className="flex min-h-screen bg-canvas text-primary">
      <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-hairline bg-surface p-4 lg:flex">
        <div className="flex flex-col gap-6">
          <div className="flex items-center gap-3">
            <div className="flex size-9 items-center justify-center rounded-md bg-action text-white">
              <Lock className="size-4" />
            </div>
            <div className="flex flex-col">
              <span className="text-sm font-semibold tracking-tight">{t("brand")}</span>
              <span className="text-[11px] text-muted">
                {meta ? `v${meta.version}` : "v2.0.0"} · {t("singleTenantBadge")}
              </span>
            </div>
          </div>

          <nav aria-label="Primary" className="flex flex-col gap-1">
            {NAV_ITEMS.map(({ id, href, labelKey, Icon }) => {
              const active = activeSection === id;
              return (
                <Link
                  key={id}
                  href={href}
                  className={`flex items-center gap-2.5 rounded-md px-3 py-2 text-xs font-medium transition-colors ${
                    active
                      ? "bg-action text-white"
                      : "text-secondary hover:bg-subtle hover:text-primary"
                  }`}
                >
                  <Icon className="size-4 shrink-0" />
                  <span>{t(labelKey)}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex flex-col gap-3 border-t border-hairline pt-4">
          <div className="flex flex-wrap gap-1 rounded-md border border-hairline bg-subtle p-1">
            {LOCALES.map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setLocale(code)}
                className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                  locale === code ? "bg-action text-white" : "text-secondary hover:text-primary"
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
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-hairline bg-surface/90 backdrop-blur">
          <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-3">
            <div className="flex flex-col gap-0.5">
              <span className="text-sm font-semibold tracking-tight lg:hidden">{t("brand")}</span>
              <p className="text-xs text-muted">{t("subtitle")}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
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
                <Button asChild type="button" variant="outline" size="sm">
                  <Link href="/login">
                    <LogIn className="size-3.5" data-icon="inline-start" />
                    {t("signIn")}
                  </Link>
                </Button>
              )}
            </div>
          </div>

          <nav
            aria-label="Mobile Navigation"
            className="flex gap-1 overflow-x-auto border-t border-hairline px-4 py-2 lg:hidden"
          >
            {NAV_ITEMS.map(({ id, href, labelKey }) => (
              <Link
                key={id}
                href={href}
                className={`shrink-0 rounded px-2.5 py-1 text-xs font-medium ${
                  activeSection === id
                    ? "bg-action text-white"
                    : "text-secondary hover:bg-subtle hover:text-primary"
                }`}
              >
                {t(labelKey)}
              </Link>
            ))}
          </nav>
        </header>

        <main className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-6 py-6">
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
                  tenant_mode={meta?.tenant_mode || "single"} · pack=
                  {packsQuery.data?.active_pack_id || "default_ci"}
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
                    {health?.postgres.pgvector
                      ? `${health.postgres.ha_role ?? "primary"} · pgvector`
                      : "pending"}
                  </Badge>
                </div>
                <p className="font-mono text-xs text-muted">
                  latency={health?.postgres.latency_ms ?? "-"} ms · wal_lag=
                  {health?.postgres.replication_lag_bytes ?? 0}B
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

          {renderSectionContent()}
        </main>
      </div>
    </div>
  );
}
