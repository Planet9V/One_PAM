import { describe, expect, it, vi, beforeEach } from "vitest";
import {
  applyOnboardingSeedPack,
  listOnboardingBlueprints,
  listOnboardingSeedPacks,
  provisionAccessPath,
  recommendAccessOnboarding,
  testAccessPath,
} from "@/lib/api";

describe("Access Onboarding Wizard API client", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("calls graph onboarding recommend, provision, test, and blueprint endpoints", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({ "content-type": "application/json" }),
      json: async () => ({ ok: true }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await recommendAccessOnboarding({ node_id: "ast:scada-hmi", use_ai: false });
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/backend/api/v1/graph/onboarding/recommend",
      expect.objectContaining({ method: "POST" })
    );

    await provisionAccessPath({
      asset_id: "ast:scada-hmi",
      asset_name: "SCADA HMI",
      zone: "ot-substation",
      address: "10.20.4.15:443",
      protocols: ["HTTPS OT"],
      criticality: 90,
      subjects: ["Operator"],
      actions: ["connect"],
      allow_vendor_guest_share: true,
      vault_username: "airlock-ops",
      approval_mode: "dual_4eyes",
      approvers: ["elena"],
      require_ticket: true,
      require_step_up_mfa: true,
      auto_rotate_after_close: true,
      ttl_minutes: 45,
      allow_cidrs: ["10.0.0.0/8"],
      utc_hour_start: 0,
      utc_hour_end: 23,
      ot_soft_exit: true,
      blocked_command_patterns: ["breaker_trip"],
      allow_copy: true,
      allow_paste: false,
      allow_upload: true,
      allow_download: false,
      read_only_sis: false,
      convert_standing_to_jit: true,
    });
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/backend/api/v1/graph/onboarding/provision",
      expect.objectContaining({ method: "POST" })
    );

    await testAccessPath({ asset_id: "ast:scada-hmi" });
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/backend/api/v1/graph/onboarding/test",
      expect.objectContaining({ method: "POST" })
    );

    await listOnboardingBlueprints();
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/backend/api/v1/graph/onboarding/blueprints",
      expect.any(Object)
    );

    await listOnboardingSeedPacks();
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/backend/api/v1/graph/onboarding/seed-packs",
      expect.any(Object)
    );

    await applyOnboardingSeedPack("grfics_chemical_plant");
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/backend/api/v1/graph/onboarding/seed-packs/grfics_chemical_plant",
      expect.objectContaining({ method: "POST" })
    );
  });
});
