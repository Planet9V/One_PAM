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

export const ADMIN_HUB_SECTIONS: AirlockSection[] = [
  "admin-settings",
  "admin-assets",
  "admin-vault",
  "admin-users",
  "admin-identity",
  "identity",
  "admin-labs",
  "fleet",
  "packs",
  "onboarding",
  "admin-leads",
];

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
        requiredPermissions: [
          "sessions:connect",
          "assets:read",
          "assets:write",
          "vault:read",
          "graph:onboard",
        ],
      },
      {
        id: "requests",
        href: "/requests",
        labelKey: "tabRequests",
        iconName: "requests",
        matches: ["approvals", "requests", "tickets"],
        requiredPermissions: ["jit:request", "jit:decide", "tickets:read"],
      },
    ],
  },
  {
    groupKey: "navGroupGovern",
    items: [
      {
        id: "workflows",
        href: "/workflows",
        labelKey: "tabWorkflows",
        iconName: "workflows",
        matches: ["workflows", "graph", "onboarding", "policies", "sentinel", "sandbox"],
        requiredPermissions: ["workflows:write", "assets:write", "jit:decide", "auth:manage"],
      },
      {
        id: "sessions",
        href: "/sessions",
        labelKey: "tabSessions",
        iconName: "activity",
        matches: ["sessions", "audits"],
        requiredPermissions: ["sessions:read", "audits:read", "auth:manage"],
      },
    ],
  },
];

export interface SidebarNavLink {
  id: AirlockSection;
  href: string;
  label: string;
  requiredPermissions?: string[];
}

export const DEMO_LAB_NAV_ITEMS: SidebarNavLink[] = [
  {
    id: "admin-labs",
    href: "/admin/labs",
    label: "Client Labs & Profiles",
    requiredPermissions: ["assets:read"],
  },
  {
    id: "packs",
    href: "/packs",
    label: "Sector Packs",
    requiredPermissions: ["assets:read"],
  },
];

export const ADMIN_NAV_ITEMS: SidebarNavLink[] = [
  { id: "admin-assets", href: "/admin/assets", label: "Equipment Inventory", requiredPermissions: ["assets:write"] },
  { id: "admin-vault", href: "/admin/vault", label: "Credentials Vault", requiredPermissions: ["vault:read", "vault:write"] },
  { id: "admin-users", href: "/admin/users", label: "Users & Roles", requiredPermissions: ["auth:manage"] },
  { id: "admin-identity", href: "/admin/identity", label: "SSO & Directories", requiredPermissions: ["auth:manage"] },
  { id: "fleet", href: "/fleet", label: "Multi-Site Fleet", requiredPermissions: ["assets:read"] },
  { id: "admin-settings", href: "/admin/settings", label: "Settings & Health", requiredPermissions: ["auth:manage"] },
  { id: "admin-leads", href: "/admin/leads", label: "Pilot Leads", requiredPermissions: ["assets:read"] },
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
      { id: "workspace", href: "/workspace", label: "OT Equipment & Consoles" },
      { id: "gateways", href: "/gateways", label: "Protocol Gateways" },
    ],
  },
  {
    matches: ["approvals", "requests", "tickets"],
    tabs: [
      { id: "approvals", href: "/approvals", label: "4-Eyes Approvals & Live" },
      { id: "tickets", href: "/tickets", label: "Work Tickets" },
      { id: "requests", href: "/requests", label: "Requests & Vendor Passes" },
    ],
  },
  {
    matches: ["workflows", "graph", "onboarding", "policies", "sentinel", "sandbox"],
    tabs: [
      { id: "workflows", href: "/workflows", label: "Visual Flow Designer" },
      { id: "graph", href: "/graph", label: "Live Access Map" },
      { id: "onboarding", href: "/onboarding", label: "Equipment Board" },
      { id: "policies", href: "/policies", label: "Access Rules" },
      { id: "sentinel", href: "/sentinel", label: "AI Sentinel" },
      { id: "sandbox", href: "/sandbox", label: "Safety Test Sandbox" },
    ],
  },
  {
    matches: ["sessions", "audits"],
    tabs: [
      { id: "sessions", href: "/sessions", label: "Live & Recorded Sessions" },
      { id: "audits", href: "/audits", label: "Audit Trail & Exports" },
    ],
  },
  {
    matches: ADMIN_HUB_SECTIONS,
    tabs: [
      { id: "admin-settings", href: "/admin/settings", label: "Settings & Health" },
      { id: "admin-assets", href: "/admin/assets", label: "Equipment Inventory" },
      { id: "admin-vault", href: "/admin/vault", label: "Credentials Vault" },
      { id: "admin-users", href: "/admin/users", label: "Users & Roles" },
      { id: "admin-identity", href: "/admin/identity", label: "SSO & Directories" },
      { id: "identity", href: "/identity", label: "Sign-In & MFA" },
      { id: "admin-labs", href: "/admin/labs", label: "Client Labs" },
      { id: "fleet", href: "/fleet", label: "Multi-Site Fleet" },
      { id: "packs", href: "/packs", label: "Sector Packs" },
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
        title: "Operations Monitor",
        description: "Live open access windows, vendor activity, work ticket approvals, and lab connection readiness.",
      };
    case "workspace":
    case "gateways":
      return {
        title: "OT Equipment & Consoles",
        description: "Connect to supervised HMIs, PLCs, relays, historians, and engineering workstations without shared passwords.",
      };
    case "requests":
    case "tickets":
    case "approvals":
      return {
        title: "Vendor Access & Work Tickets",
        description: "Match vendor passes to authorization work tickets, review 4-eyes sign-offs, and control live windows.",
      };
    case "audits":
      return {
        title: "Audit Trail & Compliance Proof",
        description: "Tamper-evident hash chain linking work tickets, approvers, vendor commands, and regulatory evidence exports.",
      };
    case "sessions":
      return {
        title: "Live & Recorded Sessions",
        description: "Inspect active and completed operator/vendor sessions with searchable command transcripts.",
      };
    case "sentinel":
    case "sandbox":
      return {
        title: "Access Flow & Guardrails",
        description: "Test command guardrails and AI Sentinel safety oversight before enabling live access.",
      };
    case "workflows":
    case "policies":
    case "graph":
    case "onboarding":
      return {
        title: "Access Flow Designer",
        description: "Drag-and-drop visual access flows, inline equipment onboarding, and live open-access topology.",
      };
    case "admin-assets":
    case "admin-vault":
    case "packs":
    case "fleet":
      return {
        title: "Machines & Vault",
        description: "Register protected systems, manage rotated vault credentials, and inspect regional sites.",
      };
    case "admin-labs":
      return {
        title: "Virtual OT Labs & Demo Control",
        description: "Activate, deactivate, tune live process parameters, and load scenario presets across Energy, Water, Transit, and Chemical labs.",
      };
    case "admin-users":
    case "admin-identity":
    case "identity":
    case "admin-leads":
      return {
        title: "Evidence & People",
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
