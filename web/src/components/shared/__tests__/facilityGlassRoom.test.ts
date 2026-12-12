import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  formatFacilityZoneLabel,
  summarizeFacilityZones,
} from "../FacilityGlassRoomCard";

describe("FacilityGlassRoomCard helpers", () => {
  it("formats known OT zone slugs into plain-English plant labels", () => {
    expect(formatFacilityZoneLabel("ot-water")).toBe("Water Treatment & Clearwell");
    expect(formatFacilityZoneLabel("ot-substation")).toBe("Substation & Protection");
    expect(formatFacilityZoneLabel("ot-turbine-hall")).toBe("Turbine Hall");
  });

  it("summarizes empty asset lists with quiet 0-standing-password copy", () => {
    const empty = summarizeFacilityZones([]);
    expect(empty.totalAssets).toBe(0);
    expect(empty.zoneCount).toBe(0);
    expect(empty.quietLabel).toContain("0 standing passwords");
    expect(empty.zones).toEqual([]);
  });

  it("groups assets by zone, tracks read-only count, and orders busiest zone first", () => {
    const summary = summarizeFacilityZones([
      { id: "1", name: "Clearwell Pump PLC", zone: "ot-water", read_only: true },
      { id: "2", name: "Chlorine Dosing HMI", zone: "ot-water", read_only: false },
      { id: "3", name: "Filter Backwash SCADA", zone: "ot-water", read_only: true },
      { id: "4", name: "SEL-451 Relay", zone: "ot-substation", read_only: true },
    ]);

    expect(summary.totalAssets).toBe(4);
    expect(summary.zoneCount).toBe(2);
    expect(summary.zones[0]).toEqual({
      id: "ot-water",
      label: "Water Treatment & Clearwell",
      count: 3,
      readOnlyCount: 2,
      sampleAssets: ["Clearwell Pump PLC", "Chlorine Dosing HMI"],
    });
    expect(summary.zones[1].id).toBe("ot-substation");
  });

  it("enforces zero italics inside FacilityGlassRoomCard source", () => {
    const src = fs.readFileSync(
      path.resolve(__dirname, "../FacilityGlassRoomCard.tsx"),
      "utf8"
    );
    expect(src).not.toMatch(/(?<!not-)\bitalic\b/);
    expect(src).not.toContain("<em");
  });
});
