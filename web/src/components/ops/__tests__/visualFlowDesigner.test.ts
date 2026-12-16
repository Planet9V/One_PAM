import { describe, expect, it } from "vitest";
import { MarkerType, type Node } from "@xyflow/react";
import type { WorkflowDefinition } from "@/lib/api";
import type { FourStageWorkflowDraft } from "@/lib/workflowStudio";
import {
  buildDefaultCanvasNodesAndEdges,
  FLOW_PALETTE_BLOCKS,
  type FlowGateNodeData,
  hydrateFlowCanvasFromWorkflow,
  pickZoneCompatibleAsset,
  reconcileDraftFromCanvasNodes,
  serializeFlowCanvasToWorkflow,
} from "../visualFlowModel";

describe("Visual drag-and-drop access flow designer model", () => {
  it("hydrates draggable nodes and edges while preserving saved node coordinates", () => {
    const wf: WorkflowDefinition = {
      id: "wf-substation",
      name: "Substation Relay Access",
      zone: "ot-energy-ems",
      ttl_minutes: 45,
      require_dual_approval: true,
      require_ticket: true,
      require_mfa_step_up: true,
      break_glass_auto_rotate: true,
      chatops_channel: "#ot-approvals",
      nodes: [
        {
          id: "stage-1-entry",
          type: "flowGate",
          position: { x: 120, y: 180 },
          data: {
            kind: "entry",
            label: "Work Ticket + MFA Gate",
            subtitle: "Requires WO-... & MFA",
          },
        },
        {
          id: "equip-ast:energy-ems-hmi",
          type: "flowGate",
          position: { x: 860, y: 210 },
          data: {
            kind: "equipment",
            label: "Energy EMS HMI",
            assetId: "ast:energy-ems-hmi",
            zone: "ot-energy-ems",
          },
        },
      ],
      edges: [
        {
          id: "e-entry-equip",
          source: "stage-1-entry",
          target: "equip-ast:energy-ems-hmi",
          label: "Authorized",
        },
      ],
    };

    const hydrated = hydrateFlowCanvasFromWorkflow(wf);
    expect(hydrated.nodes).toHaveLength(2);
    expect(hydrated.nodes[0].position).toEqual({ x: 120, y: 180 });
    expect(hydrated.nodes[1].position).toEqual({ x: 860, y: 210 });
    expect(hydrated.edges).toHaveLength(1);
    expect(hydrated.edges[0].source).toBe("stage-1-entry");
    expect(hydrated.edges[0].target).toBe("equip-ast:energy-ems-hmi");
    expect(hydrated.edges[0].type).toBe("smoothstep");
    expect(hydrated.edges[0].markerEnd).toMatchObject({ type: MarkerType.ArrowClosed });
  });

  it("serializes dragged positions, added equipment, and gate flags losslessly", () => {
    const baseDraft = {
      id: "wf-water-vendor",
      name: "Water Dosing Vendor Flow",
      zone: "ot-water-wtp",
      require_ticket: true,
      require_mfa_step_up: false,
      require_dual_approval: true,
      chatops_channel: "#water-ops",
      ttl_minutes: 30,
      break_glass_auto_rotate: true,
    };

    const hydrated = hydrateFlowCanvasFromWorkflow({
      ...baseDraft,
      nodes: [],
      edges: [],
    });

    // Simulate dragging first node and appending an equipment node
    const movedNodes = [
      { ...hydrated.nodes[0], position: { x: 75, y: 240 } },
      ...hydrated.nodes.slice(1),
      {
        id: "equip-ast:water-wtp-hmi",
        type: "flowGate",
        position: { x: 1080, y: 120 },
        data: {
          kind: "equipment" as const,
          label: "Water Treatment SCADA HMI",
          subtitle: "HTTPS HMI · ot-water-wtp",
          assetId: "ast:water-wtp-hmi",
          zone: "ot-water-wtp",
        },
      },
    ];
    const nextEdges = [
      ...hydrated.edges,
      {
        id: "e-session-equip",
        source: hydrated.nodes[hydrated.nodes.length - 1].id,
        target: "equip-ast:water-wtp-hmi",
        label: "Scoped Target",
      },
    ];

    const saved = serializeFlowCanvasToWorkflow(baseDraft, movedNodes, nextEdges);
    expect(saved.id).toBe("wf-water-vendor");
    expect(saved.ttl_minutes).toBe(30);
    expect(saved.require_ticket).toBe(true);
    expect(saved.require_dual_approval).toBe(true);
    expect(saved.break_glass_auto_rotate).toBe(true);
    expect(saved.nodes[0].position).toEqual({ x: 75, y: 240 });
    expect(saved.nodes.some((n) => n.id === "equip-ast:water-wtp-hmi")).toBe(true);
    expect(saved.edges.some((e) => e.target === "equip-ast:water-wtp-hmi")).toBe(true);
    expect(FLOW_PALETTE_BLOCKS.length).toBeGreaterThanOrEqual(6);
  });

  it("classifies backend default wf-ot-4eyes stage names distinctly instead of collapsing all to entry", () => {
    const backendDefault: WorkflowDefinition = {
      id: "wf-ot-4eyes",
      name: "OT 4-Eyes Approval",
      zone: "ot-scada",
      ttl_minutes: 60,
      require_dual_approval: true,
      require_ticket: true,
      require_mfa_step_up: true,
      break_glass_auto_rotate: true,
      chatops_channel: "#ot-approvals",
      nodes: [
        { id: "n1", type: "default", position: { x: 0, y: 0 }, data: { label: "JIT Trigger", stage: "trigger" } },
        { id: "n2", type: "default", position: { x: 240, y: 0 }, data: { label: "4-Eyes Approval", stage: "approval" } },
        { id: "n3", type: "default", position: { x: 480, y: 0 }, data: { label: "MFA Step-Up", stage: "mfa" } },
        { id: "n4", type: "default", position: { x: 720, y: 0 }, data: { label: "Enforce & Rotate", stage: "enforce" } },
      ],
      edges: [],
    };
    const hydrated = hydrateFlowCanvasFromWorkflow(backendDefault);
    expect(hydrated.nodes.map((n) => n.data.kind)).toEqual([
      "identity",
      "approvals",
      "entry",
      "exit",
    ]);
  });

  describe("reconcileDraftFromCanvasNodes bidirectional canvas <-> rule sync", () => {
    const baseDraft: FourStageWorkflowDraft = {
      id: "wf-sync-test",
      name: "Bidirectional Sync Flow",
      zone: "ot-scada",
      require_ticket: false,
      require_mfa_step_up: true,
      require_dual_approval: false,
      chatops_channel: "#ot-approvals",
      ttl_minutes: 45,
      break_glass_auto_rotate: false,
    };

    const actorAndSessionNodes: Node<FlowGateNodeData>[] = [
      {
        id: "stage-0-actor",
        type: "flowGate",
        position: { x: 20, y: 120 },
        data: { kind: "identity", label: "Vendor Request" },
      },
      {
        id: "stage-3-session",
        type: "flowGate",
        position: { x: 320, y: 120 },
        data: { kind: "session", label: "45m Supervised Window" },
      },
    ];

    it("enables require_dual_approval when an approvals gate is added and disables it when removed", () => {
      const approvalNode: Node<FlowGateNodeData> = {
        id: "four-eyes-approver-1001",
        type: "flowGate",
        position: { x: 200, y: 120 },
        data: { kind: "approvals", label: "4-Eyes Dual Approver Quorum" },
      };

      const withApproval = reconcileDraftFromCanvasNodes(baseDraft, [
        ...actorAndSessionNodes,
        approvalNode,
      ]);
      expect(withApproval.require_dual_approval).toBe(true);
      expect(withApproval.require_ticket).toBe(false);
      expect(withApproval.break_glass_auto_rotate).toBe(false);
      expect(withApproval.require_mfa_step_up).toBe(true);

      const afterDelete = reconcileDraftFromCanvasNodes(withApproval, actorAndSessionNodes);
      expect(afterDelete.require_dual_approval).toBe(false);
      expect(afterDelete.id).toBe(baseDraft.id);
      expect(afterDelete.ttl_minutes).toBe(45);
    });

    it("synchronizes require_ticket when an entry gate is added or removed", () => {
      const entryNode: Node<FlowGateNodeData> = {
        id: "ticket-mfa-gate-2002",
        type: "flowGate",
        position: { x: 160, y: 120 },
        data: { kind: "entry", label: "Authorization Work Ticket Gate" },
      };

      const withEntry = reconcileDraftFromCanvasNodes(baseDraft, [
        ...actorAndSessionNodes,
        entryNode,
      ]);
      expect(withEntry.require_ticket).toBe(true);
      expect(withEntry.require_dual_approval).toBe(false);
      expect(withEntry.break_glass_auto_rotate).toBe(false);

      const afterDelete = reconcileDraftFromCanvasNodes(withEntry, actorAndSessionNodes);
      expect(afterDelete.require_ticket).toBe(false);
    });

    it("synchronizes break_glass_auto_rotate when an exit gate is added or removed", () => {
      const exitNode: Node<FlowGateNodeData> = {
        id: "exit-rotate-seal-3003",
        type: "flowGate",
        position: { x: 640, y: 120 },
        data: { kind: "exit", label: "Auto-Rotate & Seal Audit Chain" },
      };

      const withExit = reconcileDraftFromCanvasNodes(baseDraft, [
        ...actorAndSessionNodes,
        exitNode,
      ]);
      expect(withExit.break_glass_auto_rotate).toBe(true);
      expect(withExit.require_ticket).toBe(false);
      expect(withExit.require_dual_approval).toBe(false);

      const afterDelete = reconcileDraftFromCanvasNodes(withExit, actorAndSessionNodes);
      expect(afterDelete.break_glass_auto_rotate).toBe(false);
    });

    it("round-trips buildDefaultCanvasNodesAndEdges cleanly without flipping template flags", () => {
      const readOnlyDraft: FourStageWorkflowDraft = {
        ...baseDraft,
        id: "wf-readonly",
        zone: "corp-it",
        require_ticket: false,
        require_dual_approval: false,
        break_glass_auto_rotate: false,
      };
      const built = buildDefaultCanvasNodesAndEdges(readOnlyDraft);
      expect(built.nodes.map((n) => n.data.kind)).toEqual(["identity", "session"]);
      expect(built.edges[0].type).toBe("smoothstep");
      expect(built.edges[0].labelBgPadding).toEqual([6, 3]);
      expect(built.edges[0].labelBgBorderRadius).toBe(6);

      const reconciled = reconcileDraftFromCanvasNodes(readOnlyDraft, built.nodes);
      expect(reconciled.require_ticket).toBe(false);
      expect(reconciled.require_dual_approval).toBe(false);
      expect(reconciled.break_glass_auto_rotate).toBe(false);
    });
  });

  describe("pickZoneCompatibleAsset", () => {
    const sampleAssets = [
      { id: "ast:pg-core", zone: "eu-prod" },
      { id: "ast:water-wtp-hmi", zone: "ot-water-wtp" },
      { id: "ast:energy-ems-hmi", zone: "ot-energy-ems" },
      { id: "ast-lab-hmi", zone: "ot-scada" },
    ];

    it("selects an asset matching the flow zone instead of defaulting to an unrelated first asset", () => {
      const picked = pickZoneCompatibleAsset(sampleAssets, "ot-scada");
      expect(picked?.id).toBe("ast-lab-hmi");
    });

    it("prefers equipment placed on the canvas when it matches the active flow zone", () => {
      const canvasNodes: Node<FlowGateNodeData>[] = [
        {
          id: "equip-ast:energy-ems-hmi",
          type: "flowGate",
          position: { x: 400, y: 120 },
          data: {
            kind: "equipment",
            label: "Energy EMS HMI",
            assetId: "ast:energy-ems-hmi",
            zone: "ot-energy-ems",
          },
        },
      ];
      const assetsWithTwoEnergy = [
        { id: "ast:energy-ied", zone: "ot-energy-ems" },
        ...sampleAssets,
      ];
      const picked = pickZoneCompatibleAsset(assetsWithTwoEnergy, "ot-energy-ems", canvasNodes);
      expect(picked?.id).toBe("ast:energy-ems-hmi");
    });
  });
});
