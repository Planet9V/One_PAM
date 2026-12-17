"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Columns3,
  Compass,
  FlaskConical,
  Globe,
  Home,
  KeyRound,
  Layers,
  Lock,
  LogIn,
  LogOut,
  Menu,
  Moon,
  Network,
  Search,
  Server,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Terminal,
  Ticket,
  UserCheck,
  UserCog,
  Users,
  X,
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
import { AddEquipmentDrawer } from "@/components/ops/AddEquipmentDrawer";
import { ClientLabSwitcher } from "@/components/ops/ClientLabSwitcher";
import { GrantVendorAccessDrawer } from "@/components/ops/GrantVendorAccessDrawer";
import { GuidedDemoTour } from "@/components/ops/GuidedDemoTour";
import { DataState } from "@/components/shared/DataState";
import { SectionTabs } from "@/components/shared/SectionTabs";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/context/AuthContext";
import { useDemoOps } from "@/context/DemoOpsContext";
import { useLanguage } from "@/context/LanguageContext";
import { useTheme } from "@/context/ThemeContext";
import {
  useActiveSessionsQuery,
  useAdminLabsQuery,
  useBoardBlueprintQuery,
  useConciergeStatusQuery,
  useHealthQuery,
  useJitRequestsQuery,
  useMetaQuery,
  useTopologyQuery,
} from "@/hooks/useAirlockQueries";
import {
  ADMIN_HUB_SECTIONS,
  ADMIN_NAV_ITEMS,
  AirlockSection,
  DEMO_LAB_NAV_ITEMS,
  getSectionHeading,
  getSectionTabs,
  hasAnyPermission,
  isAdminPrincipal,
  isPrimaryNavAllowed,
  isSectionAllowed,
  PRIMARY_NAV_GROUPS,
  PrimaryNavItem,
} from "@/lib/navigation";
import { detectActiveClientSector } from "@/lib/sectorDemos";
import { LOCALE_LABELS, SupportedLocale } from "@/locales/translations";

export type { AirlockSection };

const LOCALES: SupportedLocale[] = ["en", "nl", "de", "fr", "it", "es"];

interface DemoRoleOption {
  username: string;
  shortLabel: string;
  fullLabel: string;
  defaultPassword: string;
}

