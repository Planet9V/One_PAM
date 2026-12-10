import { afterEach, describe, expect, it, vi } from "vitest";
import {
  extendSessionWindow,
  simulateLiveGlassSession,
  softFreezeSession,
} from "@/lib/api";
import {
  classifySpotlightIntent,
  formatCountdown,
  friendlySiteName,
} from "@/lib/workflowStudio";

describe("Airlock Live Glass & Spotlight helpers", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("formats ticking countdown timers cleanly", () => {
    expect(formatCountdown(1122)).toBe("18:42");
    expect(formatCountdown(65)).toBe("01:05");
    expect(formatCountdown(0)).toBe("00:00");
    expect(formatCountdown(-12)).toBe("00:00");
  });

  it("maps zone trees into human facility names", () => {
    expect(friendlySiteName("eigenia.ot_water")).toBe("Water Treatment Plant");
    expect(friendlySiteName("eigenia.ot_substation")).toBe("Substation North");
    expect(friendlySiteName("eigenia.ot_scada")).toBe("Plant & OT Operations");
    expect(friendlySiteName("eigenia.corp_it")).toBe("Enterprise Systems");
  });

  it("routes Spotlight prompts invisibly to the matching specialist", () => {
    expect(
      classifySpotlightIntent("Invite Siemens Controls (field@siemens.example) to Water HMI for 45 min")
    ).toBe("dispatch_coordinator");
    expect(
      classifySpotlightIntent("Save a 4-stage OT approval policy with dual sign-off")
    ).toBe("policy_architect");
    expect(
      classifySpotlightIntent("Summarize active sessions and audit chain health")
    ).toBe("audit_investigator");
    expect(
      classifySpotlightIntent("Create a work order for Substation North breaker check")
    ).toBe("field_concierge");
  });

  it("calls Live Glass simulate, soft-freeze, and extend API routes", async () => {
    const mockSession = {
      session_id: "sess-demo-water",
      principal: "field@siemens.example",
      zone: "eigenia.ot_water",
      state: "active",
      asset_name: "Water Plant Clearwell",
      protocol: "hmi",
      vendor_org: "Siemens Water Controls",
      remaining_seconds: 1122,
      activity_ticker: [],
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => mockSession,
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          transition: { phase: "STEP_UP_FREEZE" },
          session: { ...mockSession, state: "STEP_UP_FREEZE" },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          remaining_seconds: 2022,
          session: { ...mockSession, remaining_seconds: 2022, window_extensions: 1 },
        }),
      });

    vi.stubGlobal("fetch", fetchMock);

    const simulated = await simulateLiveGlassSession("water_clearwell");
    expect(simulated.asset_name).toBe("Water Plant Clearwell");

    const frozen = await softFreezeSession("sess-demo-water", "Operator check");
    expect(frozen.session.state).toBe("STEP_UP_FREEZE");

    const extended = await extendSessionWindow("sess-demo-water", 15);
    expect(extended.session.window_extensions).toBe(1);
    expect(extended.remaining_seconds).toBe(2022);

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/sessions/live-glass/simulate");
    expect(String(fetchMock.mock.calls[1][0])).toContain("/sessions/sess-demo-water/soft-freeze");
    expect(String(fetchMock.mock.calls[2][0])).toContain("/sessions/sess-demo-water/extend");
  });
});
