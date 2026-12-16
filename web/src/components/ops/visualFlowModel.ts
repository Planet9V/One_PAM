import dagre from "@dagrejs/dagre";
import { type Edge, MarkerType, type Node } from "@xyflow/react";
import type { WorkflowDefinition } from "@/lib/api";
import type { FourStageWorkflowDraft } from "@/lib/workflowStudio";

export type FlowBlockKind =
  | "identity"
  | "entry"
  | "approvals"
  | "guardrail"
  | "session"
  | "equipment"
  | "exit";

export interface FlowGateNodeData extends Record<string, unknown> {
  kind: FlowBlockKind;
  label: string;
  subtitle?: string;
  badge?: string;
  assetId?: string;
  zone?: string;
  stage?: string;
}

export interface FlowPaletteBlock {
  key: string;
  kind: FlowBlockKind;
  label: string;
  subtitle: string;
  badge: string;
}

export const FLOW_PALETTE_BLOCKS: readonly FlowPaletteBlock[] = [
  {
    key: "vendor-identity",
    kind: "identity",
    label: "External Vendor / Supplier",
    subtitle: "Zero-VPN single-use portal + 6-digit PIN",
    badge: "Actor",
  },
  {
    key: "ticket-mfa-gate",
    kind: "entry",
    label: "Authorization Work Ticket Gate",
    subtitle: "Require verified open WO-... + MFA step-up",
    badge: "Gate 1",
  },
  {
    key: "four-eyes-approver",
    kind: "approvals",
    label: "4-Eyes Dual Approver Quorum",
    subtitle: "Two distinct supervisors must sign off",
    badge: "Gate 2",
  },
  {
    key: "ot-l7-guard",
    kind: "guardrail",
    label: "Layer-7 OT Protocol & AI Guard",
    subtitle: "Inspect Modbus/DNP3/SSH commands live",
    badge: "Guard",
  },
  {
    key: "timed-session",
    kind: "session",
    label: "Timed Supervised Window",
    subtitle: "Auto-expiring lease with Soft-Freeze",
    badge: "Timeout",
  },
  {
    key: "exit-rotate-seal",
    kind: "exit",
    label: "Auto-Rotate & Seal Audit Chain",
    subtitle: "Rotate target creds & append Merkle proof",
    badge: "Audit",
  },
];

export function buildStyledFlowEdge(params: {
  id: string;
  source: string;
  target: string;
  label?: string;
  animated?: boolean;
}): Edge {
  const animated = params.animated ?? true;
  const stroke = animated ? "#E05A10" : "var(--text-muted)";
  return {
    id: params.id,
    source: params.source,
    target: params.target,
    type: "smoothstep",
    label: params.label,
    animated,
    markerEnd: {
      type: MarkerType.ArrowClosed,
      width: 16,
      height: 16,
      color: stroke,
    },
    style: {
      stroke,
      strokeWidth: animated ? 2 : 1.5,
    },
    labelStyle: {
      fill: "var(--text-primary)",
      fontSize: 10,
      fontWeight: 600,
    },
    labelBgPadding: [6, 3],
    labelBgBorderRadius: 6,
    labelBgStyle: {
      fill: "var(--bg-surface)",
      fillOpacity: 0.94,
      stroke: "var(--border-hairline)",
      strokeWidth: 1,
    },
  };
}

/**
 * Synchronize rule toggles in the workflow draft from the gate blocks currently on the canvas.
 */
export function reconcileDraftFromCanvasNodes(
  draft: FourStageWorkflowDraft,
  nodes: readonly Node<FlowGateNodeData>[]
): FourStageWorkflowDraft {
  const hasEntry = nodes.some((n) => n.data?.kind === "entry");
  const hasApprovals = nodes.some((n) => n.data?.kind === "approvals");
  const hasExit = nodes.some((n) => n.data?.kind === "exit");

  return {
    ...draft,
    require_ticket: hasEntry,
    require_dual_approval: hasApprovals,
    break_glass_auto_rotate: hasExit,
  };
}

