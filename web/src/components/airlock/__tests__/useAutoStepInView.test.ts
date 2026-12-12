import { describe, expect, it } from "vitest";
import {
  advanceAutoStepIndex,
  isAutoStepActive,
} from "@/components/airlock/useAutoStepInView";

describe("useAutoStepInView state helpers", () => {
  it("enables auto-step only when enabled, count > 1, and not reduced-motion or manually paused", () => {
    expect(isAutoStepActive(true, 4, null, false)).toBe(true);
    expect(isAutoStepActive(false, 4, null, false)).toBe(false);
    expect(isAutoStepActive(true, 1, null, false)).toBe(false);
    expect(isAutoStepActive(true, 4, "pause", false)).toBe(false);
    expect(isAutoStepActive(true, 4, null, true)).toBe(false);
    expect(isAutoStepActive(true, 4, "play", true)).toBe(true);
  });

  it("advances indices sequentially and handles loop vs non-loop completion", () => {
    expect(advanceAutoStepIndex(0, 3, true)).toEqual({ nextIndex: 1, finished: false });
    expect(advanceAutoStepIndex(2, 3, true)).toEqual({ nextIndex: 0, finished: false });
    expect(advanceAutoStepIndex(2, 3, false)).toEqual({ nextIndex: 2, finished: true });
    expect(advanceAutoStepIndex(0, 1, true)).toEqual({ nextIndex: 0, finished: false });
  });
});
