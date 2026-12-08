import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchKMSStatus,
  fetchSolutionLeads,
  inspectOTL7Frame,
  runKMSRoundtripTest,
  updateSolutionLeadStatus,
} from "@/lib/api";

describe("Eigenia Airlock v2.5.0 Wave 4 & Launch Polish API", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("calls OT L7 inspector, KMS auto-unseal, and admin lead inbox endpoints", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
    });
    vi.stubGlobal("fetch", mockFetch);

    await inspectOTL7Frame({ protocol: "modbus_tcp", preset: "modbus_write_coil" });
    await fetchKMSStatus();
    await runKMSRoundtripTest();
    await fetchSolutionLeads();
    await updateSolutionLeadStatus("lead-123", "pilot_scheduled");

    const calledUrls = mockFetch.mock.calls.map((c) => c[0]);
    expect(calledUrls).toEqual([
      "/api/backend/api/v1/gateways/ot-l7/inspect",
      "/api/backend/api/v1/admin/kms/status",
      "/api/backend/api/v1/admin/kms/test-roundtrip",
      "/api/backend/api/v1/solutions/leads",
      "/api/backend/api/v1/solutions/leads/lead-123",
    ]);
  });
});
