import { describe, expect, it } from "vitest";
import type { AuthPrincipal } from "../api";
import {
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

  it("shows SystemAdmin all 7 consolidated hubs", () => {
    const admin = makePrincipal("SystemAdmin");
    const visibleItems = PRIMARY_NAV_GROUPS.flatMap((group) =>
      group.items.filter((item) => isPrimaryNavAllowed(item, admin, true))
    );

    expect(visibleItems).toHaveLength(7);
    expect(visibleItems.map((i) => i.id)).toEqual([
      "overview",
      "workspace",
      "requests",
      "sessions",
      "workflows",
      "admin-assets",
      "admin-users",
    ]);
  });

  it("hides the sandbox tab in production mode while preserving it in demo/dev mode", () => {
    const admin = makePrincipal("SystemAdmin");

    expect(isSectionAllowed("sandbox", admin, true)).toBe(false);
    expect(isSectionAllowed("sandbox", admin, false)).toBe(true);

    const prodTabs = getSectionTabs("sessions", admin, true);
    const devTabs = getSectionTabs("sessions", admin, false);
    expect(prodTabs.some((tab) => tab.id === "sandbox")).toBe(false);
    expect(devTabs.some((tab) => tab.id === "sandbox")).toBe(true);
  });

  it("returns valid sub-tabs for every consolidated multi-view hub", () => {
    const admin = makePrincipal("SystemAdmin");
    const sections = [
      "workspace",
      "requests",
      "sessions",
      "workflows",
      "admin-assets",
      "admin-users",
    ] as const;

    for (const section of sections) {
      const tabs = getSectionTabs(section, admin, false);
      expect(tabs.length).toBeGreaterThanOrEqual(2);
      expect(tabs.some((tab) => tab.id === section)).toBe(true);
    }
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
