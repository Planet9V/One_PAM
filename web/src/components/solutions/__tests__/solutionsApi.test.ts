import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchSolutionDetail,
  fetchSolutions,
  solutionArtifactUrl,
  submitSolutionLead,
} from "@/lib/api";

describe("Eigenia Airlock v2.4 vertical business sites API", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("constructs artifact URLs and calls solutions catalog and lead endpoints", async () => {
    expect(solutionArtifactUrl("electric-coop", "pitch-deck.pptx")).toBe(
      "/api/backend/api/v1/solutions/electric-coop/artifacts/pitch-deck.pptx"
    );

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
    });
    vi.stubGlobal("fetch", mockFetch);

    await fetchSolutions();
    await fetchSolutionDetail("water-utility");
    await submitSolutionLead("critical-manufacturing", {
      organization: "Precision Robotics GmbH",
      contact_name: "M. Weber",
      email: "m.weber@robotics.example",
      site_count: 3,
    });

    const calledUrls = mockFetch.mock.calls.map((c) => c[0]);
    expect(calledUrls).toEqual([
      "/api/backend/api/v1/solutions",
      "/api/backend/api/v1/solutions/water-utility",
      "/api/backend/api/v1/solutions/critical-manufacturing/leads",
    ]);
  });
});
