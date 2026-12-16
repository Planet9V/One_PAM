import { describe, expect, it } from "vitest";
import {
  ITIL_BLOCK_CATALOG,
  ITIL_CATEGORIES,
  ITIL_STARTER_TEMPLATES,
  summarizeItilNode,
} from "../itilCatalog";
import {
  appendAssetToTargetNode,
  applyItilDagreLayout,
  createEmptyHistory,
  hydrateItilCanvasFromWorkflow,
  pushFlowHistory,
  redoFlowHistory,
  undoFlowHistory,
} from "../itilFlowModel";

describe("ITIL Process Builder catalog & flow model", () => {
  it("exposes all 8 ITIL categories and zero v1.1 deferred blocks", () => {
    expect(ITIL_CATEGORIES.map((c) => c.id)).toEqual([
      "initiation",
      "approval",
      "window",
      "delivery",
      "target",
      "provisioning",
      "notification",
      "closeout",
    ]);
    const blockTypes = ITIL_BLOCK_CATALOG.map((b) => b.blockType);
    expect(blockTypes).not.toContain("window_business_hours");
    expect(blockTypes).not.toContain("window_idle_guard");
    expect(ITIL_STARTER_TEMPLATES).toHaveLength(4);
  });

  it("hydrates starter templates with spacious non-overlapping Dagre layout", () => {
    const tpl = ITIL_STARTER_TEMPLATES[0];
    const laidOut = applyItilDagreLayout(tpl.nodes, tpl.edges, "LR");
    expect(laidOut.length).toBeGreaterThanOrEqual(8);
    // Horizontal spacing between adjacent linear stages is at least 290px
    const xs = laidOut
      .filter((n) => n.data.category !== "notification")
      .map((n) => n.position.x)
      .sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i += 1) {
      if (xs[i] !== xs[i - 1]) {
        expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(290);
      }
    }
  });

  it("hydrates legacy 4-eyes workflows without dropping rules", () => {
    const { nodes, edges } = hydrateItilCanvasFromWorkflow(
      {
        id: "wf-ot-4eyes",
        name: "Legacy 4-Eyes",
        zone: "ot-scada",
        ttl_minutes: 30,
        require_dual_approval: true,
        require_ticket: true,
        require_mfa_step_up: true,
        break_glass_auto_rotate: true,
        chatops_channel: "#ot-soc",
        nodes: [],
        edges: [],
      },
      []
    );
    expect(nodes.length).toBeGreaterThanOrEqual(5);
    expect(edges.length).toBeGreaterThanOrEqual(4);
    const approval = nodes.find((n) => n.data.category === "approval");
    expect(approval?.data.config.quorum).toBe(2);
    const rows = summarizeItilNode(approval!.data);
    expect(rows.length).toBeGreaterThan(0);
  });

  it("bundles multiple assets onto a target card with protocol-appropriate default access modes", () => {
    const tpl = ITIL_STARTER_TEMPLATES[0];
    const targetNode = tpl.nodes.find((n) => n.data.category === "target")!;
    const afterHmi = appendAssetToTargetNode(tpl.nodes, targetNode.id, {
      id: "ast:water-scada-hmi",
      name: "Water SCADA HMI",
      zone: "ot-water-wtp",
      protocols: ["HTTPS"],
      http_url: "http://lab-water:8080",
    });
    const afterPlc = appendAssetToTargetNode(afterHmi, targetNode.id, {
      id: "ast:water-plc",
      name: "Water Intake PLC",
      zone: "ot-water-wtp",
      protocols: ["Modbus/TCP"],
    });
    // Adding same asset twice deduplicates cleanly
    const dedup = appendAssetToTargetNode(afterPlc, targetNode.id, {
      id: "ast:water-plc",
      name: "Water Intake PLC",
      zone: "ot-water-wtp",
      protocols: ["Modbus/TCP"],
    });
    const updatedTarget = dedup.find((n) => n.id === targetNode.id)!;
    const targets = (updatedTarget.data.config.targets as Array<Record<string, unknown>>) ?? [];
    const hmi = targets.find((t) => t.asset_id === "ast:water-scada-hmi");
    const plc = targets.find((t) => t.asset_id === "ast:water-plc");
    expect(hmi?.access_mode).toBe("read_only");
    expect(plc?.access_mode).toBe("guarded_l7");
    expect(targets.filter((t) => t.asset_id === "ast:water-plc")).toHaveLength(1);
  });

  it("supports undo and redo history cleanly", () => {
    const tpl = ITIL_STARTER_TEMPLATES[1];
    let hist = createEmptyHistory(tpl.nodes, tpl.edges);
    const shortened = tpl.nodes.slice(0, 2);
    hist = pushFlowHistory(hist, shortened, []);
    expect(hist.present.nodes).toHaveLength(2);
    hist = undoFlowHistory(hist);
    expect(hist.present.nodes).toHaveLength(tpl.nodes.length);
    hist = redoFlowHistory(hist);
    expect(hist.present.nodes).toHaveLength(2);
  });
});