/**
 * Pick the best equipment asset compatible with the active flow's target zone for live test requests.
 */
export function pickZoneCompatibleAsset<T extends { id: string; zone: string }>(
  assets: readonly T[],
  targetZone: string,
  nodes?: readonly Node<FlowGateNodeData>[],
  reachableIds?: ReadonlySet<string>
): T | undefined {
  if (assets.length === 0) return undefined;
  const zoneLower = targetZone.trim().toLowerCase();
  const isReachable = (a: T) => (reachableIds ? reachableIds.has(a.id) : false);

  const canvasAssetIds = new Set(
    (nodes ?? [])
      .filter((n) => n.data?.kind === "equipment" && typeof n.data.assetId === "string")
      .map((n) => n.data.assetId as string)
  );

  // 1. Prefer equipment explicitly placed on the canvas in the matching zone
  const canvasExact = assets.find(
    (a) => canvasAssetIds.has(a.id) && a.zone.trim().toLowerCase() === zoneLower
  );
  if (canvasExact) return canvasExact;

  // 2. Exact zone match (preferring reachable assets)
  const exactMatches = assets.filter((a) => a.zone.trim().toLowerCase() === zoneLower);
  if (exactMatches.length > 0) {
    return exactMatches.find(isReachable) ?? exactMatches[0];
  }

  // 3. Same zone family (e.g., ot-* with ot-*, or partial substring match)
  const isOtTarget = zoneLower.startsWith("ot");
  const familyMatches = assets.filter((a) => {
    const az = a.zone.trim().toLowerCase();
    if (!zoneLower) return false;
    if (az.includes(zoneLower) || zoneLower.includes(az)) return true;
    return isOtTarget && az.startsWith("ot");
  });
  if (familyMatches.length > 0) {
    return familyMatches.find(isReachable) ?? familyMatches[0];
  }

  // 4. Any equipment placed on the canvas
  const canvasAny = assets.find((a) => canvasAssetIds.has(a.id));
  if (canvasAny) return canvasAny;

  // 5. Fallback to first reachable asset or first asset overall
  return assets.find(isReachable) ?? assets[0];
}

/**
 * Spacious Dagre layout tuned for FlowGateNode cards and smoothstep edge labels.
 */
export function applyFlowDesignerLayout(
  nodes: Node<FlowGateNodeData>[],
  edges: Edge[],
  direction: "LR" | "TB" = "LR"
): Node<FlowGateNodeData>[] {
  if (nodes.length === 0) return [];
  const graph = new dagre.graphlib.Graph();
  graph.setDefaultEdgeLabel(() => ({}));
  graph.setGraph({
    rankdir: direction,
    nodesep: 64,
    ranksep: 165,
    edgesep: 28,
    marginx: 24,
    marginy: 24,
  });

  const nodeWidth = 248;
  const nodeHeight = 92;

  for (const node of nodes) {
    graph.setNode(node.id, { width: nodeWidth, height: nodeHeight });
  }
  for (const edge of edges) {
    graph.setEdge(edge.source, edge.target);
  }
  dagre.layout(graph);

  return nodes.map((node) => {
    const pos = graph.node(node.id);
    if (!pos) return node;
    return {
      ...node,
      position: {
        x: Math.round(pos.x - nodeWidth / 2),
        y: Math.round(pos.y - nodeHeight / 2),
      },
    };
  });
}