const DEMO_ROLE_OPTIONS: readonly DemoRoleOption[] = [
  {
    username: "elena",
    shortLabel: "Elena · Approver",
    fullLabel: "Elena — Facility Manager (Stage 2 Approver)",
    defaultPassword: "OTLead!2026",
  },
  {
    username: "priya",
    shortLabel: "Priya · OT Lead",
    fullLabel: "Priya — OT Controls Lead (Stage 1 Approver)",
    defaultPassword: "OTLead!2026",
  },
  {
    username: "marcus",
    shortLabel: "Marcus · Engineer",
    fullLabel: "Marcus — Controls Engineer",
    defaultPassword: "OTLead!2026",
  },
  {
    username: "dana",
    shortLabel: "Dana · Dispatcher",
    fullLabel: "Dana — Dispatcher",
    defaultPassword: "OTLead!2026",
  },
  {
    username: "casey",
    shortLabel: "Casey · Auditor",
    fullLabel: "Casey — Compliance Auditor",
    defaultPassword: "OTLead!2026",
  },
  {
    username: "admin",
    shortLabel: "System Admin",
    fullLabel: "System Admin — Full Access",
    defaultPassword: "AirlockAdmin!2026",
  },
];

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
        Loading Eigenia Airlock...
      </div>
    );
  }
  if (requiresSignIn) {
    return <AirlockLoginPage />;
  }
  return <AirlockDashboardShell activeSection={activeSection} />;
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
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const { locale, setLocale, t } = useLanguage();
  const { theme, toggleTheme } = useTheme();
  const { principal, signIn, signOut } = useAuth();
  const { openGrantDrawer, tourOpen, startTour, closeTour, recordVisitedRoute } = useDemoOps();

  const [selectedGraphNodeId, setSelectedGraphNodeId] = useState<string | null>(null);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [navFilter, setNavFilter] = useState("");
  const [adminGroupOpen, setAdminGroupOpen] = useState(() =>
    ADMIN_HUB_SECTIONS.includes(activeSection)
  );
  const [switchingRole, setSwitchingRole] = useState(false);
  const [adminPromptOpen, setAdminPromptOpen] = useState(false);
  const [adminPassword, setAdminPassword] = useState("");
  const [adminPromptError, setAdminPromptError] = useState<string | null>(null);

  const healthQuery = useHealthQuery();
  const metaQuery = useMetaQuery();
  const labsQuery = useAdminLabsQuery();
  const activeSessionsQuery = useActiveSessionsQuery();
  const jitRequestsQuery = useJitRequestsQuery();
  const conciergeStatusQuery = useConciergeStatusQuery();
  const conciergeEnabled = conciergeStatusQuery.data?.enabled !== false;

  useEffect(() => {
    if (pathname) recordVisitedRoute(pathname);
  }, [pathname, recordVisitedRoute]);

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
  const activeSessionsCount = (activeSessionsQuery.data ?? []).length;
  const pendingApprovalsCount = useMemo(
    () => (jitRequestsQuery.data ?? []).filter((r) => r.status === "pending").length,
    [jitRequestsQuery.data]
  );
  const activeLabsCount = useMemo(
    () => (labsQuery.data?.labs ?? []).filter((l) => l.active).length,
    [labsQuery.data]
  );
  const totalLabsCount = (labsQuery.data?.labs ?? []).length;
  const activeSector = detectActiveClientSector(labsQuery.data?.labs ?? []);

  const canGrantVendorPass = hasAnyPermission(
    ["single_use:issue", "jit:request"],
    principal
  );

  const currentUsername = principal?.username?.toLowerCase() ?? "";
  const matchedDemoRole = DEMO_ROLE_OPTIONS.find((r) => r.username === currentUsername);

  const handleDemoRoleSwitch = async (targetUsername: string) => {
    if (!targetUsername || targetUsername === currentUsername) return;
    const target = DEMO_ROLE_OPTIONS.find((r) => r.username === targetUsername);
    if (!target) return;

    setSwitchingRole(true);
    setAdminPromptError(null);
    try {
      await signIn(target.username, target.defaultPassword);
      await queryClient.invalidateQueries();
    } catch {
      if (target.username === "admin") {
        setAdminPassword("");
        setAdminPromptError(null);
        setAdminPromptOpen(true);
      }
    } finally {
      setSwitchingRole(false);
    }
  };

  const handleAdminPromptSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminPassword.trim()) return;
    setSwitchingRole(true);
    setAdminPromptError(null);
    try {
      await signIn("admin", adminPassword);
      await queryClient.invalidateQueries();
      setAdminPromptOpen(false);
      setAdminPassword("");
    } catch (err) {
      setAdminPromptError(
        err instanceof Error ? err.message : "Invalid System Admin password."
      );
    } finally {
      setSwitchingRole(false);
    }
  };

  const visibleNavItems = useMemo(
    () =>
      PRIMARY_NAV_GROUPS.flatMap((group) =>
        group.items.filter((item) => isPrimaryNavAllowed(item, principal, productionMode))
      ),
    [principal, productionMode]
  );

  const visibleDemoLabItems = useMemo(
    () =>
      DEMO_LAB_NAV_ITEMS.filter((item) =>
        hasAnyPermission(item.requiredPermissions, principal)
      ),
    [principal]
  );

  const visibleAdminItems = useMemo(
    () =>
      isAdmin
        ? ADMIN_NAV_ITEMS.filter((item) =>
            hasAnyPermission(item.requiredPermissions, principal)
          )
        : [],
    [isAdmin, principal]
  );

  const directBoardLinks = useMemo(
    () =>
      [
        {
          id: "approvals" as AirlockSection,
          href: "/approvals",
          label: "Approvals Queue",
          keywords: "4-eyes approve pending jit review",
          icon: <ClipboardCheck className="size-3.5 shrink-0" />,
          badge: pendingApprovalsCount > 0 ? `${pendingApprovalsCount}` : undefined,
        },
        {
          id: "tickets" as AirlockSection,
          href: "/tickets",
          label: "Work Orders Board",
          keywords: "tickets kanban maintenance desk",
          icon: <Ticket className="size-3.5 shrink-0" />,
        },
        {
          id: "graph" as AirlockSection,
          href: "/graph",
          label: "Live Access Map",
          keywords: "topology network graph paths",
          icon: <Network className="size-3.5 shrink-0" />,
        },
        {
          id: "onboarding" as AirlockSection,
          href: "/onboarding",
          label: "Onboarding Kanban",
          keywords: "kanban blueprint columns cards",
          icon: <Columns3 className="size-3.5 shrink-0" />,
        },
        {
          id: "audits" as AirlockSection,
          href: "/audits",
          label: "Evidence Binder",
          keywords: "compliance audit logs nerc iec62443 export",
          icon: <ShieldCheck className="size-3.5 shrink-0" />,
        },
      ].filter((item) => isSectionAllowed(item.id, principal, productionMode)),
    [principal, productionMode, pendingApprovalsCount]
  );

  const navQuery = navFilter.trim().toLowerCase();
  const matchesNavQuery = (label: string, extra = "") =>
    !navQuery || `${label} ${extra}`.toLowerCase().includes(navQuery);

  const breadcrumbGroup = useMemo(() => {
    if (activeSection === "overview") return null;
    if (ADMIN_HUB_SECTIONS.includes(activeSection)) return "Administration";
    if (["approvals", "requests", "tickets"].includes(activeSection)) return "Vendor Access";
    if (["workflows", "graph", "onboarding", "policies", "sentinel", "sandbox"].includes(activeSection)) {
      return "Access Design";
    }
    if (["sessions", "audits"].includes(activeSection)) return "Monitoring & Proof";
    return "Operations";
  }, [activeSection]);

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
        return <WorkspacePanel />;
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
        return <RoleHomeDashboard />;
    }
  };

  const sidebarContent = (collapsed: boolean) => (
    <div className="flex h-full flex-col justify-between">
      <div className="flex flex-col gap-5 overflow-y-auto px-3 py-4">
        {/* Brand */}
        <div className="flex items-center justify-between gap-2 px-1">
          <Link
            href="/"
            onClick={() => setMobileMenuOpen(false)}
            className="flex min-w-0 cursor-pointer items-center gap-2.5"
          >
            <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-dutchOrange text-white shadow-sm">
              <Lock className="size-4" />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold tracking-tight text-primary">
                  {t("brand")}
                </div>
                <div className="truncate text-[11px] text-muted">
                  {meta?.organization || "OT Operations Access"}
                </div>
              </div>
            )}
          </Link>
        </div>

        {/* Quick Navigation Filter */}
        {!collapsed && (
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted" />
            <Input
              value={navFilter}
              onChange={(e) => setNavFilter(e.target.value)}
              placeholder="Jump to page (AI, Kanban...)"
              aria-label="Filter navigation"
              className="h-8 pl-8 pr-7 text-xs"
            />
            {navFilter && (
              <button
                type="button"
                aria-label="Clear navigation filter"
                onClick={() => setNavFilter("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer rounded p-0.5 text-muted hover:text-primary"
              >
                <X className="size-3" />
              </button>
            )}
          </div>
        )}

        {/* Primary Operations Navigation */}
        {visibleNavItems.some(({ id, labelKey }) => {
          const friendlyLabel =
            id === "overview"
              ? "Operations Monitor"
              : id === "workflows"
                ? "Access Flow Designer"
                : id === "workspace"
                  ? "OT Equipment"
                  : id === "requests"
                    ? "Vendor Access"
                    : id === "sessions"
                      ? "Sessions & Audits"
                      : t(labelKey);
          return matchesNavQuery(friendlyLabel, id);
        }) && (
        <div className="space-y-1">
          {!collapsed && (
            <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
              Operations
            </div>
          )}
          <nav aria-label="Primary" className="space-y-0.5">
            {visibleNavItems
              .filter(({ id, labelKey }) => {
                const friendlyLabel =
                  id === "overview"
                    ? "Operations Monitor"
                    : id === "workflows"
                      ? "Access Flow Designer"
                      : id === "workspace"
                        ? "OT Equipment"
                        : id === "requests"
                          ? "Vendor Access"
                          : id === "sessions"
                            ? "Sessions & Audits"
                            : t(labelKey);
                return matchesNavQuery(friendlyLabel, id);
              })
              .map(({ id, href, labelKey, iconName, matches }) => {
                const active =
                  activeSection === id ||
                  (matches.includes(activeSection) &&
                    !directBoardLinks.some((d) => d.id === activeSection));
                const friendlyLabel =
                  id === "overview"
                    ? "Operations Monitor"
                    : id === "workflows"
                      ? "Access Flow Designer"
                      : id === "workspace"
                        ? "OT Equipment"
                        : id === "requests"
                          ? "Vendor Access"
                          : id === "sessions"
                            ? "Sessions & Audits"
                            : t(labelKey);

                const resolvedHref =
                  id === "requests" && !isSectionAllowed("requests", principal, productionMode)
                    ? isSectionAllowed("approvals", principal, productionMode)
                      ? "/approvals"
                      : "/tickets"
                    : href;

                return (
                  <Link
                    key={id}
                    href={resolvedHref}
                    onClick={() => setMobileMenuOpen(false)}
                    title={collapsed ? friendlyLabel : undefined}
                    className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors ${
                      active
                        ? "bg-dutchOrange/12 text-dutchOrange"
                        : "text-secondary hover:bg-subtle hover:text-primary"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <NavItemIcon iconName={iconName} className="size-4 shrink-0" />
                      {!collapsed && <span className="truncate">{friendlyLabel}</span>}
                    </span>
                    {!collapsed && id === "overview" && activeSessionsCount > 0 && (
                      <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                        {activeSessionsCount} OPEN
                      </span>
                    )}
                  </Link>
                );
              })}
          </nav>
        </div>
        )}

        {/* Direct Views & Kanban Boards */}
        {directBoardLinks.some((item) => matchesNavQuery(item.label, item.keywords)) && (
          <div className="space-y-1 border-t border-hairline pt-3">
            {!collapsed && (
              <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
                Boards &amp; Views
              </div>
            )}
            <nav aria-label="Boards and Views" className="space-y-0.5">
              {directBoardLinks
                .filter((item) => matchesNavQuery(item.label, item.keywords))
                .map((item) => {
                  const active = activeSection === item.id;
                  return (
                    <Link
                      key={item.id}
                      href={item.href}
                      onClick={() => setMobileMenuOpen(false)}
                      title={collapsed ? item.label : undefined}
                      className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                        active
                          ? "bg-dutchOrange/12 text-dutchOrange"
                          : "text-secondary hover:bg-subtle hover:text-primary"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        {item.icon}
                        {!collapsed && <span className="truncate">{item.label}</span>}
                      </span>
                      {!collapsed && item.badge && (
                        <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                          {item.badge}
                        </span>
                      )}
                    </Link>
                  );
                })}
            </nav>
          </div>
        )}

        {/* Client Labs & Demo Profiles */}
        {visibleDemoLabItems.some((item) => matchesNavQuery(item.label, "lab sector demo")) && (
          <div className="space-y-1 border-t border-hairline pt-3">
            {!collapsed && (
              <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
                Client Labs &amp; Templates
              </div>
            )}
            <nav aria-label="Client Labs" className="space-y-0.5">
              {visibleDemoLabItems
                .filter((item) => matchesNavQuery(item.label, "lab sector demo"))
                .map((item) => {
                  const active = activeSection === item.id;
                  return (
                    <Link
                      key={item.id}
                      href={item.href}
                      onClick={() => setMobileMenuOpen(false)}
                      title={collapsed ? item.label : undefined}
                      className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                        active
                          ? "bg-dutchOrange/12 text-dutchOrange"
                          : "text-secondary hover:bg-subtle hover:text-primary"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        {item.id === "admin-labs" ? (
                          <FlaskConical className="size-3.5 shrink-0" />
                        ) : (
                          <Layers className="size-3.5 shrink-0" />
                        )}
                        {!collapsed && <span className="truncate">{item.label}</span>}
                      </span>
                      {!collapsed && item.id === "admin-labs" && totalLabsCount > 0 && (
                        <span className="font-mono text-[10px] text-muted">
                          {activeLabsCount}/{totalLabsCount}
                        </span>
                      )}
                    </Link>
                  );
                })}
            </nav>
          </div>
        )}

        {/* Collapsible Admin Group */}
        {visibleAdminItems.some((item) =>
          matchesNavQuery(
            item.label,
            item.id === "admin-settings" ? "ai providers gemini openrouter deepseek llm keys" : item.id
          )
        ) && (
          <div className="space-y-1 border-t border-hairline pt-3">
            <button
              type="button"
              onClick={() => setAdminGroupOpen((o) => !o)}
              className="flex w-full cursor-pointer items-center justify-between px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted hover:text-primary"
            >
              {!collapsed ? (
                <>
                  <span>Administration</span>
                  <ChevronDown
                    className={`size-3 transition-transform ${
                      adminGroupOpen || Boolean(navQuery) ? "rotate-180" : ""
                    }`}
                  />
                </>
              ) : (
                <Settings className="mx-auto size-4" />
              )}
            </button>

            {(adminGroupOpen || collapsed || Boolean(navQuery)) && (
              <nav aria-label="Admin" className="space-y-0.5">
                {visibleAdminItems
                  .filter((item) =>
                    matchesNavQuery(
                      item.label,
                      item.id === "admin-settings"
                        ? "ai providers gemini openrouter deepseek llm keys"
                        : item.id
                    )
                  )
                  .map((item) => {
                    const active = activeSection === item.id;
                    return (
                      <Link
                        key={item.id}
                        href={item.href}
                        onClick={() => setMobileMenuOpen(false)}
                        title={collapsed ? item.label : undefined}
                        className={`flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                          active
                            ? "bg-dutchOrange/12 text-dutchOrange"
                            : "text-secondary hover:bg-subtle hover:text-primary"
                        }`}
                      >
                        <Settings className="size-3.5 shrink-0 opacity-75" />
                        {!collapsed && <span className="truncate">{item.label}</span>}
                      </Link>
                    );
                  })}
              </nav>
            )}
          </div>
        )}
      </div>

      {/* Footer Account & Collapse */}
      <div className="border-t border-hairline p-3">
        {principal?.authenticated ? (
          <div className="flex items-center justify-between gap-2">
            <Link
              href="/account"
              onClick={() => setMobileMenuOpen(false)}
              className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-subtle"
            >
              <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-dutchOrange/15 text-dutchOrange">
                <UserCheck className="size-3.5" />
              </div>
              {!collapsed && (
                <div className="min-w-0">
                  <div className="truncate font-semibold text-primary">{principal.username}</div>
                  <div className="truncate text-[10px] text-muted">{principal.role}</div>
                </div>
              )}
            </Link>
            {!collapsed && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="size-8 cursor-pointer p-0 text-muted hover:text-primary"
                onClick={() => void signOut()}
                title={t("signOut")}
                aria-label={t("signOut")}
              >
                <LogOut className="size-3.5" />
              </Button>
            )}
          </div>
        ) : (
          <Button asChild variant="outline" size="sm" className="w-full">
            <Link href="/login">
              <LogIn className="size-3.5" data-icon="inline-start" />
              {!collapsed && t("signIn")}
            </Link>
          </Button>
        )}

        <button
          type="button"
          onClick={() => setSidebarCollapsed((c) => !c)}
          className="mt-2 hidden w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-hairline bg-subtle/60 py-1 text-[11px] text-muted hover:text-primary lg:flex"
        >
          {collapsed ? (
            <ChevronRight className="size-3.5" />
          ) : (
            <>
              <ChevronLeft className="size-3.5" />
              <span>Collapse sidebar</span>
            </>
          )}
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-canvas text-primary">
      {/* Desktop Left Sidebar */}
      <aside
        className={`sticky top-0 hidden h-screen shrink-0 border-r border-hairline bg-surface transition-[width] duration-200 lg:block ${
          sidebarCollapsed ? "w-16" : "w-60"
        }`}
      >
        {sidebarContent(sidebarCollapsed)}
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 h-full w-64 border-r border-hairline bg-surface">
            <button
              type="button"
              aria-label="Close navigation"
              onClick={() => setMobileMenuOpen(false)}
              className="absolute right-3 top-3 cursor-pointer rounded p-1 text-muted hover:bg-subtle hover:text-primary"
            >
              <X className="size-4" />
            </button>
            {sidebarContent(false)}
          </aside>
        </div>
      )}

      {/* Right Workspace Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Clean Single-Row Top Utility Bar */}
        <header className="sticky top-0 z-30 border-b border-hairline bg-surface/92 backdrop-blur-md shadow-[inset_0_-1px_0_var(--bezel-highlight)]">
          <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6">
            <div className="flex min-w-0 shrink-0 items-center gap-2.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="size-8 cursor-pointer p-0 lg:hidden"
                aria-label="Open navigation"
                onClick={() => setMobileMenuOpen(true)}
              >
                <Menu className="size-4" />
              </Button>
              <div className="min-w-0">
                {breadcrumbGroup && (
                  <div className="hidden items-center gap-1 whitespace-nowrap text-[10px] text-muted sm:flex">
                    <Link href="/" className="hover:text-primary">
                      Home
                    </Link>
                    <span>/</span>
                    <span>{breadcrumbGroup}</span>
                  </div>
                )}
                <h1 className="whitespace-nowrap text-sm font-semibold tracking-tight text-primary sm:text-base">
                  {heading.title}
                </h1>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 2xl:gap-2">
              <ClientLabSwitcher />

              {!productionMode && (
                <Select
                  value={matchedDemoRole ? matchedDemoRole.username : currentUsername || undefined}
                  disabled={switchingRole}
                  onValueChange={(v) => void handleDemoRoleSwitch(v)}
                >
                  <SelectTrigger
                    aria-label="Switch Demo Role"
                    data-testid="demo-role-switcher"
                    className="h-8 w-[142px] whitespace-nowrap rounded-md text-xs 2xl:w-[168px]"
                  >
                    <UserCheck className="mr-1.5 size-3.5 shrink-0 text-dutchOrange" />
                    <SelectValue placeholder={principal?.username || "Switch Role"}>
                      {switchingRole
                        ? "Switching..."
                        : matchedDemoRole?.shortLabel ||
                          (principal?.username ? `${principal.username}` : "Switch Role")}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {!matchedDemoRole && principal?.username && (
                      <SelectItem value={currentUsername}>
                        {principal.username} ({principal.role})
                      </SelectItem>
                    )}
                    {DEMO_ROLE_OPTIONS.map((roleOpt) => (
                      <SelectItem key={roleOpt.username} value={roleOpt.username}>
                        {roleOpt.fullLabel}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}

              <Button
                type="button"
                variant={tourOpen ? "default" : "outline"}
                size="sm"
                title={tourOpen ? "Guided Tour Active" : "Start Guided Tour"}
                aria-label={tourOpen ? "Guided Tour Active" : "Start Guided Tour"}
                className="h-8 cursor-pointer gap-1.5 rounded-md px-2 text-xs 2xl:px-2.5"
                onClick={() => (tourOpen ? closeTour() : startTour(activeSector.key))}
              >
                <Compass className="size-3.5" />
                <span className="hidden 2xl:inline">{tourOpen ? "Tour Active" : "Guided Tour"}</span>
              </Button>

              {canGrantVendorPass && (
                <Button
                  type="button"
                  size="sm"
                  className="h-8 cursor-pointer gap-1.5 rounded-md px-2.5 text-xs font-semibold shadow-sm 2xl:px-3"
                  onClick={() =>
                    openGrantDrawer({
                      assetId: activeSector.primaryAssetId,
                      vendorEmail: activeSector.defaultVendorEmail,
                      reason: activeSector.defaultWorkSummary,
                    })
                  }
                >
                  <KeyRound className="size-3.5" />
                  <span className="hidden 2xl:inline">Grant Vendor Access</span>
                  <span className="hidden sm:inline 2xl:hidden">Grant Access</span>
                  <span className="sm:hidden">Grant</span>
                </Button>
              )}

              <Link
                href={isAdmin ? "/admin/settings#system-health" : "/sessions"}
                title={health ? (overallOk ? t("systemHealthy") : t("systemAttention")) : t("statusChecking")}
                aria-label={health ? (overallOk ? t("systemHealthy") : t("systemAttention")) : t("statusChecking")}
                className="hidden h-8 cursor-pointer items-center gap-1.5 rounded-md border border-hairline bg-subtle px-2 text-[11px] font-medium text-secondary hover:text-primary xl:inline-flex"
              >
                <CheckCircle2
                  className={`size-3.5 ${
                    health ? (overallOk ? "text-emerald-500" : "text-amber-500") : "text-muted"
                  }`}
                />
                <span className="hidden 2xl:inline">
                  {health ? (overallOk ? "Healthy" : "Attention") : "..."}
                </span>
              </Link>

              <Button
                type="button"
                variant="outline"
                size="sm"
                className="hidden h-8 cursor-pointer gap-1 rounded-md px-2 text-xs sm:inline-flex"
                onClick={() => setAssistantOpen(true)}
                title="Command & Concierge (Ctrl+K)"
              >
                <Sparkles className="size-3.5 text-dutchOrange" />
                <kbd className="font-mono text-[10px] text-muted">⌘K</kbd>
              </Button>

              <Select value={locale} onValueChange={(v) => setLocale(v as SupportedLocale)}>
                <SelectTrigger
                  aria-label="Language"
                  className="hidden h-8 w-[66px] rounded-md text-xs md:flex"
                >
                  <Globe className="mr-1 size-3.5 text-muted" />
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
                className="size-8 cursor-pointer rounded-md p-0"
                onClick={toggleTheme}
                aria-label={theme === "dark" ? t("themeLight") : t("themeDark")}
                title={theme === "dark" ? t("themeLight") : t("themeDark")}
              >
                {theme === "dark" ? <Sun className="size-3.5" /> : <Moon className="size-3.5" />}
              </Button>

              <Link
                href="/account"
                className="hidden cursor-pointer items-center justify-center rounded-md border border-hairline p-1.5 text-muted hover:bg-subtle hover:text-primary sm:inline-flex lg:hidden"
                aria-label={t("tabAccount")}
              >
                <UserCog className="size-4" />
              </Link>
            </div>
          </div>
        </header>

        {/* Main Workspace Content */}
        <main className="relative mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-5 px-4 py-5 sm:px-6">
          <div className="al-ambient-vignette fixed inset-0 -z-10" aria-hidden="true" />
          {sectionTabs.length > 1 && (
            <SectionTabs tabs={sectionTabs} activeSection={activeSection} />
          )}
          {renderSectionContent()}
        </main>
      </div>

      {/* Persistent Modals & Interactive Demo Tour */}
      <GrantVendorAccessDrawer />
      <AddEquipmentDrawer />
      <GuidedDemoTour />

      <Dialog open={adminPromptOpen} onOpenChange={setAdminPromptOpen}>
        <DialogContent className="max-w-sm rounded-xl border border-hairline bg-surface p-6">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-semibold text-primary">
              <UserCog className="size-4 text-dutchOrange" />
              Switch to System Admin
            </DialogTitle>
            <DialogDescription className="text-xs text-secondary">
              A custom administrator password is configured on this instance. Enter it below to
              switch directly to the System Admin session.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleAdminPromptSubmit(e)} className="space-y-4">
            <Field>
              <FieldLabel>System Admin Password</FieldLabel>
              <Input
                type="password"
                autoFocus
                value={adminPassword}
                onChange={(e) => setAdminPassword(e.target.value)}
                placeholder="Enter admin password..."
                required
              />
            </Field>
            {adminPromptError && (
              <p className="text-xs font-medium text-danger">{adminPromptError}</p>
            )}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setAdminPromptOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={switchingRole || !adminPassword.trim()}>
                {switchingRole ? "Signing in..." : "Switch to Admin"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {conciergeEnabled ? (
        <Dialog open={assistantOpen} onOpenChange={setAssistantOpen}>
          <DialogContent className="max-h-[90vh] max-w-5xl overflow-y-auto rounded-xl border border-hairline bg-surface">
            <DialogHeader className="flex flex-row items-center justify-between gap-2">
              <DialogTitle className="flex items-center gap-2">
                <Sparkles className="size-4 text-dutchOrange" />
                Airlock Command Bar
              </DialogTitle>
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
