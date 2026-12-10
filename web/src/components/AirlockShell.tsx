"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  CheckCircle2,
  ClipboardList,
  Globe,
  Home,
  Lock,
  LogIn,
  LogOut,
  Monitor,
  Moon,
  Server,
  Settings,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Terminal,
  UserCheck,
  UserCog,
  Users,
} from "lucide-react";
import { AccessPathsPreview } from "@/components/AccessPathsPreview";
import { AccountSecurityPanel } from "@/components/AccountSecurityPanel";
import { AiAssistantDrawer } from "@/components/AiAssistantDrawer";
import { AirlockLoginPage } from "@/components/AirlockLoginPage";
import { ApprovalsLiveConsolePanel } from "@/components/ApprovalsLiveConsolePanel";
import { AuditsExplorerPanel } from "@/components/AuditsExplorerPanel";
import { ComplianceMcpPanel } from "@/components/ComplianceMcpPanel";
import { ConciergeCommandCenter } from "@/components/ConciergeCommandCenter";
import { FleetDashboardPanel } from "@/components/FleetDashboardPanel";
import { IdentityAuthPanel } from "@/components/IdentityAuthPanel";
import { OnboardingKanbanBoard } from "@/components/OnboardingKanbanBoard";
import { OtGatewaysPanel } from "@/components/OtGatewaysPanel";
import { PolicyAclsPanel } from "@/components/PolicyAclsPanel";
import { RequestsPanel } from "@/components/RequestsPanel";
import { RoleHomeDashboard } from "@/components/RoleHomeDashboard";
import { SectorPacksPanel } from "@/components/SectorPacksPanel";
import { SentinelSandbox } from "@/components/SentinelSandbox";
import { SessionSearchPanel } from "@/components/SessionSearchPanel";
import { TicketDeskPanel } from "@/components/TicketDeskPanel";
import { WorkflowBuilderPanel } from "@/components/WorkflowBuilderPanel";
import { WorkspacePanel } from "@/components/WorkspacePanel";
import { AdminAssetsPanel } from "@/components/admin/AdminAssetsPanel";
import { AdminIdentityPanel } from "@/components/admin/AdminIdentityPanel";
import { AdminLabsPanel } from "@/components/admin/AdminLabsPanel";
import { AdminLeadsPanel } from "@/components/admin/AdminLeadsPanel";
import { AdminSettingsPanel } from "@/components/admin/AdminSettingsPanel";
import { AdminUsersPanel } from "@/components/admin/AdminUsersPanel";
import { AdminVaultPanel } from "@/components/admin/AdminVaultPanel";
import { AirlockRdpCanvas } from "@/components/shared/AirlockRdpCanvas";
import { DataState } from "@/components/shared/DataState";
import { SectionTabs } from "@/components/shared/SectionTabs";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useTheme } from "@/context/ThemeContext";
import {
  useBoardBlueprintQuery,
  useConciergeStatusQuery,
  useHealthQuery,
  useMetaQuery,
  useTopologyQuery,
} from "@/hooks/useAirlockQueries";
import { createGuestShare, GuestShareStatus } from "@/lib/api";
import {
  AirlockSection,
  getSectionHeading,
  getSectionTabs,
  isAdminPrincipal,
  isPrimaryNavAllowed,
  isSectionAllowed,
  PRIMARY_NAV_GROUPS,
  PrimaryNavItem,
} from "@/lib/navigation";
import { LOCALE_LABELS, SupportedLocale } from "@/locales/translations";

export type { AirlockSection };

const LOCALES: SupportedLocale[] = ["en", "nl", "de", "fr", "it", "es"];

function NavItemIcon({
  iconName,
  className,
}: {
  iconName: PrimaryNavItem["iconName"];
  className?: string;
}) {
  switch (iconName) {
    case "home":
      return <Home className={className} />;
    case "connect":
      return <Terminal className={className} />;
    case "requests":
      return <ClipboardList className={className} />;
    case "activity":
      return <Activity className={className} />;
    case "workflows":
      return <SlidersHorizontal className={className} />;
    case "systems":
      return <Server className={className} />;
    case "people":
      return <Users className={className} />;
  }
}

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

