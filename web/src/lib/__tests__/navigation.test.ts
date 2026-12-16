import { describe, expect, it } from "vitest";
import type { AuthPrincipal } from "../api";
import {
  ADMIN_NAV_ITEMS,
  DEMO_LAB_NAV_ITEMS,
  getSectionTabs,
  isPrimaryNavAllowed,
  isSectionAllowed,
  PRIMARY_NAV_GROUPS,
} from "../navigation";
import { translations } from "../../locales/translations";

function makePrincipal(role: string, permissions?: string[]): AuthPrincipal {
  return {
    authenticated: true,
    username: role.toLowerCase(),
    role,
    zones: ["ot-scada", "eu-prod"],
    permissions,
    mfa_verified: false,
  };
}

describe("Role-aware primary navigation and jargon guardrails", () => {
  it("shows Controls Engineers (Operator) only 4 clean workspace items", () => {
    const operator = makePrincipal("Operator");
    const visibleItems = PRIMARY_NAV_GROUPS.flatMap((group) =>
      group.items.filter((item) => isPrimaryNavAllowed(item, operator, true))
    );

    expect(visibleItems.map((i) => i.id)).toEqual([
      "overview",
      "workspace",
      "requests",
      "sessions",
    ]);
  });

  it("shows SystemAdmin all 5 consolidated rooms", () => {
    const admin = makePrincipal("SystemAdmin");
    const visibleItems = PRIMARY_NAV_GROUPS.flatMap((group) =>
      group.items.filter((item) => isPrimaryNavAllowed(item, admin, true))
    );

    expect(visibleItems).toHaveLength(5);
    expect(visibleItems.map((i) => i.id)).toEqual([
      "overview",
      "workspace",
      "requests",
      "workflows",
      "sessions",
    ]);
  });

  it("hides the sandbox tab in production mode while preserving it in demo/dev mode", () => {
    const admin = makePrincipal("SystemAdmin");

    expect(isSectionAllowed("sandbox", admin, true)).toBe(false);
    expect(isSectionAllowed("sandbox", admin, false)).toBe(true);

    const prodTabs = getSectionTabs("workflows", admin, true);
    const devTabs = getSectionTabs("workflows", admin, false);
    expect(prodTabs.some((tab) => tab.id === "sandbox")).toBe(false);
    expect(devTabs.some((tab) => tab.id === "sandbox")).toBe(true);
  });

  it("returns valid sub-tabs for every consolidated multi-view room", () => {
    const admin = makePrincipal("SystemAdmin");
    const sections = [
      "workspace",
      "requests",
      "workflows",
      "sessions",
    ] as const;

    for (const section of sections) {
      const tabs = getSectionTabs(section, admin, false);
      expect(tabs.length).toBeGreaterThanOrEqual(2);
      expect(tabs.some((tab) => tab.id === section)).toBe(true);
    }
  });

  it("keeps daily operator hubs free of admin/CRM bloat and consolidates flow designer & admin routes cleanly", () => {
    const admin = makePrincipal("SystemAdmin");
    const machineTabs = getSectionTabs("workspace", admin, false).map((t) => t.id);
    const flowTabs = getSectionTabs("workflows", admin, false).map((t) => t.id);
    const evidenceTabs = getSectionTabs("sessions", admin, false).map((t) => t.id);
    const adminTabs = getSectionTabs("admin-settings", admin, false).map((t) => t.id);

    expect(machineTabs).toEqual(["workspace", "gateways"]);
    expect(flowTabs).toEqual(["workflows", "graph", "onboarding", "policies", "sentinel", "sandbox"]);
    expect(evidenceTabs).toEqual(["sessions", "audits"]);
    expect(machineTabs).not.toContain("admin-labs");
    expect(evidenceTabs).not.toContain("admin-leads");
    expect(DEMO_LAB_NAV_ITEMS.map((i) => i.id)).toEqual(["admin-labs", "packs"]);
    expect(ADMIN_NAV_ITEMS.map((i) => i.id)).toContain("admin-vault");
    expect(adminTabs).toContain("admin-vault");
    expect(adminTabs).toContain("admin-leads");
  });

  it("keeps database and internal library jargon out of English user-facing nav/header copy", () => {
    const forbidden = ["Qwen3", "PG18", "PostgreSQL 18", "Valkey 8", "NetworkX", "guacd"];
    const inspectedKeys = [
      "pgLabel",
      "redisLabel",
      "graphTitle",
      "boardTitle",
      "boardSubtitle",
      "draftBadge",
      "searchTitle",
      "searchSubtitle",
      "reindexBtn",
      "tabOverview",
      "tabWorkspace",
      "tabSessions",
      "tabWorkflows",
      "tabPolicies",
      "policiesTitle",
      "rdpTitle",
      "authModalDesc",
      "singleTenantBadge",
    ];

    for (const key of inspectedKeys) {
      const value = translations.en[key] ?? "";
      for (const word of forbidden) {
        expect(value).not.toContain(word);
      }
    }
  });
});
