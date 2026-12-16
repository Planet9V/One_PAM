import { describe, expect, it } from "vitest";
import type { LabEnvironment } from "../api";
import {
  CLIENT_SECTOR_DEMOS,
  detectActiveClientSector,
  evaluateTourStepCompletion,
  getSectorDemoByKey,
  type TourLiveState,
} from "../sectorDemos";

function makeLab(id: string, active: boolean): Pick<LabEnvironment, "id" | "active"> {
  return { id, active };
}

describe("Client sector demo catalog and guided tour engine", () => {
  it("defines all 5 client sector demo profiles with 6-step guided tours", () => {
    expect(CLIENT_SECTOR_DEMOS.map((d) => d.key)).toEqual([
      "energy",
      "water",
      "manufacturing",
      "transit",
      "multi_sector",
    ]);

    expect(getSectorDemoByKey("energy").profileId).toBe("energy_utility_briefing");
    expect(getSectorDemoByKey("water").profileId).toBe("water_utility_briefing");
    expect(getSectorDemoByKey("manufacturing").profileId).toBe("manufacturing_chemical_briefing");
    expect(getSectorDemoByKey("transit").profileId).toBe("transit_fleet_briefing");
    expect(getSectorDemoByKey("multi_sector").profileId).toBe("full_5_lab_cyber_range");

    for (const demo of CLIENT_SECTOR_DEMOS) {
      expect(demo.steps).toHaveLength(6);
      expect(demo.steps.map((s) => s.actionKind)).toEqual([
        "verify_labs",
        "open_flow_designer",
        "grant_vendor_pass",
        "open_approvals",
        "open_live_monitor",
        "open_audit_export",
      ]);
    }
  });

  it("detects the active client sector from active virtual lab environments", () => {
    expect(
      detectActiveClientSector([
        makeLab("water_treatment_wtp", true),
        makeLab("energy_substation_ems", false),
      ]).key
    ).toBe("water");

    expect(
      detectActiveClientSector([
        makeLab("grfics_chemical_plant", true),
        makeLab("water_treatment_wtp", false),
      ]).key
    ).toBe("manufacturing");

    expect(
      detectActiveClientSector([
        makeLab("energy_substation_ems", true),
        makeLab("electric_coop_scada", true),
      ]).key
    ).toBe("energy");

    expect(
      detectActiveClientSector([makeLab("transit_rail_depot", true)]).key
    ).toBe("transit");

    expect(
      detectActiveClientSector([
        makeLab("energy_substation_ems", true),
        makeLab("water_treatment_wtp", true),
        makeLab("transit_rail_depot", true),
      ]).key
    ).toBe("multi_sector");
  });

  it("evaluates tour step completion honestly from live backend state", () => {
    const emptyState: TourLiveState = {
      activeLabsCount: 0,
      reachableAssetsCount: 0,
      workflowsCount: 0,
      activeSharesCount: 0,
      openTicketsCount: 0,
      activeSessionsCount: 0,
      hasPausedOrExtendedSession: false,
      auditChainVerified: false,
      auditEventsCount: 0,
      visitedRoutes: new Set(),
    };

    expect(evaluateTourStepCompletion("verify_labs", emptyState)).toBe(false);
    expect(evaluateTourStepCompletion("grant_vendor_pass", emptyState)).toBe(false);
    expect(evaluateTourStepCompletion("open_live_monitor", emptyState)).toBe(false);
    expect(evaluateTourStepCompletion("open_audit_export", emptyState)).toBe(false);

    const liveState: TourLiveState = {
      activeLabsCount: 2,
      reachableAssetsCount: 5,
      workflowsCount: 2,
      activeSharesCount: 1,
      openTicketsCount: 2,
      activeSessionsCount: 1,
      hasPausedOrExtendedSession: true,
      auditChainVerified: true,
      auditEventsCount: 14,
      visitedRoutes: new Set(["/workflows", "/audits"]),
    };

    expect(evaluateTourStepCompletion("verify_labs", liveState)).toBe(true);
    expect(evaluateTourStepCompletion("open_flow_designer", liveState)).toBe(true);
    expect(evaluateTourStepCompletion("grant_vendor_pass", liveState)).toBe(true);
    expect(evaluateTourStepCompletion("open_live_monitor", liveState)).toBe(true);
    expect(evaluateTourStepCompletion("open_audit_export", liveState)).toBe(true);
  });
});
