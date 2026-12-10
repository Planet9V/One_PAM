import type { AuthPrincipal } from "@/lib/api";

export type AirlockSection =
  | "overview"
  | "graph"
  | "onboarding"
  | "packs"
  | "workspace"
  | "gateways"
  | "fleet"
  | "identity"
  | "workflows"
  | "policies"
  | "sessions"
  | "sentinel"
  | "requests"
  | "tickets"
  | "approvals"
  | "audits"
  | "admin-assets"
  | "admin-vault"
  | "admin-labs"
  | "admin-users"
  | "admin-identity"
  | "admin-settings"
  | "admin-leads"
  | "concierge"
  | "account"
  | "sandbox";

export const ROLE_PERMISSIONS_FALLBACK: Record<string, string[]> = {
  SystemAdmin: ["*"],
  SecurityAuditor: [
    "sessions:read",
    "search:query",
    "audits:read",
    "audits:export",
    "graph:read",
    "sentinel:read",
    "board:read",
    "assets:read",
    "vault:read",
    "workflows:read",
    "tickets:read",
    "blueprint:export",
    "copilot:ask",
    "concierge:use",
  ],
  Approver: [
    "sessions:read",
    "search:query",
    "workflows:read",
    "jit:decide",
    "tickets:read",
    "tickets:write",
    "tickets:manage",
    "graph:read",
    "graph:onboard",
    "board:read",
    "assets:read",
    "copilot:ask",
    "concierge:use",
  ],
  Operator: [
    "sessions:read",
    "sessions:connect",
    "search:query",
    "jit:request",
    "tickets:read",
    "tickets:write",
    "sentinel:evaluate",
    "sentinel:read",
    "graph:read",
    "board:read",
    "assets:read",
    "workflows:read",
    "single_use:issue",
    "single_use:consume",
    "copilot:ask",
    "concierge:use",
  ],
  Dispatcher: [
    "sessions:read",
    "search:query",
    "workflows:read",
    "jit:request",
    "tickets:read",
    "tickets:write",
    "tickets:manage",
    "single_use:issue",
    "assets:read",
    "graph:read",
    "board:read",
    "copilot:ask",
    "concierge:use",
  ],
  TechSupport: [
    "sessions:read",
    "search:query",
    "workflows:read",
    "tickets:read",
    "tickets:write",
    "assets:read",
    "single_use:issue",
    "copilot:ask",
    "concierge:use",
  ],
  Executive: [
    "sessions:read",
    "audits:read",
    "assets:read",
    "workflows:read",
    "tickets:read",
    "graph:read",
    "board:read",
    "sentinel:read",
    "copilot:ask",
    "concierge:use",
  ],
  VendorGuest: ["sessions:connect", "sessions:read"],
  ReadOnly: [
    "sessions:read",
    "graph:read",
    "board:read",
    "assets:read",
    "workflows:read",
    "tickets:read",
    "copilot:ask",
  ],
};

export interface PrimaryNavItem {
  id: AirlockSection;
  href: string;
  labelKey: string;
  iconName:
    | "home"
    | "connect"
    | "requests"
    | "activity"
    | "workflows"
    | "systems"
    | "people";
  matches: AirlockSection[];
  requiredPermissions?: string[];
}

export interface PrimaryNavGroup {
  groupKey: string;
  items: PrimaryNavItem[];
}

export interface SectionTabItem {
  id: AirlockSection;
  href: string;
  label: string;
}

export const PRIMARY_NAV_GROUPS: PrimaryNavGroup[] = [
  {
    groupKey: "navGroupWorkspace",
    items: [
      {
        id: "overview",
        href: "/",
        labelKey: "tabOverview",
        iconName: "home",
        matches: ["overview", "concierge"],
      },
      {
        id: "workspace",
        href: "/workspace",
        labelKey: "tabWorkspace",
        iconName: "connect",
        matches: ["workspace", "gateways"],
        requiredPermissions: ["sessions:connect", "assets:read"],
      },
      {
        id: "requests",
        href: "/requests",
        labelKey: "tabRequests",
        iconName: "requests",
        matches: ["requests", "tickets", "approvals"],
        requiredPermissions: ["jit:request", "jit:decide", "tickets:read"],
      },
      {
        id: "sessions",
        href: "/sessions",
        labelKey: "tabSessions",
        iconName: "activity",
        matches: ["sessions", "audits", "sentinel", "sandbox"],
        requiredPermissions: ["sessions:read", "audits:read", "sentinel:read"],
      },
    ],
  },
  {
    groupKey: "navGroupAdmin",
    items: [
      {
        id: "workflows",
        href: "/workflows",
        labelKey: "tabWorkflows",
        iconName: "workflows",
        matches: ["workflows", "policies", "graph", "onboarding"],
        requiredPermissions: ["workflows:write", "assets:write", "jit:decide", "auth:manage"],
      },
      {
        id: "admin-assets",
        href: "/admin/assets",
        labelKey: "tabAdminAssets",
        iconName: "systems",
        matches: ["admin-assets", "admin-vault", "admin-labs", "packs", "fleet"],
        requiredPermissions: ["assets:write", "vault:read", "vault:write", "graph:onboard"],
      },
      {
        id: "admin-users",
        href: "/admin/users",
        labelKey: "tabAdminUsers",
        iconName: "people",
        matches: ["admin-users", "admin-identity", "identity", "admin-leads"],
        requiredPermissions: ["auth:manage"],
      },
    ],
  },
];

