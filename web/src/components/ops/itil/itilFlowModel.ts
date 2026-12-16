import dagre from "@dagrejs/dagre";
import { type Edge, type Node } from "@xyflow/react";
import type { WorkflowDefinition } from "@/lib/api";
import {
  type AccessMode,
  buildItilEdge,
  type ItilBlockDefinition,
  type ItilNodeData,
  type TargetAssetBinding,
} from "./itilCatalog";

export const ITIL_NODE_WIDTH = 290;
export const ITIL_NODE_HEIGHT = 156;

export interface FlowSnapshot {
  nodes: Node<ItilNodeData>[];
  edges: Edge[];
}

export interface FlowHistoryState {
  past: FlowSnapshot[];
  present: FlowSnapshot;
  future: FlowSnapshot[];
}

const MAX_HISTORY = 25;

export function createEmptyHistory(
  nodes: Node<ItilNodeData>[],
  edges: Edge[]
): FlowHistoryState {
  return { past: [], present: { nodes, edges }, future: [] };
}

export function pushFlowHistory(
  state: FlowHistoryState,
  nodes: Node<ItilNodeData>[],
  edges: Edge[]
): FlowHistoryState {
  const nextPast = [...state.past, state.present].slice(-MAX_HISTORY);
  return {
    past: nextPast,
    present: { nodes, edges },
    future: [],
  };
}

export function undoFlowHistory(state: FlowHistoryState): FlowHistoryState {
  if (state.past.length === 0) return state;
  const previous = state.past[state.past.length - 1];
  return {
    past: state.past.slice(0, -1),
    present: previous,
    future: [state.present, ...state.future].slice(0, MAX_HISTORY),
  };
}

export function redoFlowHistory(state: FlowHistoryState): FlowHistoryState {
  if (state.future.length === 0) return state;
  const next = state.future[0];
  return {
    past: [...state.past, state.present].slice(-MAX_HISTORY),
    present: next,
    future: state.future.slice(1),
  };
}

export function defaultAccessModeForAsset(asset: {
  http_url?: string;
  protocols?: string[];
  read_only?: boolean;
}): AccessMode {
  if (asset.read_only) return "read_only";
  if (asset.http_url) return "read_only";
  const lower = (asset.protocols ?? []).join(" ").toLowerCase();
  if (lower.includes("modbus") || lower.includes("dnp3") || lower.includes("opc") || lower.includes("bacnet")) {
    return "guarded_l7";
  }
  if (lower.includes("rdp") || lower.includes("vnc")) {
    return "supervised_rdp";
  }
  if (lower.includes("ssh") || lower.includes("sftp")) {
    return "recorded_ssh";
  }
  return "interactive";
}

export function createItilNodeFromBlock(
  block: ItilBlockDefinition,
  position: { x: number; y: number }
): Node<ItilNodeData> {
  return {
    id: `${block.blockType}-${Date.now().toString(36).slice(-5)}`,
    type: "itilNode",
    position,
    data: {
      category: block.category,
      blockType: block.blockType,
      label: block.label,
      description: block.description,
      config: JSON.parse(JSON.stringify(block.defaultConfig)),
    },
  };
}

export function appendAssetToTargetNode(
  nodes: readonly Node<ItilNodeData>[],
  targetNodeId: string,
  asset: {
    id: string;
    name: string;
    zone: string;
    protocols?: string[];
    http_url?: string;
    read_only?: boolean;
  }
): Node<ItilNodeData>[] {
  return nodes.map((n) => {
    if (n.id !== targetNodeId || n.data.category !== "target") return n;
    const existing = Array.isArray(n.data.config.targets)
      ? ([...(n.data.config.targets as TargetAssetBinding[])] as TargetAssetBinding[])
      : [];
    if (existing.some((t) => t.asset_id === asset.id)) return n;
    existing.push({
      asset_id: asset.id,
      asset_name: asset.name,
      zone: asset.zone,
      protocol: asset.protocols?.[0] || (asset.http_url ? "HTTPS" : "OT"),
      access_mode: defaultAccessModeForAsset(asset),
    });
    return {
      ...n,
      data: {
        ...n.data,
        config: {
          ...n.data.config,
          targets: existing,
        },
      },
    };
  });
}

