"use client";

import React, { memo, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import dagre from "@dagrejs/dagre";
import { Edge, Handle, MarkerType, Node, NodeProps, Position } from "@xyflow/react";
import {
  Bot,
  Clock,
  Database,
  Eye,
  EyeOff,
  Filter,
  FlaskConical,
  GitCompareArrows,
  KeyRound,
  LayoutGrid,
  Network,
  Pause,
  Play,
  Plus,
  Radio,
  Server,
  ShieldAlert,
  Sparkles,
  Square,
  Ticket,
  User,
  X,
} from "lucide-react";
import { AccessOnboardingWizard } from "@/components/AccessOnboardingWizard";
import { AirlockFlowCanvas } from "@/components/shared/AirlockFlowCanvas";
import { AirlockPanel } from "@/components/shared/AirlockPanel";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useDemoOps } from "@/context/DemoOpsContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  AIRLOCK_QUERY_KEYS,
  useActiveSessionsQuery,
  useEmergencyStopSessionMutation,
  useExtendSessionWindowMutation,
  useSoftFreezeSessionMutation,
  useTicketsQuery,
  useUnlockSessionGuardMutation,
  useWhatIfMutation,
} from "@/hooks/useAirlockQueries";
import {
  type ActiveSessionGuardItem,
  applyOnboardingSeedPack,
  type TopologyEdge,
  type TopologyNode,
  TopologyResponse,
} from "@/lib/api";
import { formatCountdown } from "@/lib/workflowStudio";

type FacilityFilterKey =
  | "all"
  | "energy_ems"
  | "electric_coop"
  | "water_wwtp"
  | "manufacturing"
  | "transit";

const FACILITY_FILTERS: readonly { key: FacilityFilterKey; label: string }[] = [
  { key: "all", label: "All" },
  { key: "energy_ems", label: "Energy EMS" },
  { key: "electric_coop", label: "Electric Co-op" },
  { key: "water_wwtp", label: "Water WWTP" },
  { key: "manufacturing", label: "Manufacturing" },
  { key: "transit", label: "Transit" },
];

function classifyNodeFacility(
  node: TopologyNode
): Exclude<FacilityFilterKey, "all"> | null {
  const zone = (node.data.zone || "").toLowerCase();
  const id = node.id.toLowerCase();
  const label = (node.data.label || "").toLowerCase();
  const kind = (node.data.kind || "").toLowerCase();

  // Primary classification by security zone
  if (zone.includes("energy") || zone.includes("ems")) return "energy_ems";
  if (zone.includes("water") || zone.includes("wtp") || zone.includes("wwtp")) {
    return "water_wwtp";
  }
  if (
    zone.includes("grfics") ||
    zone.includes("chem") ||
    zone.includes("mfg") ||
    zone.includes("manufactur")
  ) {
    return "manufacturing";
  }
  if (zone.includes("transit") || zone.includes("rail") || zone.includes("metro")) {
    return "transit";
  }
  if (
    zone.includes("coop") ||
    zone.includes("substation") ||
    zone === "ot-scada" ||
    zone === "ot-dmz" ||
    zone === "ot-l1-sis" ||
    zone === "ot-historian"
  ) {
    return "electric_coop";
  }

  // Shared identities/roles stay neutral so they appear for whichever facility they access
  if (kind === "user" || kind === "agent" || kind === "role") {
    return null;
  }

  // Secondary classification by node ID / display label for assets, gateways, JIT, accounts
  const text = `${id} ${label}`;
  if (text.includes("energy") || text.includes("ems")) return "energy_ems";
  if (
    text.includes("water") ||
    text.includes("wtp") ||
    text.includes("wwtp") ||
    text.includes("clearwell") ||
    text.includes("chlorine") ||
    text.includes("bacnet")
  ) {
    return "water_wwtp";
  }
  if (
    text.includes("grfics") ||
    text.includes("chem") ||
    text.includes("reactor") ||
    text.includes("mfg") ||
    text.includes("manufactur")
  ) {
    return "manufacturing";
  }
  if (
    text.includes("transit") ||
    text.includes("rail") ||
    text.includes("metro") ||
    text.includes("ocpp") ||
    text.includes("citrine") ||
    text.includes("bus depot")
  ) {
    return "transit";
  }
  if (
    text.includes("coop") ||
    text.includes("ast-lab-") ||
    text.includes("rtac") ||
    text.includes("sel-451") ||
    text.includes("feeder") ||
    text.includes("substation") ||
    text.includes("ot-airgap") ||
    text.includes("scada-win")
  ) {
    return "electric_coop";
  }

  return null;
}

