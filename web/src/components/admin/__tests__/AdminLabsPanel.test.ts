import { afterEach, describe, expect, it, vi } from "vitest";
import {
  activateAdminLab,
  applyAdminLabPreset,
  deactivateAdminLab,
  deleteAdminLabProfile,
  fetchAdminLabs,
  loadAdminLabProfile,
  probeAdminLabStatus,
  removeOnboardingSeedPack,
  saveAdminLabProfile,
  updateAdminLabConfig,
} from "@/lib/api";
import { getSectionHeading, getSectionTabs, isSectionAllowed } from "@/lib/navigation";
import { sectorBadgeLabel, severityVariant } from "@/components/admin/AdminLabsPanel";

describe("Eigenia Airlock Virtual OT Labs Control Center & API", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("calls all /api/v1/admin/labs lifecycle, config, preset, and profile endpoints", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
    });
    vi.stubGlobal("fetch", mockFetch);

    await fetchAdminLabs();
    await probeAdminLabStatus("energy_substation_ems");
    await activateAdminLab("energy_substation_ems", "peak_summer_load");
    await updateAdminLabConfig("water_treatment_wtp", {
      parameters: { intake_valve_pct: 75 },
      pam_overrides: { read_only_sis: true },
    });
    await applyAdminLabPreset("transit_rail_depot", "switch_hijack_attempt");
    await deactivateAdminLab("grfics_chemical_plant");
    await saveAdminLabProfile({ name: "Exec 3-Sector" });
    await loadAdminLabProfile("golden_3_sector");
    await deleteAdminLabProfile("custom-123");
    await removeOnboardingSeedPack("water_treatment_wtp");

    const called = mockFetch.mock.calls.map((c) => `${c[1]?.method ?? "GET"} ${c[0]}`);
    expect(called).toEqual([
      "GET /api/backend/api/v1/admin/labs",
      "GET /api/backend/api/v1/admin/labs/energy_substation_ems/status",
      "POST /api/backend/api/v1/admin/labs/energy_substation_ems/activate",
      "PATCH /api/backend/api/v1/admin/labs/water_treatment_wtp/config",
      "POST /api/backend/api/v1/admin/labs/transit_rail_depot/preset/switch_hijack_attempt",
      "POST /api/backend/api/v1/admin/labs/grfics_chemical_plant/deactivate",
      "POST /api/backend/api/v1/admin/labs/profiles",
      "POST /api/backend/api/v1/admin/labs/profiles/golden_3_sector/load",
      "DELETE /api/backend/api/v1/admin/labs/profiles/custom-123",
      "DELETE /api/backend/api/v1/graph/onboarding/seed-packs/water_treatment_wtp",
    ]);
  });

  it("exposes Virtual Labs under Systems & Vault hub and formats sector badges cleanly", () => {
    const tabs = getSectionTabs(
      "admin-labs",
      {
        authenticated: true,
        username: "admin",
        role: "SystemAdmin",
        zones: ["*"],
        mfa_verified: true,
      },
      true
    );
    expect(tabs.some((t) => t.id === "admin-labs" && t.href === "/admin/labs")).toBe(true);
    expect(
      isSectionAllowed(
        "admin-labs",
        {
          authenticated: true,
          username: "elena",
          role: "Approver",
          zones: ["ot-scada"],
          mfa_verified: true,
        },
        true
      )
    ).toBe(true);
    expect(getSectionHeading("admin-labs").title).toContain("Virtual OT Labs");
    expect(sectorBadgeLabel("transportation")).toBe("Transportation");
    expect(severityVariant("attack")).toBe("danger");
  });
});
