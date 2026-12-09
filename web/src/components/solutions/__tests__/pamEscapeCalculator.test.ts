import { describe, expect, it } from "vitest";
import {
  calculatePamEscape,
  INCUMBENT_PROFILES,
} from "@/components/solutions/pamEscapeModel";

describe("PamEscapeCalculator model", () => {
  it("computes the verified 50-operator / 250-asset benchmark against CyberArk PANW", () => {
    const res = calculatePamEscape("cyberark_panw", 50, 250);
    expect(res.incumbentFiveYearUsd).toBe(1_460_000);
    expect(res.airlockFiveYearUsd).toBe(214_000);
    expect(res.commodityFloorUsd).toBe(81_000);
    expect(res.fiveYearSavingsUsd).toBe(1_246_000);
    expect(res.savingsPct).toBe(85);
    expect(res.incumbentIdiotIndex).toBe(18);
    expect(res.airlockIdiotIndex).toBe(2.6);
  });

  it("produces positive savings and lower Idiot Index for every legacy incumbent", () => {
    for (const id of Object.keys(INCUMBENT_PROFILES) as Array<keyof typeof INCUMBENT_PROFILES>) {
      const res = calculatePamEscape(id, 50, 250);
      expect(res.fiveYearSavingsUsd).toBeGreaterThan(390_000);
      expect(res.airlockIdiotIndex).toBeLessThan(res.incumbentIdiotIndex);
    }
  });
});
