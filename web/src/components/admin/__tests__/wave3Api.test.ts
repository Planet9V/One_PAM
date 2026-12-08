import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createDbWireSession,
  createFleetNode,
  deleteFleetNode,
  fetchDbWireSessions,
  fetchFipsStatus,
  fetchFleetNodes,
  fetchFleetSummary,
  fetchSftpAvConfig,
  pollAllFleetNodes,
  pollFleetNode,
  runFipsSelfTest,
  stopDbWireSession,
  testSftpAvScan,
  updateSftpAvConfig,
} from "@/lib/api";

describe("Airlock v2.4.0 Wave 3 Admin & Fleet API contract", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("calls Wave 3 FIPS, SFTP AV/CDR, DB wire proxy, and Fleet endpoints cleanly", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: "ok" }),
    });
    vi.stubGlobal("fetch", mockFetch);

    await fetchFipsStatus();
    await runFipsSelfTest();

    await fetchSftpAvConfig();
    await updateSftpAvConfig({
      enabled: true,
      engine: "builtin",
      endpoint_host: "127.0.0.1",
      endpoint_port: 3310,
      icap_service: "avscan",
      fail_closed: true,
      block_executables_in_ot: true,
      timeout_seconds: 5,
    });
    await testSftpAvScan({ filename: "relay.cid", text: "<SCL/>" });

    await fetchDbWireSessions();
    await createDbWireSession({
      engine: "postgres",
      target_host: "127.0.0.1",
      target_port: 5432,
      zone: "ot-scada",
      read_only: true,
    });
    await stopDbWireSession("dbw-1");

    await fetchFleetSummary();
    await fetchFleetNodes();
    await createFleetNode({
      name: "Valley Electric Co-op",
      region: "us-central",
      sector: "electric_coop",
      base_url: "https://valley-airlock.coop.local",
    });
    await pollFleetNode("site-1");
    await pollAllFleetNodes();
    await deleteFleetNode("site-1");

    const calledUrls = mockFetch.mock.calls.map((c) => c[0]);
    expect(calledUrls).toEqual([
      "/api/backend/api/v1/admin/fips/status",
      "/api/backend/api/v1/admin/fips/self-test",
      "/api/backend/api/v1/gateways/sftp/av-config",
      "/api/backend/api/v1/gateways/sftp/av-config",
      "/api/backend/api/v1/gateways/sftp/scan",
      "/api/backend/api/v1/gateways/db-proxy/sessions",
      "/api/backend/api/v1/gateways/db-proxy/sessions",
      "/api/backend/api/v1/gateways/db-proxy/sessions/dbw-1",
      "/api/backend/api/v1/fleet/summary",
      "/api/backend/api/v1/fleet/nodes",
      "/api/backend/api/v1/fleet/nodes",
      "/api/backend/api/v1/fleet/nodes/site-1/poll",
      "/api/backend/api/v1/fleet/poll-all",
      "/api/backend/api/v1/fleet/nodes/site-1",
    ]);
  });
});