function applySpacedMapLayout<T extends Record<string, unknown>>(
  nodes: Node<T>[],
  edges: Edge[],
  direction: "LR" | "TB" = "LR",
  dense = false
): Node<T>[] {
  if (nodes.length === 0) return [];
  const graph = new dagre.graphlib.Graph();
  graph.setDefaultEdgeLabel(() => ({}));
  graph.setGraph({
    rankdir: direction,
    nodesep: dense ? 56 : 70,
    ranksep: dense ? 160 : 190,
    edgesep: 28,
    marginx: 24,
    marginy: 24,
  });

  const nodeWidth = 268;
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

interface AccessPathsPreviewProps {
  topology: TopologyResponse | null;
  selectedNodeId: string | null;
  onSelectNode: (nodeId: string | null) => void;
}

interface AirlockNodeData extends Record<string, unknown> {
  label: string;
  kind: string;
  zone: string;
  risk: number;
  protocol?: string;
  auth_mode?: string;
  highlighted?: boolean;
  dimmed?: boolean;
  liveStatus?: "open" | "paused" | "closed";
  liveCountdown?: string;
  liveTicketRef?: string;
  liveOperator?: string;
}

const KIND_BORDER: Record<string, string> = {
  user: "#0EA5E9",
  agent: "#8B5CF6",
  role: "#F59E0B",
  jit: "#10B981",
  gateway: "#E05A10",
  asset: "#64748B",
};

function renderKindIcon(kind: string) {
  switch (kind) {
    case "user":
      return <User className="size-3.5 text-sky-500" />;
    case "agent":
      return <Bot className="size-3.5 text-violet-500" />;
    case "role":
    case "jit":
      return <KeyRound className="size-3.5 text-amber-500" />;
    case "gateway":
      return <Server className="size-3.5 text-dutchOrange" />;
    default:
      return <Database className="size-3.5 text-secondary" />;
  }
}

const AirlockNode = memo(
  ({ data }: NodeProps<Node<AirlockNodeData>>) => {
    const isLiveOpen = data.liveStatus === "open";
    const isLivePaused = data.liveStatus === "paused";
    const borderColor = isLivePaused
      ? "#F59E0B"
      : isLiveOpen
        ? "#10B981"
        : KIND_BORDER[data.kind] || "var(--border-hairline)";

    return (
      <div
        style={{
          borderColor: data.highlighted ? "#E05A10" : borderColor,
          opacity: data.dimmed ? 0.35 : 1,
        }}
        className={`flex w-[256px] flex-col gap-1.5 rounded-xl border-2 bg-surface px-3 py-2.5 text-left shadow-card transition-all ${
          isLiveOpen
            ? "ring-2 ring-emerald-500/35"
            : isLivePaused
              ? "ring-2 ring-amber-500/40"
              : data.highlighted
                ? "ring-2 ring-dutchOrange/40"
                : ""
        }`}
      >
        <Handle type="target" position={Position.Left} className="!size-2.5 !bg-dutchOrange" />
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 text-xs font-semibold text-primary">
            {renderKindIcon(data.kind)}
            <span className="truncate">{data.label}</span>
          </div>
          {isLiveOpen ? (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
              <span className="size-1.5 animate-pulse rounded-full bg-emerald-500" />
              OPEN {data.liveCountdown}
            </span>
          ) : isLivePaused ? (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-600 dark:text-amber-400">
              PAUSED
            </span>
          ) : (
            <span className="shrink-0 whitespace-nowrap rounded bg-subtle px-1.5 py-0.5 font-mono text-[9px] text-muted">
              {data.zone}
            </span>
          )}
        </div>

        {(isLiveOpen || isLivePaused) && (
          <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
            {data.liveOperator && (
              <span className="truncate font-medium text-primary">{data.liveOperator}</span>
            )}
            {data.liveTicketRef && (
              <span className="rounded bg-infoSoft px-1.5 py-0.5 font-mono font-semibold text-info">
                {data.liveTicketRef}
              </span>
            )}
          </div>
        )}

        {(data.protocol || data.auth_mode) && (
          <div className="flex flex-wrap gap-1">
            {data.protocol && (
              <span className="rounded border border-hairline bg-subtle px-1.5 py-0.5 text-[10px] text-secondary">
                {data.protocol}
              </span>
            )}
            {data.auth_mode && (
              <span className="rounded border border-hairline bg-subtle px-1.5 py-0.5 text-[10px] text-muted">
                {data.auth_mode}
              </span>
            )}
          </div>
        )}
        <Handle type="source" position={Position.Right} className="!size-2.5 !bg-dutchOrange" />
      </div>
    );
  }
);
AirlockNode.displayName = "AirlockNode";

const NODE_TYPES = { airlock: AirlockNode };

function remainingSec(session: ActiveSessionGuardItem, nowMs: number): number {
  if (session.expires_at) {
    const parsed = Date.parse(session.expires_at);
    if (!Number.isNaN(parsed)) return Math.max(0, Math.round((parsed - nowMs) / 1000));
  }
  return Math.max(0, session.remaining_seconds ?? 1800);
}

export function AccessPathsPreview({
  topology,
  selectedNodeId,
  onSelectNode,
}: AccessPathsPreviewProps) {
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const { openAddEquipmentDrawer, openGrantDrawer } = useDemoOps();

  const activeSessionsQuery = useActiveSessionsQuery();
  const ticketsQuery = useTicketsQuery("all");
  const softFreeze = useSoftFreezeSessionMutation();
  const unlockGuard = useUnlockSessionGuardMutation();
  const extendWindow = useExtendSessionWindowMutation();
  const emergencyStop = useEmergencyStopSessionMutation();
  const whatIfMutation = useWhatIfMutation();

  const [useDagre, setUseDagre] = useState(true);
  const [facilityFilter, setFacilityFilter] = useState<FacilityFilterKey>("all");
  const [showOpenOnly, setShowOpenOnly] = useState(false);
  const [compactLabelsOverride, setCompactLabelsOverride] = useState<boolean | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [seedPending, setSeedPending] = useState(false);
  const [seedNotice, setSeedNotice] = useState<string | null>(null);
  const [seedError, setSeedError] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    nodeId: string;
    label: string;
    x: number;
    y: number;
  } | null>(null);
  const [wizardState, setWizardState] = useState<{
    nodeId: string;
    initialStep?: number;
    autoRunTest?: boolean;
  } | null>(null);

  const activeSessions = useMemo(() => activeSessionsQuery.data ?? [], [activeSessionsQuery.data]);
  const tickets = useMemo(() => ticketsQuery.data ?? [], [ticketsQuery.data]);

  useEffect(() => {
    if (activeSessions.length === 0) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [activeSessions.length]);

  const sessionByAssetId = useMemo(() => {
    const map = new Map<string, ActiveSessionGuardItem>();
    for (const s of activeSessions) {
      if (s.asset_id) map.set(s.asset_id, s);
    }
    return map;
  }, [activeSessions]);

  const openTicketByAssetId = useMemo(() => {
    const map = new Map<string, string>();
    for (const tk of tickets) {
      if (tk.asset_id && tk.status !== "closed" && !map.has(tk.asset_id)) {
        map.set(tk.asset_id, tk.ticket_ref);
      }
    }
    return map;
  }, [tickets]);

  const facilityAssetCounts = useMemo(() => {
    const counts: Record<FacilityFilterKey, number> = {
      all: 0,
      energy_ems: 0,
      electric_coop: 0,
      water_wwtp: 0,
      manufacturing: 0,
      transit: 0,
    };
    if (!topology) return counts;
    counts.all = topology.nodes.filter((n) => n.data.kind === "asset").length || topology.nodes.length;
    for (const node of topology.nodes) {
      if (node.data.kind !== "asset") continue;
      const facility = classifyNodeFacility(node);
      if (facility) counts[facility] += 1;
    }
    return counts;
  }, [topology]);

  const filteredTopology = useMemo<{
    nodes: TopologyNode[];
    edges: TopologyEdge[];
  }>(() => {
    if (!topology) return { nodes: [], edges: [] };

    let nodes = topology.nodes;
    let edges = topology.edges;

    if (facilityFilter !== "all") {
      const seedIds = new Set<string>();
      const otherFacilityIds = new Set<string>();
      for (const node of nodes) {
        const fac = classifyNodeFacility(node);
        if (fac === facilityFilter) seedIds.add(node.id);
        else if (fac !== null) otherFacilityIds.add(node.id);
      }

      const kept = new Set<string>(seedIds);
      // Include upstream identities, roles, JIT gates, accounts, and gateways reaching this facility
      let changed = true;
      while (changed) {
        changed = false;
        for (const edge of edges) {
          if (kept.has(edge.target) && !kept.has(edge.source) && !otherFacilityIds.has(edge.source)) {
            kept.add(edge.source);
            changed = true;
          }
        }
      }
      // Include downstream targets reachable from this facility's gateways/JIT nodes
      changed = true;
      while (changed) {
        changed = false;
        for (const edge of edges) {
          if (
            seedIds.has(edge.source) &&
            !kept.has(edge.target) &&
            !otherFacilityIds.has(edge.target)
          ) {
            kept.add(edge.target);
            changed = true;
          }
        }
      }

      nodes = nodes.filter((n) => kept.has(n.id));
      edges = edges.filter((e) => kept.has(e.source) && kept.has(e.target));
    }

    if (showOpenOnly) {
      const openSeeds = new Set<string>();
      for (const node of nodes) {
        if (sessionByAssetId.has(node.id)) {
          openSeeds.add(node.id);
        }
      }
      for (const edge of edges) {
        if (sessionByAssetId.has(edge.target)) {
          openSeeds.add(edge.target);
          openSeeds.add(edge.source);
        }
      }

      const openKept = new Set<string>(openSeeds);
      let changed = true;
      while (changed) {
        changed = false;
        for (const edge of edges) {
          if (openKept.has(edge.target) && !openKept.has(edge.source)) {
            openKept.add(edge.source);
            changed = true;
          }
        }
      }

      nodes = nodes.filter((n) => openKept.has(n.id));
      edges = edges.filter((e) => openKept.has(e.source) && openKept.has(e.target));
    }

    return { nodes, edges };
  }, [topology, facilityFilter, showOpenOnly, sessionByAssetId]);

  const isDenseGraph = filteredTopology.edges.length > 20;
  const hideNonLiveEdgeLabels = compactLabelsOverride ?? isDenseGraph;

  const connectedSet = useMemo(() => {
    if (!selectedNodeId || filteredTopology.nodes.length === 0) return null;
    if (!filteredTopology.nodes.some((n) => n.id === selectedNodeId)) return null;
    const ids = new Set<string>([selectedNodeId]);
    const forward = new Set<string>([selectedNodeId]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const edge of filteredTopology.edges) {
        if (forward.has(edge.source) && !forward.has(edge.target)) {
          forward.add(edge.target);
          ids.add(edge.target);
          changed = true;
        }
      }
    }
    const backward = new Set<string>([selectedNodeId]);
    changed = true;
    while (changed) {
      changed = false;
      for (const edge of filteredTopology.edges) {
        if (backward.has(edge.target) && !backward.has(edge.source)) {
          backward.add(edge.source);
          ids.add(edge.source);
          changed = true;
        }
      }
    }
    return ids;
  }, [filteredTopology, selectedNodeId]);

  const flowEdges: Edge[] = useMemo(() => {
    return filteredTopology.edges.map((edge) => {
      const targetLive = sessionByAssetId.get(edge.target);
      const active = connectedSet
        ? connectedSet.has(edge.source) && connectedSet.has(edge.target)
        : true;
      const stroke = targetLive
        ? targetLive.frozen
          ? "#F59E0B"
          : "#10B981"
        : active
          ? "#E05A10"
          : "var(--border-hairline)";
      const label = targetLive
        ? targetLive.frozen
          ? "PAUSED SAFELY"
          : "OPEN ACCESS"
        : hideNonLiveEdgeLabels
          ? undefined
          : edge.label;

      return {
        id: edge.id,
        source: edge.source,
        target: edge.target,
        type: "smoothstep",
        label,
        animated: Boolean(targetLive) || (edge.animated && active),
        markerEnd: {
          type: MarkerType.ArrowClosed,
          width: 16,
          height: 16,
          color: stroke,
        },
        style: {
          stroke,
          strokeWidth: targetLive ? 3 : active ? (hideNonLiveEdgeLabels ? 1.5 : 2) : 1,
          opacity: targetLive ? 1 : active ? (hideNonLiveEdgeLabels ? 0.72 : 1) : 0.25,
        },
        labelStyle: {
          fill: targetLive ? stroke : active ? "var(--text-primary)" : "var(--text-muted)",
          fontSize: 10,
          fontWeight: targetLive || active ? 600 : 400,
        },
        labelBgPadding: [6, 3] as [number, number],
        labelBgBorderRadius: 6,
        labelBgStyle: {
          fill: "var(--bg-surface)",
          fillOpacity: 0.94,
          stroke: targetLive ? stroke : "var(--border-hairline)",
          strokeWidth: 1,
        },
      };
    });
  }, [filteredTopology.edges, connectedSet, sessionByAssetId, hideNonLiveEdgeLabels]);

  const flowNodes: Node<AirlockNodeData>[] = useMemo(() => {
    const base = filteredTopology.nodes.map((node) => {
      const liveSession = sessionByAssetId.get(node.id);
      return {
        id: node.id,
        type: "airlock",
        position: node.position,
        data: {
          ...node.data,
          highlighted: connectedSet ? connectedSet.has(node.id) : false,
          dimmed: connectedSet ? !connectedSet.has(node.id) : false,
          liveStatus: liveSession
            ? ((liveSession.frozen ? "paused" : "open") as "open" | "paused")
            : ("closed" as const),
          liveCountdown: liveSession
            ? formatCountdown(remainingSec(liveSession, nowMs))
            : undefined,
          liveTicketRef: liveSession
            ? liveSession.ticket_ref || openTicketByAssetId.get(node.id)
            : undefined,
          liveOperator: liveSession?.operator,
        },
      };
    });
    return useDagre ? applySpacedMapLayout(base, flowEdges, "LR", isDenseGraph) : base;
  }, [
    filteredTopology.nodes,
    connectedSet,
    flowEdges,
    useDagre,
    isDenseGraph,
    sessionByAssetId,
    nowMs,
    openTicketByAssetId,
  ]);

  const selectedSession =
    (selectedNodeId ? sessionByAssetId.get(selectedNodeId) : null) ??
    activeSessions[0] ??
    null;

  const handleNodeClick = (_: React.MouseEvent, node: Node) => {
    setContextMenu(null);
    onSelectNode(node.id === selectedNodeId ? null : node.id);
  };

  const handleNodeContextMenu = (event: React.MouseEvent, node: Node) => {
    event.preventDefault();
    onSelectNode(node.id);
    const data = node.data as AirlockNodeData;
    setContextMenu({
      nodeId: node.id,
      label: data?.label || node.id,
      x: Math.min(
        event.clientX,
        typeof window !== "undefined" ? window.innerWidth - 260 : event.clientX
      ),
      y: Math.min(
        event.clientY,
        typeof window !== "undefined" ? window.innerHeight - 220 : event.clientY
      ),
    });
  };

  const handleLoadGrficsPack = async () => {
    setSeedPending(true);
    setSeedError(null);
    setSeedNotice(null);
    try {
      const res = await applyOnboardingSeedPack("grfics_chemical_plant");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.topology }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.assets }),
      ]);
      setSeedNotice(
        `GRFICSv3 Chemical Plant wired (${res.assets_created.length} assets, ${res.blueprint_ids.length} blueprints).`
      );
    } catch (err) {
      setSeedError(err instanceof Error ? err.message : "Failed to load GRFICSv3 pack.");
    } finally {
      setSeedPending(false);
    }
  };

  const handleControl = async (
    action: "pause" | "resume" | "extend" | "close",
    session: ActiveSessionGuardItem
  ) => {
    setSeedNotice(null);
    setSeedError(null);
    try {
      if (action === "pause") {
        await softFreeze.mutateAsync({
          sessionId: session.session_id,
          reason: "Paused safely from Live Access Map",
        });
        setSeedNotice(`Paused access safely on ${session.asset_name || session.asset_id}.`);
      } else if (action === "resume") {
        await unlockGuard.mutateAsync(session.session_id);
        setSeedNotice(`Resumed supervised access on ${session.asset_name || session.asset_id}.`);
      } else if (action === "extend") {
        await extendWindow.mutateAsync({ sessionId: session.session_id, extraMinutes: 15 });
        setSeedNotice(`Extended access window by +15 min on ${session.asset_name || session.asset_id}.`);
      } else {
        await emergencyStop.mutateAsync({
          sessionId: session.session_id,
          confirm_ot_kill: true,
          reason: "Closed immediately from Live Access Map",
        });
        setSeedNotice(`Closed access window on ${session.asset_name || session.asset_id}.`);
      }
    } catch (err) {
      setSeedError(err instanceof Error ? err.message : "Unable to update active session.");
    }
  };

  const badges = topology ? (
    <div className="flex flex-wrap items-center gap-1.5">
      <Badge variant={activeSessions.length > 0 ? "success" : "default"}>
        {activeSessions.length > 0 ? `${activeSessions.length} OPEN NOW` : "All Airlocks Closed"}
      </Badge>
      <Badge variant="default">Standing: {topology.summary.standing_edges}</Badge>
      <Badge variant="info">JIT Paths: {topology.summary.jit_edges}</Badge>
    </div>
  ) : null;

  const toolbarExtra = (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => openAddEquipmentDrawer()}
      >
        <Plus className="size-3.5 text-dutchOrange" data-icon="inline-start" />
        Add Equipment
      </Button>
      <Button
        type="button"
        size="sm"
        onClick={() =>
          openGrantDrawer(selectedNodeId ? { assetId: selectedNodeId } : undefined)
        }
      >
        <KeyRound className="size-3.5" data-icon="inline-start" />
        Grant Vendor Access
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setUseDagre((prev) => !prev)}
      >
        <LayoutGrid className="size-3.5" data-icon="inline-start" />
        {useDagre ? "Dagre LR" : "Tiered"}
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={whatIfMutation.isPending}
        onClick={() =>
          whatIfMutation.mutate({
            add_edges: [["usr:elena", "gw:eu-bastion", "whatif-jit-review"]],
          })
        }
      >
        <GitCompareArrows className="size-3.5" data-icon="inline-start" />
        What-If
      </Button>
      {selectedNodeId && (
        <Button type="button" variant="outline" size="sm" onClick={() => onSelectNode(null)}>
          <X className="size-3.5" data-icon="inline-start" />
          Clear
        </Button>
      )}
    </>
  );

  return (
    <AirlockPanel
      icon={<Network className="size-4 text-dutchOrange" />}
      title="Live Open-Access Facility Map"
      description="See which equipment paths are currently OPEN, live countdown timeouts, matched Work Tickets, and pause or close access directly from the map."
      badges={badges}
      toolbarExtra={toolbarExtra}
    >
      {whatIfMutation.data && (
        <Alert variant="info">
          <AlertDescription>
            What-If Simulation: edges {whatIfMutation.data.before_edge_count} →{" "}
            {whatIfMutation.data.after_edge_count} · standing delta{" "}
            {whatIfMutation.data.standing_delta}
          </AlertDescription>
        </Alert>
      )}
      {seedNotice && (
        <Alert variant="info">
          <AlertDescription>{seedNotice}</AlertDescription>
        </Alert>
      )}
      {seedError && (
        <Alert variant="destructive">
          <AlertDescription>{seedError}</AlertDescription>
        </Alert>
      )}

      {/* Live Open Access Control Banner when any window is active */}
      {selectedSession && (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 text-xs ${
            selectedSession.frozen
              ? "border-amber-500/50 bg-amber-500/10"
              : "border-emerald-500/50 bg-emerald-500/10"
          }`}
        >
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
            <Badge variant={selectedSession.frozen ? "warning" : "success"}>
              {selectedSession.frozen ? "PAUSED SAFELY" : "ACCESS OPEN"}
            </Badge>
            <span className="font-semibold text-primary">
              {selectedSession.asset_name || selectedSession.asset_id}
            </span>
            <span className="text-secondary">
              User: <strong className="text-primary">{selectedSession.operator}</strong>
            </span>
            <span className="inline-flex items-center gap-1 rounded bg-surface px-2 py-0.5 font-mono font-semibold text-primary">
              <Clock className="size-3 text-dutchOrange" />
              {formatCountdown(remainingSec(selectedSession, nowMs))}
            </span>
            {selectedSession.ticket_ref || openTicketByAssetId.get(selectedSession.asset_id) ? (
              <Badge variant="info" className="font-mono">
                <Ticket className="mr-1 size-3" />
                {selectedSession.ticket_ref || openTicketByAssetId.get(selectedSession.asset_id)}
              </Badge>
            ) : (
              <Badge variant="warning">No Work Ticket Linked</Badge>
            )}
            {selectedSession.activity_ticker && selectedSession.activity_ticker.length > 0 && (
              <span className="truncate text-secondary">
                Latest:{" "}
                <strong className="text-primary">
                  {selectedSession.activity_ticker[selectedSession.activity_ticker.length - 1].summary}
                </strong>
              </span>
            )}
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 cursor-pointer text-xs"
              onClick={() =>
                void handleControl(selectedSession.frozen ? "resume" : "pause", selectedSession)
              }
            >
              {selectedSession.frozen ? (
                <>
                  <Play className="mr-1 size-3" /> Resume
                </>
              ) : (
                <>
                  <Pause className="mr-1 size-3" /> Pause Safely
                </>
              )}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 cursor-pointer text-xs"
              onClick={() => void handleControl("extend", selectedSession)}
            >
              +15 Min
            </Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              className="h-7 cursor-pointer text-xs"
              onClick={() => void handleControl("close", selectedSession)}
            >
              <Square className="mr-1 size-3" /> Close Access
            </Button>
          </div>
        </div>
      )}

      {/* Facility / Lab Filter Pills + Open Access & Compact Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-hairline bg-subtle/50 px-3 py-2">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Facility and lab filters">
          <span className="mr-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-muted">
            <Filter className="size-3" />
            Facility:
          </span>
          {FACILITY_FILTERS.map((fac) => {
            const active = facilityFilter === fac.key;
            const count = facilityAssetCounts[fac.key];
            return (
              <button
                key={fac.key}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setFacilityFilter(fac.key);
                  setCompactLabelsOverride(null);
                  onSelectNode(null);
                }}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  active
                    ? "border-dutchOrange bg-dutchOrange/15 text-dutchOrange"
                    : "border-hairline bg-surface text-secondary hover:border-dutchOrange/40 hover:text-primary"
                }`}
              >
                <span>{fac.label}</span>
                {count > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.2 font-mono text-[10px] ${
                      active ? "bg-dutchOrange/20 text-dutchOrange" : "bg-subtle text-muted"
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={showOpenOnly}
            onClick={() => setShowOpenOnly((prev) => !prev)}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors ${
              showOpenOnly
                ? "border-emerald-500 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                : "border-hairline bg-surface text-primary hover:border-emerald-500/50"
            }`}
          >
            <Radio
              className={`size-3 ${
                activeSessions.length > 0 ? "animate-pulse text-emerald-500" : "text-muted"
              }`}
            />
            <span>Show Open Access Only</span>
            <span
              className={`rounded-full px-1.5 font-mono text-[10px] ${
                showOpenOnly
                  ? "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300"
                  : "bg-subtle text-muted"
              }`}
            >
              {activeSessions.length}
            </span>
          </button>

          {(isDenseGraph || compactLabelsOverride !== null) && (
            <button
              type="button"
              aria-pressed={hideNonLiveEdgeLabels}
              onClick={() => setCompactLabelsOverride(!hideNonLiveEdgeLabels)}
              title="Keep OPEN/PAUSED labels visible while hiding routine edge labels on dense topologies"
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                hideNonLiveEdgeLabels
                  ? "border-dutchOrange/60 bg-dutchOrange/10 text-dutchOrange"
                  : "border-hairline bg-surface text-secondary hover:text-primary"
              }`}
            >
              {hideNonLiveEdgeLabels ? (
                <EyeOff className="size-3" />
              ) : (
                <Eye className="size-3" />
              )}
              <span>Hide Edge Labels / Compact</span>
            </button>
          )}

          <span className="font-mono text-[10px] text-muted">
            {flowNodes.length} nodes · {flowEdges.length} paths
          </span>
        </div>
      </div>

      <AirlockFlowCanvas
        nodes={flowNodes}
        edges={flowEdges}
        nodeTypes={NODE_TYPES}
        onNodeClick={handleNodeClick}
        onNodeContextMenu={handleNodeContextMenu}
        onPaneClick={() => setContextMenu(null)}
        heightClassName="h-[520px]"
        fitViewKey={`${facilityFilter}-${showOpenOnly}-${useDagre}-${flowNodes.length}-${flowEdges.length}`}
        emptyState={
          <div className="max-w-sm rounded-xl border border-hairline bg-surface p-5 text-center shadow-card">
            <div className="text-sm font-semibold text-primary">
              {showOpenOnly
                ? "All Airlocks Currently Closed"
                : "No Nodes Match This Facility Filter"}
            </div>
            <p className="mt-1 text-xs text-secondary">
              {showOpenOnly
                ? "Zero standing access is enforced. Grant a timed vendor pass or show all paths to inspect facility routes."
                : "Switch to All facilities or activate this sector's virtual lab to inspect its access paths."}
            </p>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              {showOpenOnly && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => openGrantDrawer()}
                  className="h-7 cursor-pointer text-xs"
                >
                  <KeyRound className="mr-1 size-3" />
                  Grant Vendor Access
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setShowOpenOnly(false);
                  setFacilityFilter("all");
                }}
                className="h-7 cursor-pointer text-xs"
              >
                Show All Paths
              </Button>
            </div>
          </div>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
        <span>
          <strong>Right-click</strong> any equipment node to run the 6-Gate Live Access Readiness
          Wizard, or switch to{" "}
          <Link href="/workflows" className="font-medium text-dutchOrange hover:underline">
            Visual Flow Designer
          </Link>{" "}
          to drag-and-drop gates.
        </span>
        <button
          type="button"
          disabled={seedPending}
          onClick={() => void handleLoadGrficsPack()}
          className="inline-flex cursor-pointer items-center gap-1 text-secondary hover:text-primary"
        >
          <FlaskConical className="size-3 text-emerald-500" />
          {seedPending ? "Seeding..." : "Sync GRFICSv3 Plant Nodes"}
        </button>
      </div>

      {contextMenu && (
        <div
          style={{ left: contextMenu.x, top: contextMenu.y }}
          className="fixed z-40 w-64 rounded-xl border border-hairline bg-surface p-1.5 shadow-dropdown"
          role="menu"
        >
          <div className="border-b border-hairline px-2.5 py-1.5 text-[11px] font-semibold text-primary">
            {contextMenu.label}
          </div>
          <button
            type="button"
            className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-primary hover:bg-subtle"
            onClick={() => {
              const id = contextMenu.nodeId;
              setContextMenu(null);
              openGrantDrawer({ assetId: id });
            }}
          >
            <KeyRound className="size-3.5 text-dutchOrange" />
            Grant Timed Vendor Pass
          </button>
          <button
            type="button"
            className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-primary hover:bg-subtle"
            onClick={() => {
              const id = contextMenu.nodeId;
              setContextMenu(null);
              setWizardState({ nodeId: id, initialStep: 1, autoRunTest: false });
            }}
          >
            <Sparkles className="size-3.5 text-dutchOrange" />
            AI Access Onboarding Wizard
          </button>
          <button
            type="button"
            className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-primary hover:bg-subtle"
            onClick={() => {
              const id = contextMenu.nodeId;
              setContextMenu(null);
              setWizardState({ nodeId: id, initialStep: 5, autoRunTest: true });
            }}
          >
            <FlaskConical className="size-3.5 text-emerald-500" />
            Test Access Path (6 Live Gates)
          </button>
        </div>
      )}

      {wizardState && (
        <AccessOnboardingWizard
          nodeId={wizardState.nodeId}
          initialStep={wizardState.initialStep}
          autoRunTest={wizardState.autoRunTest}
          onClose={() => setWizardState(null)}
        />
      )}

      {topology && topology.choke_points.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="flex items-center gap-1.5 text-xs font-medium text-secondary">
            <ShieldAlert className="size-3.5 text-dutchOrange" />
            {t("chokeTitle")}:
          </span>
          {topology.choke_points.map((cp) => (
            <button
              key={cp.id}
              type="button"
              onClick={() => onSelectNode(cp.id === selectedNodeId ? null : cp.id)}
            >
              <Badge variant={selectedNodeId === cp.id ? "danger" : "accent"}>
                {cp.label} · {cp.centrality.toFixed(2)}
              </Badge>
            </button>
          ))}
        </div>
      )}
    </AirlockPanel>
  );
}