export function applyItilDagreLayout(
  nodes: readonly Node<ItilNodeData>[],
  edges: readonly Edge[],
  direction: "LR" | "TB" = "LR"
): Node<ItilNodeData>[] {
  if (nodes.length === 0) return [];
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({
    rankdir: direction,
    nodesep: 64,
    ranksep: direction === "LR" ? 110 : 88,
    edgesep: 32,
    marginx: 32,
    marginy: 32,
  });

  for (const n of nodes) {
    g.setNode(n.id, { width: ITIL_NODE_WIDTH, height: ITIL_NODE_HEIGHT });
  }
  for (const e of edges) {
    if (nodes.some((n) => n.id === e.source) && nodes.some((n) => n.id === e.target)) {
      g.setEdge(e.source, e.target);
    }
  }
  dagre.layout(g);

  return nodes.map((n) => {
    const pt = g.node(n.id);
    if (!pt) return n;
    return {
      ...n,
      position: {
        x: Math.round(pt.x - ITIL_NODE_WIDTH / 2),
        y: Math.round(pt.y - ITIL_NODE_HEIGHT / 2),
      },
    };
  });
}

export function hydrateItilCanvasFromWorkflow(
  workflow: WorkflowDefinition,
  assets: ReadonlyArray<{ id: string; name: string; zone: string; protocols: string[]; http_url?: string; read_only?: boolean }>
): FlowSnapshot {
  const rawNodes = workflow.nodes ?? [];
  const hasItilNodes = rawNodes.some(
    (n) => n.type === "itilNode" || typeof (n.data as Record<string, unknown>)?.category === "string"
  );

  if (hasItilNodes) {
    const nodes: Node<ItilNodeData>[] = rawNodes.map((raw, idx) => {
      const data = (raw.data ?? {}) as Record<string, unknown>;
      return {
        id: raw.id,
        type: "itilNode",
        position: raw.position ?? { x: idx * 380, y: 0 },
        data: {
          category: (String(data.category || "initiation") as ItilNodeData["category"]),
          blockType: String(data.blockType || "intake_operator"),
          label: String(data.label || raw.id),
          description: typeof data.description === "string" ? data.description : undefined,
          config:
            data.config && typeof data.config === "object"
              ? { ...(data.config as Record<string, unknown>) }
              : {},
        },
      };
    });
    const edges: Edge[] = (workflow.edges ?? []).map((e) => {
      const rawE = e as Record<string, unknown>;
      return buildItilEdge({
        id: e.id,
        source: e.source,
        target: e.target,
        label: e.label,
        sourceHandle: typeof rawE.sourceHandle === "string" ? rawE.sourceHandle : undefined,
      });
    });
    return { nodes, edges };
  }

  // Synthesize readable ITIL nodes from legacy WorkflowDefinition flags
  const matchedAssets =
    workflow.zone === "*"
      ? []
      : assets.filter((a) => a.zone === workflow.zone).slice(0, 2);

  const nodes: Node<ItilNodeData>[] = [
    {
      id: `${workflow.id}-intake`,
      type: "itilNode",
      position: { x: 0, y: 0 },
      data: {
        category: "initiation",
        blockType: workflow.require_ticket ? "intake_work_order" : "intake_operator",
        label: workflow.require_ticket ? "Work-Order Trigger (WO-...)" : "Operator Access Intake",
        config: {
          channel: workflow.require_ticket ? "work_order" : "operator",
          require_ticket: Boolean(workflow.require_ticket),
          require_mfa: Boolean(workflow.require_mfa_step_up),
          break_glass: false,
        },
      },
    },
    {
      id: `${workflow.id}-approval`,
      type: "itilNode",
      position: { x: 400, y: 0 },
      data: {
        category: "approval",
        blockType: workflow.require_dual_approval ? "approval_4eyes" : "approval_group_gate",
        label: workflow.require_dual_approval
          ? "4-Eyes Dual Approver Quorum"
          : "Supervisor Approval",
        config: {
          approval_groups: [],
          quorum: workflow.require_dual_approval ? 2 : 1,
          stage_order: 1,
          escalation_minutes: 0,
          escalation_group: "",
        },
      },
    },
    {
      id: `${workflow.id}-window`,
      type: "itilNode",
      position: { x: 800, y: 0 },
      data: {
        category: "window",
        blockType: "window_selectable_ttl",
        label: `${workflow.ttl_minutes}m Timed Window`,
        config: {
          default_ttl_minutes: workflow.ttl_minutes || 60,
          max_ttl_minutes: Math.max(workflow.ttl_minutes || 60, 240),
          allow_requester_choice: true,
          soft_freeze_on_anomaly: true,
        },
      },
    },
    {
      id: `${workflow.id}-delivery`,
      type: "itilNode",
      position: { x: 1200, y: 0 },
      data: {
        category: "delivery",
        blockType: "delivery_email_pin",
        label: "Portal Link + 6-Digit PIN",
        config: {
          channels: ["email", "portal_link"],
          require_pin: true,
          embed_pin_in_email: false,
          recipient_source: "vendor_email",
        },
      },
    },
    {
      id: `${workflow.id}-targets`,
      type: "itilNode",
      position: { x: 1600, y: 0 },
      data: {
        category: "target",
        blockType: "target_asset_group",
        label: "Target Equipment Scope",
        config: {
          targets: matchedAssets.map((a) => ({
            asset_id: a.id,
            asset_name: a.name,
            zone: a.zone,
            protocol: a.protocols[0] || "OT",
            access_mode: defaultAccessModeForAsset(a),
          })),
        },
      },
    },
    {
      id: `${workflow.id}-closeout`,
      type: "itilNode",
      position: { x: 2000, y: 0 },
      data: {
        category: "closeout",
        blockType: workflow.break_glass_auto_rotate
          ? "closeout_rotate_creds"
          : "closeout_audit_seal",
        label: workflow.break_glass_auto_rotate
          ? "Auto-Rotate & Seal Audit"
          : "Seal Audit Proof",
        config: {
          terminate_on_expiry: true,
          rotate_credentials: Boolean(workflow.break_glass_auto_rotate),
          auto_close_ticket: false,
          seal_merkle_audit: true,
        },
      },
    },
  ];

  const edges: Edge[] = [];
  for (let i = 0; i < nodes.length - 1; i += 1) {
    edges.push(
      buildItilEdge({
        id: `${workflow.id}-e-${i}`,
        source: nodes[i].id,
        target: nodes[i + 1].id,
      })
    );
  }

  return { nodes: applyItilDagreLayout(nodes, edges, "LR"), edges };
}