function RemoteDesktopAndVendorToolbox() {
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
      setShareError("Sign in to issue a temporary vendor pass.");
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
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Monitor className="size-4 text-dutchOrange" />
              {t("rdpTitle")}
            </CardTitle>
            <Button
              type="button"
              size="sm"
              className="cursor-pointer"
              onClick={() => setRdpOpen((prev) => !prev)}
            >
              {rdpOpen ? t("close") : t("rdpLaunch")}
            </Button>
          </div>
          <CardDescription>
            Launch a browser-based remote desktop session guarded by access and clipboard controls.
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
            Issue a monitored single-use browser link and 6-digit verification PIN for a vendor.
          </CardDescription>
        </CardHeader>
        <CardContent className="gap-3">
          <form onSubmit={handleIssueShare} className="flex flex-wrap items-center gap-2">
            <Input
              value={targetSessionId}
              onChange={(e) => setTargetSessionId(e.target.value)}
              placeholder="Target System ID"
              className="w-40 font-mono text-xs"
            />
            <Input
              value={vendorEmail}
              onChange={(e) => setVendorEmail(e.target.value)}
              placeholder="vendor@partner.eu"
              className="flex-1"
            />
            <Button type="submit" size="sm" className="cursor-pointer">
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
                  <Badge variant="success">PIN: {issuedShare.verification_code}</Badge>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="cursor-pointer"
                    onClick={copyVendorInvite}
                  >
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
  );
}

function GraphDataSection({
  selectedNodeId,
  onSelectNode,
}: {
  selectedNodeId: string | null;
  onSelectNode: (id: string | null) => void;
}) {
  const topologyQuery = useTopologyQuery();
  return (
    <DataState
      isLoading={topologyQuery.isLoading}
      error={topologyQuery.error}
      onRetry={() => topologyQuery.refetch()}
    >
      <AccessPathsPreview
        topology={topologyQuery.data ?? null}
        selectedNodeId={selectedNodeId}
        onSelectNode={onSelectNode}
      />
    </DataState>
  );
}

function BoardDataSection({
  selectedNodeId,
  onSelectNode,
}: {
  selectedNodeId: string | null;
  onSelectNode: (id: string | null) => void;
}) {
  const boardQuery = useBoardBlueprintQuery();
  return (
    <DataState
      isLoading={boardQuery.isLoading}
      error={boardQuery.error}
      onRetry={() => boardQuery.refetch()}
    >
      <OnboardingKanbanBoard
        blueprint={boardQuery.data ?? null}
        selectedGraphNodeId={selectedNodeId}
        onSelectGraphNode={onSelectNode}
      />
    </DataState>
  );
}