function inferKindFromRawNode(raw: Record<string, unknown>): FlowBlockKind {
  const data = (raw.data as Record<string, unknown> | undefined) ?? {};
  const explicit = String(data.kind ?? "").toLowerCase();
  if (
    explicit === "identity" ||
    explicit === "entry" ||
    explicit === "approvals" ||
    explicit === "guardrail" ||
    explicit === "session" ||
    explicit === "equipment" ||
    explicit === "exit"
  ) {
    return explicit;
  }
  const stage = String(data.stage ?? "").toLowerCase();
  if (stage === "trigger") return "identity";
  if (stage === "approval" || stage === "approvals") return "approvals";
  if (stage === "mfa" || stage === "entry") return "entry";
  if (stage === "enforce" || stage === "exit") return "exit";
  if (stage === "session") return "session";
  const id = String(raw.id ?? "").toLowerCase();
  if (id.includes("equip") || data.assetId) return "equipment";
  if (id.includes("guard") || id.includes("sentinel")) return "guardrail";
  if (id.includes("identity") || id.includes("vendor")) return "identity";
  if (id.includes("approval")) return "approvals";
  if (id.includes("session")) return "session";
  if (id.includes("exit")) return "exit";
  return "entry";
}

export function buildDefaultCanvasNodesAndEdges(draft: FourStageWorkflowDraft): {
  nodes: Node<FlowGateNodeData>[];
  edges: Edge[];
} {
  const safeTtl = Math.max(5, Math.min(1440, Number(draft.ttl_minutes) || 60));
  const stageNodes: Node<FlowGateNodeData>[] = [
    {
      id: "stage-0-actor",
      type: "flowGate",
      position: { x: 20, y: 120 },
      data: {
        kind: "identity",
        label: "Vendor / Engineer Request",
        subtitle: "Zero standing access · on-demand entry",
        badge: "Actor",
      },
    },
  ];

  if (draft.require_ticket) {
    stageNodes.push({
      id: "stage-1-entry",
      type: "flowGate",
      position: { x: 0, y: 120 },
      data: {
        kind: "entry",
        stage: "entry",
        label: "Work Ticket + Entry Gate",
        subtitle: `Linked WO-... required · ${draft.require_mfa_step_up ? "MFA step-up ON" : "Standard MFA"}`,
        badge: "Gate 1",
      },
    });
  }

  if (draft.require_dual_approval) {
    stageNodes.push({
      id: "stage-2-approvals",
      type: "flowGate",
      position: { x: 0, y: 120 },
      data: {
        kind: "approvals",
        stage: "approvals",
        label: "4-Eyes Dual Approval",
        subtitle: `Notify ${draft.chatops_channel || "#ot-approvals"}`,
        badge: "4-Eyes",
      },
    });
  }

  stageNodes.push({
    id: "stage-3-session",
    type: "flowGate",
    position: { x: 0, y: 120 },
    data: {
      kind: "session",
      stage: "session",
      label: `${safeTtl}m Supervised Window`,
      subtitle: `Zone: ${draft.zone || "ot-scada"} · Live Monitor + Soft-Freeze`,
      badge: `${safeTtl}m TTL`,
      zone: draft.zone || "ot-scada",
    },
  });

  if (draft.break_glass_auto_rotate) {
    stageNodes.push({
      id: "stage-4-exit",
      type: "flowGate",
      position: { x: 0, y: 120 },
      data: {
        kind: "exit",
        stage: "exit",
        label: "Auto-Rotate & Audit Seal",
        subtitle: "Tamper-evident proof & compliance binder",
        badge: "Audit",
      },
    });
  }

  const nodes = stageNodes.map((node, index) => ({
    ...node,
    position: { x: 20 + index * 300, y: 120 },
  }));

  const edges: Edge[] = [];
  for (let i = 0; i < nodes.length - 1; i++) {
    const src = nodes[i];
    const dst = nodes[i + 1];
    let label = "Next Stage";
    if (src.data.kind === "identity") label = "Request";
    else if (src.data.kind === "entry") label = "Ticket Verified";
    else if (src.data.kind === "approvals") label = "Approved";
    else if (src.data.kind === "session") label = "Timeout / Close";

    edges.push(
      buildStyledFlowEdge({
        id: `e-${src.id}-${dst.id}`,
        source: src.id,
        target: dst.id,
        label,
        animated: dst.data.kind !== "exit",
      })
    );
  }

  return { nodes, edges };
}

