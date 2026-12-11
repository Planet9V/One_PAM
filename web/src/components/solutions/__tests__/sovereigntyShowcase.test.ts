import { describe, expect, it } from "vitest";
import {
  FOCUSED_INDUSTRY_PACKS,
  ONEWAY_ARCHITECTURE_IMAGE,
  ONEWAY_BUNDLE_HIGHLIGHTS,
  SECTOR_SIZING_BENCHMARKS,
  SOVEREIGN_DEPLOYMENT_OPTIONS,
  TRANSPARENCY_PILLARS,
} from "@/components/solutions/AirlockSovereigntyShowcase";

describe("AirlockSovereigntyShowcase commercial data integrity", () => {
  it("exposes all 5 sovereign deployment topologies", () => {
    expect(SOVEREIGN_DEPLOYMENT_OPTIONS).toHaveLength(5);
    const ids = SOVEREIGN_DEPLOYMENT_OPTIONS.map((o) => o.id);
    expect(ids).toEqual([
      "docker",
      "pi5_rack_ha",
      "redundant_server",
      "customer_cloud",
      "dedicated_cloud",
    ]);
    expect(SOVEREIGN_DEPLOYMENT_OPTIONS[1].costHint).toContain("$1,000");
    expect(SOVEREIGN_DEPLOYMENT_OPTIONS[2].costHint).toContain("$7,000+");
  });

  it("exposes all 4 focused industry packs including Transit", () => {
    expect(FOCUSED_INDUSTRY_PACKS).toHaveLength(4);
    expect(FOCUSED_INDUSTRY_PACKS.map((p) => p.id)).toEqual([
      "utilities",
      "manufacturing",
      "transit",
      "water",
    ]);
  });

  it("matches exact OT & operations sizing benchmarks per sector", () => {
    const bySlug = Object.fromEntries(SECTOR_SIZING_BENCHMARKS.map((b) => [b.slug, b]));
    expect(bySlug["water-utility"].installBenchmark).toBe("~$6,000");
    expect(bySlug["water-utility"].sizing).toContain("10 employees · 5 vendors");
    expect(bySlug["electric-coop"].installBenchmark).toBe("~$10,000");
    expect(bySlug["electric-coop"].sizing).toContain("20 employees · 10 vendors");
    expect(bySlug["critical-manufacturing"].installBenchmark).toBe("~$12,000");
    expect(bySlug["critical-manufacturing"].sizing).toContain("30 employees · 10 vendors");
    for (const bench of SECTOR_SIZING_BENCHMARKS) {
      expect(bench.supportBenchmark).toBe("From $800 / mo");
    }
  });

  it("includes Eigenia OneWay bundle asset path and MPL-2.0 zero-hidden-code transparency pillars", () => {
    expect(ONEWAY_ARCHITECTURE_IMAGE).toBe("/images/chart-airlock-oneway-bundle.png");
    expect(ONEWAY_BUNDLE_HIGHLIGHTS.some((h) => h.detail.includes("Eigenia OneWay"))).toBe(true);
    expect(TRANSPARENCY_PILLARS.map((p) => p.id)).toEqual([
      "zero_hidden_code",
      "sbom",
      "ai_updates",
    ]);
    expect(TRANSPARENCY_PILLARS[0].title).toContain("MPL-2.0");
  });
});