export function serializeItilCanvasToWorkflow(
  meta: {
    id: string;
    name: string;
    zone: string;
    chatops_channel?: string;
  },
  nodes: readonly Node<ItilNodeData>[],
  edges: readonly Edge[]
): WorkflowDefinition {
  const intakeNode = nodes.find((n) => n.data.category === "initiation");
  const windowNode = nodes.find((n) => n.data.category === "window");
  const approvalNodes = nodes.filter(
    (n) => n.data.category === "approval" && n.data.blockType !== "condition_criticality" && n.data.blockType !== "approval_escalation"
  );
  const closeoutNode = nodes.find((n) => n.data.category === "closeout");
  const chatopsNode = nodes.find(
    (n) => n.data.category === "notification" && n.data.config.channel === "slack_teams"
  );

  const totalQuorum = approvalNodes.reduce((sum, n) => sum + Number(n.data.config.quorum ?? 1), 0);
  const ttlMinutes = Number(windowNode?.data.config.default_ttl_minutes ?? 60);

  return {
    id: meta.id,
    name: meta.name,
    zone: meta.zone,
    ttl_minutes: Math.max(5, Math.min(1440, ttlMinutes)),
    require_dual_approval: totalQuorum >= 2,
    require_ticket: Boolean(intakeNode?.data.config.require_ticket ?? false),
    require_mfa_step_up: Boolean(intakeNode?.data.config.require_mfa ?? true),
    break_glass_auto_rotate: Boolean(closeoutNode?.data.config.rotate_credentials ?? false),
    chatops_channel: String(
      chatopsNode?.data.config.target || meta.chatops_channel || "#ot-approvals"
    ),
    nodes: nodes.map((n) => ({
      id: n.id,
      type: "itilNode",
      position: { x: Math.round(n.position.x), y: Math.round(n.position.y) },
      data: {
        category: n.data.category,
        blockType: n.data.blockType,
        label: n.data.label,
        description: n.data.description,
        config: n.data.config,
      },
    })),
    edges: edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      ...(e.label ? { label: String(e.label) } : {}),
      ...(e.sourceHandle ? { sourceHandle: e.sourceHandle } : {}),
    })) as WorkflowDefinition["edges"],
  };
}