const SECTION_PERMISSIONS: Record<AirlockSection, string[]> = {
  overview: [],
  workspace: ["sessions:connect", "assets:read"],
  gateways: ["sessions:connect", "assets:read"],
  requests: ["jit:request"],
  tickets: ["tickets:read", "workflows:read"],
  approvals: ["jit:decide", "sessions:read"],
  sessions: ["sessions:read"],
  audits: ["audits:read"],
  sentinel: ["sentinel:read"],
  sandbox: ["sentinel:evaluate", "sentinel:read"],
  workflows: ["workflows:read"],
  policies: ["assets:read"],
  graph: ["graph:read"],
  onboarding: ["board:read"],
  "admin-assets": ["assets:write"],
  "admin-vault": ["vault:read", "vault:write"],
  "admin-labs": ["assets:read"],
  packs: ["assets:read"],
  fleet: ["assets:read"],
  "admin-users": ["auth:manage"],
  "admin-identity": ["auth:manage"],
  identity: ["auth:manage"],
  "admin-leads": ["assets:read"],
  "admin-settings": ["auth:manage"],
  concierge: ["concierge:use"],
  account: [],
};

export function resolvePrincipalPermissions(principal: AuthPrincipal | null): Set<string> {
  if (!principal?.authenticated || principal.role === "SystemAdmin") {
    return new Set(["*"]);
  }
  return new Set(
    principal.permissions ?? ROLE_PERMISSIONS_FALLBACK[principal.role] ?? []
  );
}

export function hasAnyPermission(
  requiredPermissions: string[] | undefined,
  principal: AuthPrincipal | null
): boolean {
  if (!principal?.authenticated || principal.role === "SystemAdmin") {
    return true;
  }
  const perms = resolvePrincipalPermissions(principal);
  if (perms.has("*")) {
    return true;
  }
  if (!requiredPermissions || requiredPermissions.length === 0) {
    return true;
  }
  return requiredPermissions.some((p) => perms.has(p));
}

export function isAdminPrincipal(principal: AuthPrincipal | null): boolean {
  if (!principal?.authenticated) return true;
  if (principal.role === "SystemAdmin") return true;
  const perms = resolvePrincipalPermissions(principal);
  return perms.has("*") || perms.has("auth:manage");
}

export function isApproverOrAdmin(principal: AuthPrincipal | null): boolean {
  if (!principal?.authenticated) return true;
  if (principal.role === "SystemAdmin" || principal.role === "Approver") return true;
  const perms = resolvePrincipalPermissions(principal);
  return perms.has("*") || perms.has("auth:manage") || perms.has("jit:decide");
}

export function isPrimaryNavAllowed(
  item: PrimaryNavItem,
  principal: AuthPrincipal | null,
  _productionMode: boolean
): boolean {
  return hasAnyPermission(item.requiredPermissions, principal);
}

export function isSectionAllowed(
  section: AirlockSection,
  principal: AuthPrincipal | null,
  productionMode: boolean
): boolean {
  if (section === "sandbox" && productionMode) {
    return false;
  }
  return hasAnyPermission(SECTION_PERMISSIONS[section], principal);
}

interface HubTabDefinition {
  id: AirlockSection;
  href: string;
  label: string;
}