export function hydrateFlowCanvasFromWorkflow(
  wf: WorkflowDefinition
): { nodes: Node<FlowGateNodeData>[]; edges: Edge[] } {
  const rawNodes = Array.isArray(wf.nodes) ? wf.nodes : [];
  const rawEdges = Array.isArray(wf.edges) ? wf.edges : [];

  if (rawNodes.length === 0) {
    return buildDefaultCanvasNodesAndEdges({
      id: wf.id,
      name: wf.name,
      zone: wf.zone,
      require_ticket: wf.require_ticket ?? true,
      require_mfa_step_up: wf.require_mfa_step_up ?? true,
      require_dual_approval: wf.require_dual_approval,
      chatops_channel: wf.chatops_channel || "#ot-approvals",
      ttl_minutes: wf.ttl_minutes || 60,
      break_glass_auto_rotate: wf.break_glass_auto_rotate,
    });
  }

  const nodes: Node<FlowGateNodeData>[] = rawNodes.map((n, index) => {
    const rec = n as Record<string, unknown>;
    const rawData = (rec.data as Record<string, unknown> | undefined) ?? {};
    const pos = (rec.position as { x?: number; y?: number } | undefined) ?? {};
    const kind = inferKindFromRawNode(rec);
    return {
      id: String(rec.id || `node-${index + 1}`),
      type: "flowGate",
      position: {
        x: typeof pos.x === "number" ? pos.x : 40 + index * 300,
        y: typeof pos.y === "number" ? pos.y : 120,
      },
      data: {
        kind,
        label: String(rawData.label || rec.id || `Stage ${index + 1}`),
        subtitle: typeof rawData.subtitle === "string" ? rawData.subtitle : undefined,
        badge: typeof rawData.badge === "string" ? rawData.badge : undefined,
        assetId: typeof rawData.assetId === "string" ? rawData.assetId : undefined,
        zone: typeof rawData.zone === "string" ? rawData.zone : undefined,
        stage: typeof rawData.stage === "string" ? rawData.stage : undefined,
      },
    };
  });

  const edges: Edge[] = rawEdges.map((e, index) => {
    const rec = e as Record<string, unknown>;
    return buildStyledFlowEdge({
      id: String(rec.id || `edge-${index + 1}`),
      source: String(rec.source || ""),
      target: String(rec.target || ""),
      label: typeof rec.label === "string" ? rec.label : undefined,
      animated: Boolean(rec.animated ?? true),
    });
  });

  return { nodes, edges };
}

export function serializeFlowCanvasToWorkflow(
  draft: FourStageWorkflowDraft,
  nodes: readonly Node<FlowGateNodeData>[],
  edges: readonly Edge[]
): WorkflowDefinition {
  const safeId = draft.id.trim() || `wf-${Date.now()}`;
  const cleanChannel = draft.chatops_channel.trim() || "#ot-approvals";
  const safeTtl = Math.max(5, Math.min(1440, Number(draft.ttl_minutes) || 60));

  return {
    id: safeId,
    name: draft.name.trim() || "Untitled Access Flow",
    zone: draft.zone.trim() || "ot-scada",
    ttl_minutes: safeTtl,
    require_dual_approval: draft.require_dual_approval,
    require_ticket: draft.require_ticket,
    require_mfa_step_up: draft.require_mfa_step_up,
    break_glass_auto_rotate: draft.break_glass_auto_rotate,
    chatops_channel: cleanChannel,
    nodes: nodes.map((node) => ({
      id: node.id,
      type: "flowGate",
      position: {
        x: Math.round(node.position.x),
        y: Math.round(node.position.y),
      },
      data: {
        ...node.data,
      },
    })),
    edges: edges.map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      label: typeof edge.label === "string" ? edge.label : "",
      animated: Boolean(edge.animated),
    })),
  };
}
