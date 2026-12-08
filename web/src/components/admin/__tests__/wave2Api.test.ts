import { afterEach, describe, expect, it, vi } from "vitest";
import {
  commitAssetImport,
  createEdgeNode,
  createScimToken,
  deleteEdgeNode,
  deleteScimGroup,
  deleteScimToken,
  fetchEdgeNodes,
  fetchImporterSources,
  fetchImportRuns,
  fetchScimGroups,
  fetchScimTokens,
  previewAssetImport,
  revokeEdgeNode,
  rotateEdgeNodeToken,
  triggerInstantOffboard,
  upsertScimGroup,
} from "@/lib/api";

describe("Airlock v2.3.0 Wave 2 Admin API contract", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("calls Wave 2 Edge, SCIM 2.0, and OT Importer endpoints accurately", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: "ok" }),
    });
    vi.stubGlobal("fetch", mockFetch);

    await fetchEdgeNodes();
    await createEdgeNode({
      name: "Substation-B Edge",
      zone: "ot-substation",
      ltree_prefix: "eigenia.ot",
      allowed_cidrs: ["10.20.0.0/16"],
    });
    await rotateEdgeNodeToken("edge-1");
    await revokeEdgeNode("edge-1");
    await deleteEdgeNode("edge-1");

    await fetchScimTokens();
    await createScimToken("Entra ID SCIM");
    await deleteScimToken("scimtok-1");
    await fetchScimGroups();
    await upsertScimGroup({
      display_name: "OT-Engineers",
      mapped_role: "Operator",
      mapped_zones: ["ot-scada"],
      members: ["j.smith"],
    });
    await deleteScimGroup("grp-1");
    await triggerInstantOffboard("j.smith");

    await fetchImporterSources();
    await fetchImportRuns();
    await previewAssetImport({ source: "claroty", payload: { assets: [] } });
    await commitAssetImport({ source: "csv", csv_text: "name,address\nPLC1,10.0.0.1" });

    const calledUrls = mockFetch.mock.calls.map((c) => c[0]);
    expect(calledUrls).toEqual([
      "/api/backend/api/v1/edge/nodes",
      "/api/backend/api/v1/edge/nodes",
      "/api/backend/api/v1/edge/nodes/edge-1/rotate-token",
      "/api/backend/api/v1/edge/nodes/edge-1/revoke",
      "/api/backend/api/v1/edge/nodes/edge-1",
      "/api/backend/api/v1/admin/scim/tokens",
      "/api/backend/api/v1/admin/scim/tokens",
      "/api/backend/api/v1/admin/scim/tokens/scimtok-1",
      "/api/backend/api/v1/admin/scim/groups",
      "/api/backend/api/v1/admin/scim/groups",
      "/api/backend/api/v1/admin/scim/groups/grp-1",
      "/api/backend/api/v1/admin/scim/offboard/j.smith",
      "/api/backend/api/v1/importers/sources",
      "/api/backend/api/v1/importers/runs",
      "/api/backend/api/v1/importers/preview",
      "/api/backend/api/v1/importers/commit",
    ]);
  });
});
