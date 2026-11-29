import { describe, expect, it } from "vitest";
import {
  getCardStatusVariant,
  getPolicyVariant,
  getRiskVariant,
} from "../StatusBadges";

describe("StatusBadges variant helpers", () => {
  it("maps Sentinel risk thresholds consistently", () => {
    expect(getRiskVariant(95)).toBe("danger");
    expect(getRiskVariant(75)).toBe("accent");
    expect(getRiskVariant(50)).toBe("warning");
    expect(getRiskVariant(10)).toBe("success");
  });

  it("maps Sentinel policies to semantic Badge variants", () => {
    expect(getPolicyVariant("AUTO_KILL")).toBe("danger");
    expect(getPolicyVariant("STEP_UP")).toBe("accent");
    expect(getPolicyVariant("WARN")).toBe("warning");
    expect(getPolicyVariant("OBSERVE")).toBe("success");
  });

  it("maps Onboarding card statuses to semantic Badge variants", () => {
    expect(getCardStatusVariant("active")).toBe("success");
    expect(getCardStatusVariant("configured")).toBe("info");
    expect(getCardStatusVariant("onboarding")).toBe("warning");
    expect(getCardStatusVariant("planned")).toBe("default");
  });
});