function AirlockDashboardShell({ activeSection }: { activeSection: AirlockSection }) {
  const { locale, setLocale, t } = useLanguage();
  const { theme, toggleTheme } = useTheme();
  const { principal, signOut } = useAuth();
  const [selectedGraphNodeId, setSelectedGraphNodeId] = useState<string | null>(null);
  const [assistantOpen, setAssistantOpen] = useState(false);

  const healthQuery = useHealthQuery();
  const metaQuery = useMetaQuery();
  const conciergeStatusQuery = useConciergeStatusQuery();
  const conciergeEnabled = conciergeStatusQuery.data?.enabled !== false;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setAssistantOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const health = healthQuery.data ?? null;
  const meta = metaQuery.data ?? null;
  const overallOk = health?.status === "ok";
  const productionMode = Boolean(meta?.production_mode);
  const isAdmin = isAdminPrincipal(principal);

  const visibleNavGroups = useMemo(
    () =>
      PRIMARY_NAV_GROUPS.map((group) => ({
        ...group,
        items: group.items.filter((item) => isPrimaryNavAllowed(item, principal, productionMode)),
      })).filter((group) => group.items.length > 0),
    [principal, productionMode]
  );

  const allVisibleNavItems = useMemo(
    () => visibleNavGroups.flatMap((group) => group.items),
    [visibleNavGroups]
  );

  const sectionTabs = useMemo(
    () => getSectionTabs(activeSection, principal, productionMode),
    [activeSection, principal, productionMode]
  );

  const canViewActiveSection = isSectionAllowed(activeSection, principal, productionMode);
  const heading = getSectionHeading(activeSection);

  const renderSectionContent = () => {
    if (!canViewActiveSection) {
      return (
        <Alert variant="destructive">
          <AlertTitle>Access Restricted</AlertTitle>
          <AlertDescription>
            Your role ({principal?.role || "Operator"}) does not include access to this page.
          </AlertDescription>
        </Alert>
      );
    }

    switch (activeSection) {
      case "graph":
        return (
          <GraphDataSection
            selectedNodeId={selectedGraphNodeId}
            onSelectNode={setSelectedGraphNodeId}
          />
        );
      case "onboarding":
        return (
          <BoardDataSection
            selectedNodeId={selectedGraphNodeId}
            onSelectNode={setSelectedGraphNodeId}
          />
        );
      case "packs":
        return <SectorPacksPanel />;
      case "workspace":
        return (
          <div className="flex flex-col gap-6">
            <WorkspacePanel />
            <RemoteDesktopAndVendorToolbox />
          </div>
        );
      case "requests":
        return <RequestsPanel />;
      case "tickets":
        return <TicketDeskPanel />;
      case "gateways":
        return <OtGatewaysPanel />;
      case "fleet":
        return <FleetDashboardPanel />;
      case "approvals":
        return <ApprovalsLiveConsolePanel />;
      case "audits":
        return <AuditsExplorerPanel />;
      case "identity":
        return <IdentityAuthPanel />;
      case "workflows":
        return <WorkflowBuilderPanel />;
      case "policies":
        return <PolicyAclsPanel />;
      case "sessions":
        return <SessionSearchPanel />;
      case "sentinel":
        return (
          <div className="flex flex-col gap-6">
            <SentinelSandbox mode="sentinel" />
            <ComplianceMcpPanel />
          </div>
        );
      case "sandbox":
        return <SentinelSandbox mode="sandbox" />;
      case "admin-assets":
        return <AdminAssetsPanel />;
      case "admin-vault":
        return <AdminVaultPanel />;
      case "admin-labs":
        return <AdminLabsPanel />;
      case "admin-users":
        return <AdminUsersPanel />;
      case "admin-identity":
        return <AdminIdentityPanel />;
      case "admin-settings":
        return <AdminSettingsPanel />;
      case "admin-leads":
        return <AdminLeadsPanel />;
      case "concierge":
        return <ConciergeCommandCenter />;
      case "account":
        return <AccountSecurityPanel />;
      default:
        return <RoleHomeDashboard onOpenAssistant={() => setAssistantOpen(true)} />;
    }
  };

  return (
    <div className="flex min-h-screen bg-canvas text-primary">
      <aside className="hidden w-60 shrink-0 flex-col justify-between border-r border-hairline bg-surface p-4 lg:flex">
        <div className="flex flex-col gap-6">
          <Link href="/" className="flex cursor-pointer items-center gap-2.5">
            <div className="flex size-8 items-center justify-center rounded-md bg-action text-white">
              <Lock className="size-4" />
            </div>
            <div className="flex flex-col">
              <span className="text-sm font-semibold tracking-tight">{t("brand")}</span>
              <span className="text-[11px] text-muted">
                {meta?.organization || "OT & Operations Access"}
              </span>
            </div>
          </Link>

          <nav aria-label="Primary" className="flex flex-col gap-5">
            {visibleNavGroups.map((group) => (
              <div key={group.groupKey} className="flex flex-col gap-1">
                <span className="px-3 text-[10px] font-semibold uppercase tracking-wider text-muted">
                  {t(group.groupKey)}
                </span>
                {group.items.map(({ id, href, labelKey, iconName, matches }) => {
                  const active = matches.includes(activeSection);
                  return (
                    <Link
                      key={id}
                      href={href}
                      className={`flex cursor-pointer items-center gap-2.5 rounded-md px-3 py-2 text-xs font-medium transition-colors duration-150 ${
                        active
                          ? "bg-action text-white shadow-sm"
                          : "text-secondary hover:bg-subtle hover:text-primary"
                      }`}
                    >
                      <NavItemIcon iconName={iconName} className="size-4 shrink-0" />
                      <span>{t(labelKey)}</span>
                    </Link>
                  );
                })}
              </div>
            ))}
          </nav>
        </div>

        <div className="flex flex-col gap-2.5 border-t border-hairline pt-4">
          {isAdmin && (
            <Link
              href="/admin/settings"
              className={`flex cursor-pointer items-center gap-2.5 rounded-md px-3 py-2 text-xs font-medium transition-colors duration-150 ${
                activeSection === "admin-settings"
                  ? "bg-action text-white"
                  : "text-secondary hover:bg-subtle hover:text-primary"
              }`}
            >
              <Settings className="size-4 shrink-0" />
              <span>{t("tabAdminSettings")}</span>
            </Link>
          )}

          <Link
            href="/account"
            className={`flex cursor-pointer items-center gap-2.5 rounded-md px-3 py-2 text-xs font-medium transition-colors duration-150 ${
              activeSection === "account"
                ? "bg-action text-white"
                : "text-secondary hover:bg-subtle hover:text-primary"
            }`}
          >
            <UserCog className="size-4 shrink-0" />
            <span>{t("tabAccount")}</span>
          </Link>

          <div className="flex items-center gap-2 pt-1">
            <Select value={locale} onValueChange={(v) => setLocale(v as SupportedLocale)}>
              <SelectTrigger aria-label="Language" className="h-8 flex-1 text-xs">
                <Globe className="mr-1.5 size-3.5 text-muted" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LOCALES.map((code) => (
                  <SelectItem key={code} value={code}>
                    {LOCALE_LABELS[code]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 cursor-pointer px-2.5"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? t("themeLight") : t("themeDark")}
              title={theme === "dark" ? t("themeLight") : t("themeDark")}
            >
              {theme === "dark" ? <Sun className="size-3.5" /> : <Moon className="size-3.5" />}
            </Button>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-hairline bg-surface/95 backdrop-blur">
          <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-3">
            <div className="flex flex-col gap-0.5">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold tracking-tight lg:hidden">
                  {t("brand")} ·
                </span>
                <h1 className="text-sm font-semibold tracking-tight text-primary">
                  {heading.title}
                </h1>
              </div>
              <p className="text-xs text-muted">{heading.description}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isAdmin ? (
                <Link href="/admin/settings#system-health" className="cursor-pointer">
                  <Badge variant={health ? (overallOk ? "success" : "warning") : "default"}>
                    <CheckCircle2 className="mr-1 size-3" />
                    {health
                      ? overallOk
                        ? t("systemHealthy")
                        : t("systemAttention")
                      : t("statusChecking")}
                  </Badge>
                </Link>
              ) : (
                <Badge variant={health ? (overallOk ? "success" : "warning") : "default"}>
                  <CheckCircle2 className="mr-1 size-3" />
                  {health
                    ? overallOk
                      ? t("systemHealthy")
                      : t("systemAttention")
                    : t("statusChecking")}
                </Badge>
              )}

              <Button
                type="button"
                variant="outline"
                size="sm"
                className="cursor-pointer"
                onClick={() => setAssistantOpen(true)}
              >
                <Sparkles className="size-3.5 text-dutchOrange" data-icon="inline-start" />
                {t("askAi")}
              </Button>

              {principal?.authenticated ? (
                <div className="flex items-center gap-1.5">
                  <Link href="/account" className="cursor-pointer">
                    <Badge variant="default">
                      <UserCheck className="mr-1 size-3 text-dutchOrange" />
                      {principal.username}
                    </Badge>
                  </Link>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="cursor-pointer"
                    onClick={() => void signOut()}
                  >
                    <LogOut className="size-3.5" data-icon="inline-start" />
                    {t("signOut")}
                  </Button>
                </div>
              ) : (
                <Button asChild type="button" variant="outline" size="sm">
                  <Link href="/login" className="cursor-pointer">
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
            {allVisibleNavItems.map(({ id, href, labelKey, matches }) => {
              const active = matches.includes(activeSection);
              return (
                <Link
                  key={id}
                  href={href}
                  className={`shrink-0 cursor-pointer rounded px-2.5 py-1 text-xs font-medium ${
                    active
                      ? "bg-action text-white"
                      : "text-secondary hover:bg-subtle hover:text-primary"
                  }`}
                >
                  {t(labelKey)}
                </Link>
              );
            })}
            {isAdmin && (
              <Link
                href="/admin/settings"
                className={`shrink-0 cursor-pointer rounded px-2.5 py-1 text-xs font-medium ${
                  activeSection === "admin-settings"
                    ? "bg-action text-white"
                    : "text-secondary hover:bg-subtle hover:text-primary"
                }`}
              >
                {t("tabAdminSettings")}
              </Link>
            )}
          </nav>
        </header>

        <main className="mx-auto flex w-full max-w-7xl flex-col gap-5 px-6 py-6">
          <SectionTabs tabs={sectionTabs} activeSection={activeSection} />
          {renderSectionContent()}
        </main>
      </div>

      {conciergeEnabled ? (
        <Dialog open={assistantOpen} onOpenChange={setAssistantOpen}>
          <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
            <DialogHeader className="flex flex-row items-center justify-between gap-2">
              <DialogTitle className="flex items-center gap-2">
                <Sparkles className="size-4 text-dutchOrange" />
                Airlock Concierge Crew
              </DialogTitle>
              <Button asChild size="sm" variant="outline" onClick={() => setAssistantOpen(false)}>
                <Link href="/concierge">Open Full Workspace</Link>
              </Button>
            </DialogHeader>
            <ConciergeCommandCenter compact />
          </DialogContent>
        </Dialog>
      ) : (
        <AiAssistantDrawer open={assistantOpen} onOpenChange={setAssistantOpen} />
      )}
    </div>
  );
}
