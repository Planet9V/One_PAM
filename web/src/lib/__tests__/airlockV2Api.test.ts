import { afterEach, describe, expect, it, vi } from "vitest";
import {
  activateSectorPack,
  buildOtPortalProxyUrl,
  buildSerialWsUrl,
  fetchGatewayStatus,
  fetchHaStatus,
  flushCdtProvenance,
  queryHistorianSql,
} from "../api";

describe("Airlock v2.0 API helpers", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("constructs SSRF-guarded HTTPS OT portal proxy paths safely", () => {
    expect(buildOtPortalProxyUrl("ast:derms-solar", "/v1/inverters")).toBe(
      "/api/backend/api/v1/proxy/ot/ast%3Aderms-solar/v1/inverters"
    );
    expect(buildOtPortalProxyUrl("ast:derms-solar")).toBe(
      "/api/backend/api/v1/proxy/ot/ast%3Aderms-solar/"
    );
  });

  it("constructs RFC 2217 serial WebSocket URLs with asset and zone params", () => {
    const url = buildSerialWsUrl("ser-1", "ast:sel-451-relay", "ot-substation");
    expect(url).toContain("/ws/serial/ser-1?");
    expect(url).toContain("asset_id=ast%3Asel-451-relay");
    expect(url).toContain("zone=ot-substation");
  });

  it("calls v2.0 endpoints for packs, gateways, historian SQL, CDT flush, and HA", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: "ok" }),
    });
    vi.stubGlobal("fetch", mockFetch);

    await activateSectorPack("electric_coop");
    await fetchGatewayStatus();
    await queryHistorianSql("ast:pg-core", "SELECT 1", 25);
    await flushCdtProvenance();
    await fetchHaStatus();

    const calledUrls = mockFetch.mock.calls.map((c) => c[0]);
    expect(calledUrls).toEqual([
      "/api/backend/api/v1/packs/activate",
      "/api/backend/api/v1/gateways/status",
      "/api/backend/api/v1/proxy/historian/ast%3Apg-core/query",
      "/api/backend/api/v1/audits/cdt-flush",
      "/api/backend/api/v1/ha/status",
    ]);
  });
});