const HUB_DEFINITIONS: Array<{
  matches: AirlockSection[];
  tabs: HubTabDefinition[];
}> = [
  {
    matches: ["workspace", "gateways"],
    tabs: [
      { id: "workspace", href: "/workspace", label: "My Systems & Terminal" },
      { id: "gateways", href: "/gateways", label: "OT Consoles & Virtual Lab" },
    ],
  },
  {
    matches: ["requests", "tickets", "approvals"],
    tabs: [
      { id: "requests", href: "/requests", label: "Request Access & Passes" },
      { id: "tickets", href: "/tickets", label: "Work Orders" },
      { id: "approvals", href: "/approvals", label: "Approvals & Live Sessions" },
    ],
  },
  {
    matches: ["sessions", "audits", "sentinel", "sandbox"],
    tabs: [
      { id: "sessions", href: "/sessions", label: "Session History" },
      { id: "audits", href: "/audits", label: "Audit Trail" },
      { id: "sentinel", href: "/sentinel", label: "Security & Reports" },
      { id: "sandbox", href: "/sandbox", label: "Safety Test Sandbox" },
    ],
  },
  {
    matches: ["workflows", "policies", "graph", "onboarding"],
    tabs: [
      { id: "workflows", href: "/workflows", label: "Approval Workflows" },
      { id: "policies", href: "/policies", label: "Access Rules" },
      { id: "graph", href: "/graph", label: "Access Map" },
      { id: "onboarding", href: "/onboarding", label: "Rollout Checklist" },
    ],
  },
  {
    matches: ["admin-assets", "admin-vault", "admin-labs", "packs", "fleet"],
    tabs: [
      { id: "admin-assets", href: "/admin/assets", label: "Protected Systems" },
      { id: "admin-vault", href: "/admin/vault", label: "Credentials Vault" },
      { id: "admin-labs", href: "/admin/labs", label: "Virtual Labs" },
      { id: "packs", href: "/packs", label: "Industry Templates" },
      { id: "fleet", href: "/fleet", label: "Multi-Site Fleet" },
    ],
  },
  {
    matches: ["admin-users", "admin-identity", "identity", "admin-leads"],
    tabs: [
      { id: "admin-users", href: "/admin/users", label: "Users & Roles" },
      { id: "admin-identity", href: "/admin/identity", label: "SSO & Directories" },
      { id: "identity", href: "/identity", label: "Sign-In & MFA Policies" },
      { id: "admin-leads", href: "/admin/leads", label: "Pilot Leads" },
    ],
  },
];

export function getSectionTabs(
  activeSection: AirlockSection,
  principal: AuthPrincipal | null,
  productionMode: boolean
): SectionTabItem[] {
  const hub = HUB_DEFINITIONS.find((h) => h.matches.includes(activeSection));
  if (!hub) return [];
  return hub.tabs.filter((tab) => isSectionAllowed(tab.id, principal, productionMode));
}

export function getSectionHeading(activeSection: AirlockSection): {
  title: string;
  description: string;
} {
  switch (activeSection) {
    case "overview":
      return {
        title: "Home",
        description: "Quick access to your systems, open tickets, and active security status.",
      };
    case "workspace":
    case "gateways":
      return {
        title: "Connect",
        description: "Open recorded terminals, substation HMIs, and OT device consoles without handling raw passwords.",
      };
    case "requests":
    case "tickets":
    case "approvals":
      return {
        title: "Work Orders & Access Requests",
        description: "Open or track work orders, request time-bound access, issue vendor passes, and review approvals.",
      };
    case "sessions":
    case "audits":
    case "sentinel":
    case "sandbox":
      return {
        title: "Activity & Audits",
        description: "Search recorded sessions, verify immutable logs, and export compliance reports.",
      };
    case "workflows":
    case "policies":
    case "graph":
    case "onboarding":
      return {
        title: "Workflows & Tickets",
        description: "Configure 4-eyes approval workflows, work-order ticketing rules, and system access paths.",
      };
    case "admin-assets":
    case "admin-vault":
    case "packs":
    case "fleet":
      return {
        title: "Systems & Vault",
        description: "Manage protected servers, substation devices, rotated credentials, and site templates.",
      };
    case "admin-labs":
      return {
        title: "Virtual OT Labs & Demo Control",
        description: "Activate, deactivate, tune live process parameters, load scenario presets, and manage PAM guardrails across Energy, Water, Transportation, and Chemical labs.",
      };
    case "admin-users":
    case "admin-identity":
    case "identity":
    case "admin-leads":
      return {
        title: "People & Access",
        description: "Manage operators, roles, enterprise SSO connections, MFA rules, and incoming pilot requests.",
      };
    case "admin-settings":
      return {
        title: "Settings & System Health",
        description: "Configure AI providers, trusted certificates, encryption keys, and platform diagnostics.",
      };
    case "concierge":
      return {
        title: "Airlock Concierge Crew",
        description: "Multi-session operational assistants that prepare work orders, access requests, vendor passes, and guardrails for your confirmation.",
      };
    case "account":
      return {
        title: "My Account & MFA",
        description: "Update your password, phone authenticator, and hardware passkeys.",
      };
    default:
      return {
        title: "Eigenia Airlock",
        description: "Privileged access control for critical infrastructure.",
      };
  }
}
