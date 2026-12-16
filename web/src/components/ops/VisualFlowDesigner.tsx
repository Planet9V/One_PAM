"use client";

import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  addEdge,
  applyNodeChanges,
  Background,
  Connection,
  Controls,
  type DefaultEdgeOptions,
  Edge,
  Handle,
  MarkerType,
  MiniMap,
  Node,
  type NodeChange,
  NodeProps,
  Position,
  ReactFlow,
  useEdgesState,
  useNodesState,
} from "@xyflow/react";
import {
  Clock,
  GripVertical,
  KeyRound,
  LayoutGrid,
  Network,
  Play,
  Plus,
  Save,
  Server,
  ShieldCheck,
  Sparkles,
  Ticket,
  Trash2,
  User,
  UserCheck,
} from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/context/AuthContext";
import { useDemoOps } from "@/context/DemoOpsContext";
import { useTheme } from "@/context/ThemeContext";
import {
  useAssetsQuery,
  useAssetsReachabilityQuery,
  useSubmitJitMutation,
  useTicketsQuery,
  useUpsertWorkflowMutation,
  useWorkflowsQuery,
} from "@/hooks/useAirlockQueries";
import type { AssetItem } from "@/lib/api";
import {
  type FourStageWorkflowDraft,
  friendlySiteName,
  simulateWorkflowSteps,
  WORKFLOW_TEMPLATES,
  workflowToFourStageDraft,
} from "@/lib/workflowStudio";
import {
  applyFlowDesignerLayout,
  buildDefaultCanvasNodesAndEdges,
  buildStyledFlowEdge,
  FLOW_PALETTE_BLOCKS,
  type FlowBlockKind,
  type FlowGateNodeData,
  hydrateFlowCanvasFromWorkflow,
  pickZoneCompatibleAsset,
  reconcileDraftFromCanvasNodes,
  serializeFlowCanvasToWorkflow,
} from "@/components/ops/visualFlowModel";

const DESIGNER_DEFAULT_EDGE_OPTIONS: DefaultEdgeOptions = {
  type: "smoothstep",
  markerEnd: {
    type: MarkerType.ArrowClosed,
    width: 16,
    height: 16,
    color: "#E05A10",
  },
  labelBgPadding: [6, 3],
  labelBgBorderRadius: 6,
};

const KIND_ACCENT: Record<FlowBlockKind, { border: string; badge: string; icon: React.ReactNode }> = {
  identity: {
    border: "border-sky-500/60",
    badge: "bg-sky-500/15 text-sky-600 dark:text-sky-400",
    icon: <User className="size-3.5 text-sky-500" />,
  },
  entry: {
    border: "border-dutchOrange/70",
    badge: "bg-dutchOrange/15 text-dutchOrange",
    icon: <Ticket className="size-3.5 text-dutchOrange" />,
  },
  approvals: {
    border: "border-amber-500/70",
    badge: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
    icon: <UserCheck className="size-3.5 text-amber-500" />,
  },
  guardrail: {
    border: "border-violet-500/70",
    badge: "bg-violet-500/15 text-violet-600 dark:text-violet-400",
    icon: <ShieldCheck className="size-3.5 text-violet-500" />,
  },
  session: {
    border: "border-emerald-500/70",
    badge: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
    icon: <Clock className="size-3.5 text-emerald-500" />,
  },
  equipment: {
    border: "border-rose-500/70",
    badge: "bg-rose-500/15 text-rose-600 dark:text-rose-400",
    icon: <Server className="size-3.5 text-rose-500" />,
  },
  exit: {
    border: "border-teal-500/70",
    badge: "bg-teal-500/15 text-teal-600 dark:text-teal-400",
    icon: <KeyRound className="size-3.5 text-teal-500" />,
  },
};

const FlowGateNode = memo(({ data, selected }: NodeProps<Node<FlowGateNodeData>>) => {
  const style = KIND_ACCENT[data.kind] ?? KIND_ACCENT.entry;
  return (
    <div
      className={`w-[235px] rounded-xl border-2 bg-surface px-3.5 py-2.5 text-left shadow-card transition-all ${
        selected ? "border-dutchOrange ring-2 ring-dutchOrange/35" : style.border
      }`}
    >
      <Handle type="target" position={Position.Left} className="!size-2.5 !bg-dutchOrange" />
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-primary">
          {style.icon}
          <span className="truncate">{data.label}</span>
        </div>
        {data.badge && (
          <span className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${style.badge}`}>
            {data.badge}
          </span>
        )}
      </div>
      {data.subtitle && (
        <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-secondary">{data.subtitle}</p>
      )}
      {data.zone && (
        <div className="mt-1.5 font-mono text-[10px] text-muted">{friendlySiteName(data.zone)}</div>
      )}
      <Handle type="source" position={Position.Right} className="!size-2.5 !bg-dutchOrange" />
    </div>
  );
});
FlowGateNode.displayName = "FlowGateNode";

const NODE_TYPES = { flowGate: FlowGateNode };

const DEFAULT_DRAFT: FourStageWorkflowDraft = {
  id: "wf-ot-4eyes",
  name: "OT Maintenance 4-Eyes",
  zone: "ot-scada",
  require_ticket: true,
  require_mfa_step_up: true,
  require_dual_approval: true,
  chatops_channel: "#ot-approvals",
  ttl_minutes: 45,
  break_glass_auto_rotate: true,
};

export function VisualFlowDesigner() {
  const { principal } = useAuth();
  const { theme } = useTheme();
  const { openAddEquipmentDrawer, openGrantDrawer } = useDemoOps();

  const workflowsQuery = useWorkflowsQuery();
  const assetsQuery = useAssetsQuery();
  const reachQuery = useAssetsReachabilityQuery();
  const ticketsQuery = useTicketsQuery("open");
  const upsertWorkflow = useUpsertWorkflowMutation();
  const submitJit = useSubmitJitMutation();

  const workflows = useMemo(() => workflowsQuery.data ?? [], [workflowsQuery.data]);
  const assets = useMemo(() => assetsQuery.data ?? [], [assetsQuery.data]);
  const reachMap = reachQuery.data ?? {};
  const openTickets = useMemo(() => ticketsQuery.data ?? [], [ticketsQuery.data]);

  const [selectedWfId, setSelectedWfId] = useState<string>("");
  const [draft, setDraft] = useState<FourStageWorkflowDraft>(DEFAULT_DRAFT);
  const initialCanvas = useMemo(() => buildDefaultCanvasNodesAndEdges(DEFAULT_DRAFT), []);
  const [nodes, setNodes, onNodesChange] = useNodesState<Node<FlowGateNodeData>>(
    initialCanvas.nodes
  );
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(initialCanvas.edges);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [equipFilter, setEquipFilter] = useState("");
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [testAssetId, setTestAssetId] = useState("");
  const [testTicketRef, setTestTicketRef] = useState("");
  const initializedRef = useRef(false);
  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const nodesRef = useRef<Node<FlowGateNodeData>[]>(initialCanvas.nodes);

  useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);

  const reachableIds = useMemo(
    () =>
      new Set(
        Object.entries(reachMap)
          .filter(([, status]) => status?.reachable === true)
          .map(([id]) => id)
      ),
    [reachMap]
  );

  const recommendedTestAsset = useMemo(
    () => pickZoneCompatibleAsset(assets, draft.zone, nodes, reachableIds),
    [assets, draft.zone, nodes, reachableIds]
  );

  useEffect(() => {
    if (!recommendedTestAsset) return;
    const current = assets.find((a) => a.id === testAssetId);
    const zoneLower = draft.zone.trim().toLowerCase();
    const currentMatchesZone =
      current !== undefined && current.zone.trim().toLowerCase() === zoneLower;
    const recommendedMatchesZone =
      recommendedTestAsset.zone.trim().toLowerCase() === zoneLower;

    if (!current || (!currentMatchesZone && recommendedMatchesZone)) {
      setTestAssetId(recommendedTestAsset.id);
    }
  }, [assets, draft.zone, recommendedTestAsset, testAssetId]);

  useEffect(() => {
    if (initializedRef.current || workflows.length === 0) return;
    initializedRef.current = true;
    const first = workflows[0];
    setSelectedWfId(first.id);
    setDraft(workflowToFourStageDraft(first));
    const hydrated = hydrateFlowCanvasFromWorkflow(first);
    nodesRef.current = hydrated.nodes;
    setNodes(hydrated.nodes);
    setEdges(hydrated.edges);
  }, [workflows, setNodes, setEdges]);

  const selectWorkflow = (wfId: string) => {
    const found = workflows.find((w) => w.id === wfId);
    if (!found) return;
    setSelectedWfId(found.id);
    setDraft(workflowToFourStageDraft(found));
    const hydrated = hydrateFlowCanvasFromWorkflow(found);
    nodesRef.current = hydrated.nodes;
    setNodes(hydrated.nodes);
    setEdges(hydrated.edges);
    setSelectedNodeId(null);
    setStatusNotice(null);
    setErrorMsg(null);
  };

  const applyTemplate = (templateKey: string) => {
    const preset = WORKFLOW_TEMPLATES.find((t) => t.key === templateKey);
    if (!preset) return;
    const nextDraft: FourStageWorkflowDraft = {
      id: `wf-${preset.key}-${String(Date.now()).slice(-4)}`,
      ...preset.draft,
    };
    setSelectedWfId(nextDraft.id);
    setDraft(nextDraft);
    const built = buildDefaultCanvasNodesAndEdges(nextDraft);
    nodesRef.current = built.nodes;
    setNodes(built.nodes);
    setEdges(built.edges);
    setSelectedNodeId(null);
    setStatusNotice(`Loaded "${preset.label}" template — drag equipment or gates onto the canvas, then save.`);
    setErrorMsg(null);
  };

  const addBlockToCanvas = useCallback(
    (
      payload: {
        id: string;
        kind: FlowBlockKind;
        label: string;
        subtitle: string;
        badge: string;
        assetId?: string;
        zone?: string;
      },
      position?: { x: number; y: number }
    ) => {
      const prev = nodesRef.current;
      if (payload.assetId && prev.some((n) => n.data.assetId === payload.assetId)) {
        return;
      }
      const pos = position ?? {
        x: 160 + (prev.length % 4) * 280,
        y: 260 + Math.floor(prev.length / 4) * 120,
      };
      const newNode: Node<FlowGateNodeData> = {
        id: payload.id,
        type: "flowGate",
        position: pos,
        data: {
          kind: payload.kind,
          label: payload.label,
          subtitle: payload.subtitle,
          badge: payload.badge,
          assetId: payload.assetId,
          zone: payload.zone,
        },
      };
      const nextNodes = [...prev, newNode];
      nodesRef.current = nextNodes;
      setNodes(nextNodes);

      // Keep draft rule booleans bidirectionally synchronized with canvas gate blocks
      setDraft((prevDraft) => reconcileDraftFromCanvasNodes(prevDraft, nextNodes));

      // Auto-wire from the last non-exit node for effortless visual flow building
      const anchor =
        [...prev].reverse().find((n) => n.data.kind === "session" || n.data.kind === "approvals") ??
        prev[prev.length - 1];
      if (anchor) {
        setEdges((prevEdges) => [
          ...prevEdges,
          buildStyledFlowEdge({
            id: `e-${anchor.id}-${newNode.id}-${Date.now()}`,
            source: anchor.id,
            target: newNode.id,
            label: payload.kind === "equipment" ? "Scoped Target" : "Next Gate",
            animated: payload.kind !== "exit",
          }),
        ]);
      }
      setSelectedNodeId(payload.id);
      if (payload.kind === "entry" || payload.kind === "approvals" || payload.kind === "exit") {
        setStatusNotice(`Added "${payload.label}" — flow rules synchronized automatically.`);
      }
    },
    [setEdges, setNodes]
  );

  const handleNodesChange = useCallback(
    (changes: NodeChange<Node<FlowGateNodeData>>[]) => {
      const removedIds = new Set(
        changes.filter((c) => c.type === "remove").map((c) => c.id)
      );
      if (removedIds.size > 0) {
        const nextNodes = applyNodeChanges(changes, nodesRef.current);
        nodesRef.current = nextNodes;
        setNodes(nextNodes);
        setDraft((prevDraft) => reconcileDraftFromCanvasNodes(prevDraft, nextNodes));
        setSelectedNodeId((prev) => (prev && removedIds.has(prev) ? null : prev));
        return;
      }
      onNodesChange(changes);
    },
    [onNodesChange, setNodes]
  );

  const handleAddEquipmentNode = useCallback(
    (asset: AssetItem, position?: { x: number; y: number }) => {
      const proto = asset.protocols[0] || "OT";
      addBlockToCanvas(
        {
          id: `equip-${asset.id}`,
          kind: "equipment",
          label: asset.name,
          subtitle: `${proto} · ${asset.read_only ? "Read-Only" : "Supervised"}`,
          badge: "OT Asset",
          assetId: asset.id,
          zone: asset.zone,
        },
        position
      );
      setStatusNotice(`Added "${asset.name}" to the visual access flow.`);
    },
    [addBlockToCanvas]
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      setEdges((eds) =>
        addEdge(
          {
            ...connection,
            type: "smoothstep",
            animated: true,
            label: "Authorized",
            markerEnd: {
              type: MarkerType.ArrowClosed,
              width: 16,
              height: 16,
              color: "#E05A10",
            },
            labelBgPadding: [6, 3] as [number, number],
            labelBgBorderRadius: 6,
            labelBgStyle: {
              fill: "var(--bg-surface)",
              fillOpacity: 0.94,
              stroke: "var(--border-hairline)",
              strokeWidth: 1,
            },
          },
          eds
        )
      );
    },
    [setEdges]
  );

  const onDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  }, []);

  const onDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      const raw = event.dataTransfer.getData("application/airlock-flow-block");
      if (!raw || !canvasWrapRef.current) return;
      const bounds = canvasWrapRef.current.getBoundingClientRect();
      const pos = {
        x: Math.max(20, Math.round(event.clientX - bounds.left - 110)),
        y: Math.max(20, Math.round(event.clientY - bounds.top - 32)),
      };
      try {
        const parsed = JSON.parse(raw) as
          | { type: "gate"; blockKey: string }
          | { type: "equipment"; assetId: string };
        if (parsed.type === "gate") {
          const blk = FLOW_PALETTE_BLOCKS.find((b) => b.key === parsed.blockKey);
          if (!blk) return;
          addBlockToCanvas(
            {
              id: `${blk.key}-${String(Date.now()).slice(-4)}`,
              kind: blk.kind,
              label: blk.label,
              subtitle: blk.subtitle,
              badge: blk.badge,
            },
            pos
          );
        } else if (parsed.type === "equipment") {
          const asset = assets.find((a) => a.id === parsed.assetId);
          if (asset) handleAddEquipmentNode(asset, pos);
        }
      } catch {
        /* ignore invalid drop data */
      }
    },
    [addBlockToCanvas, assets, handleAddEquipmentNode]
  );

  const handleAutoLayout = () => {
    const laidOut = applyFlowDesignerLayout(nodesRef.current, edges, "LR");
    nodesRef.current = laidOut;
    setNodes(laidOut);
  };

  const handleDeleteSelected = () => {
    if (!selectedNodeId) return;
    const nextNodes = nodesRef.current.filter((n) => n.id !== selectedNodeId);
    nodesRef.current = nextNodes;
    setNodes(nextNodes);
    setEdges((prev) => prev.filter((e) => e.source !== selectedNodeId && e.target !== selectedNodeId));
    setDraft((prevDraft) => reconcileDraftFromCanvasNodes(prevDraft, nextNodes));
    setSelectedNodeId(null);
  };

  const syncDraftToStageLabels = (nextDraft: FourStageWorkflowDraft) => {
    const prevDraft = draft;
    setDraft(nextDraft);

    let workingNodes = [...nodesRef.current];
    const removedIds = new Set<string>();
    const newlyAddedNodes: Node<FlowGateNodeData>[] = [];

    const syncGateToggle = (
      changed: boolean,
      enabled: boolean,
      kind: "entry" | "approvals" | "exit",
      factory: () => Node<FlowGateNodeData>
    ) => {
      if (!changed) return;
      if (enabled && !workingNodes.some((n) => n.data.kind === kind)) {
        const created = factory();
        workingNodes.push(created);
        newlyAddedNodes.push(created);
      } else if (!enabled) {
        for (const n of workingNodes) {
          if (n.data.kind === kind) removedIds.add(n.id);
        }
        workingNodes = workingNodes.filter((n) => n.data.kind !== kind);
      }
    };

    syncGateToggle(
      nextDraft.require_ticket !== prevDraft.require_ticket,
      nextDraft.require_ticket,
      "entry",
      () => ({
        id: "stage-1-entry",
        type: "flowGate",
        position: { x: 320, y: 120 },
        data: {
          kind: "entry",
          stage: "entry",
          label: "Work Ticket + Entry Gate",
          subtitle: `Linked WO-... required · ${nextDraft.require_mfa_step_up ? "MFA step-up ON" : "Standard MFA"}`,
          badge: "Gate 1",
        },
      })
    );

    syncGateToggle(
      nextDraft.require_dual_approval !== prevDraft.require_dual_approval,
      nextDraft.require_dual_approval,
      "approvals",
      () => ({
        id: "stage-2-approvals",
        type: "flowGate",
        position: { x: 620, y: 120 },
        data: {
          kind: "approvals",
          stage: "approvals",
          label: "4-Eyes Dual Approval",
          subtitle: `Notify ${nextDraft.chatops_channel || "#ot-approvals"}`,
          badge: "4-Eyes",
        },
      })
    );

    syncGateToggle(
      nextDraft.break_glass_auto_rotate !== prevDraft.break_glass_auto_rotate,
      nextDraft.break_glass_auto_rotate,
      "exit",
      () => ({
        id: "stage-4-exit",
        type: "flowGate",
        position: { x: 1220, y: 120 },
        data: {
          kind: "exit",
          stage: "exit",
          label: "Auto-Rotate & Audit Seal",
          subtitle: "Tamper-evident proof & compliance binder",
          badge: "Audit",
        },
      })
    );

    const updatedNodes = workingNodes.map((n) => {
      if (n.data.kind === "entry") {
        return {
          ...n,
          data: {
            ...n.data,
            label: nextDraft.require_ticket ? "Work Ticket + Entry Gate" : "Direct Entry Gate",
            subtitle: `${nextDraft.require_ticket ? "Linked WO-... required" : "Ticket optional"} · ${nextDraft.require_mfa_step_up ? "MFA step-up ON" : "Standard MFA"}`,
          },
        };
      }
      if (n.data.kind === "approvals") {
        return {
          ...n,
          data: {
            ...n.data,
            label: nextDraft.require_dual_approval ? "4-Eyes Dual Approval" : "Supervisor Sign-Off",
            badge: nextDraft.require_dual_approval ? "4-Eyes" : "1-Eyes",
            subtitle: `Notify ${nextDraft.chatops_channel || "#ot-approvals"}`,
          },
        };
      }
      if (n.data.kind === "session") {
        return {
          ...n,
          data: {
            ...n.data,
            label: `${nextDraft.ttl_minutes}m Supervised Window`,
            badge: `${nextDraft.ttl_minutes}m TTL`,
            subtitle: `Zone: ${nextDraft.zone || "ot-scada"} · Live Monitor + Soft-Freeze`,
            zone: nextDraft.zone,
          },
        };
      }
      if (n.data.kind === "exit") {
        return {
          ...n,
          data: {
            ...n.data,
            label: nextDraft.break_glass_auto_rotate
              ? "Auto-Rotate & Audit Seal"
              : "Close & Seal Audit Chain",
          },
        };
      }
      return n;
    });

    nodesRef.current = updatedNodes;
    setNodes(updatedNodes);

    if (removedIds.size > 0 || newlyAddedNodes.length > 0) {
      setEdges((prevEdges) => {
        let nextEdges = prevEdges.filter(
          (e) => !removedIds.has(e.source) && !removedIds.has(e.target)
        );
        for (const added of newlyAddedNodes) {
          const anchor =
            added.data.kind === "entry"
              ? updatedNodes.find((n) => n.data.kind === "identity")
              : added.data.kind === "approvals"
                ? updatedNodes.find((n) => n.data.kind === "entry") ??
                  updatedNodes.find((n) => n.data.kind === "identity")
                : updatedNodes.find((n) => n.data.kind === "session") ?? updatedNodes[0];
          if (anchor && anchor.id !== added.id) {
            nextEdges = [
              ...nextEdges,
              buildStyledFlowEdge({
                id: `e-${anchor.id}-${added.id}-${Date.now()}`,
                source: anchor.id,
                target: added.id,
                label: added.data.kind === "exit" ? "Timeout / Close" : "Next Gate",
                animated: added.data.kind !== "exit",
              }),
            ];
          }
        }
        return nextEdges;
      });
    }
    if (selectedNodeId && removedIds.has(selectedNodeId)) {
      setSelectedNodeId(null);
    }
  };

  const handleSave = async () => {
    setStatusNotice(null);
    setErrorMsg(null);
    try {
      const payload = serializeFlowCanvasToWorkflow(draft, nodes, edges);
      const saved = await upsertWorkflow.mutateAsync(payload);
      setSelectedWfId(saved.id);
      setStatusNotice(`Saved "${saved.name}" (${nodes.length} nodes, ${edges.length} connections) — live now.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to save workflow.");
    }
  };

  const handleRunTestRequest = async () => {
    setStatusNotice(null);
    setErrorMsg(null);
    const chosenAssetId = testAssetId || recommendedTestAsset?.id || assets[0]?.id;
    const chosenTicket = testTicketRef || openTickets[0]?.ticket_ref || "";
    if (!chosenAssetId) {
      setErrorMsg("Add or activate an OT equipment asset before running a test request.");
      return;
    }
    if (draft.require_ticket && !chosenTicket) {
      setErrorMsg("This flow requires an open Work Ticket. Create one via Grant Vendor Access or Work Tickets first.");
      return;
    }
    try {
      let effectiveWorkflowId = selectedWfId || draft.id;
      let autoSavedName: string | null = null;
      const isSavedWorkflow = workflows.some((w) => w.id === draft.id);
      if (!isSavedWorkflow) {
        const payload = serializeFlowCanvasToWorkflow(draft, nodes, edges);
        const saved = await upsertWorkflow.mutateAsync(payload);
        effectiveWorkflowId = saved.id;
        setSelectedWfId(saved.id);
        autoSavedName = saved.name;
      }

      const target = assets.find((a) => a.id === chosenAssetId);
      await submitJit.mutateAsync({
        requester: principal?.username || "ops-engineer",
        asset_id: chosenAssetId,
        zone: target?.zone || draft.zone,
        workflow_id: effectiveWorkflowId,
        ticket_ref: chosenTicket,
        reason: `Flow test on ${target?.name ?? chosenAssetId}`,
      });
      setStatusNotice(
        autoSavedName
          ? `Auto-saved "${autoSavedName}" and submitted live access request on ${target?.name ?? chosenAssetId} (Ticket: ${chosenTicket || "none"}).`
          : `Submitted live access request on ${target?.name ?? chosenAssetId} (Ticket: ${chosenTicket || "none"}).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Unable to submit test access request.");
    }
  };

  const filteredAssets = useMemo(() => {
    const q = equipFilter.trim().toLowerCase();
    return [...assets]
      .sort((a, b) => (reachMap[b.id]?.reachable ? 1 : 0) - (reachMap[a.id]?.reachable ? 1 : 0))
      .filter((a) => !q || a.name.toLowerCase().includes(q) || a.zone.toLowerCase().includes(q));
  }, [assets, equipFilter, reachMap]);

  const selectedNode = nodes.find((n) => n.id === selectedNodeId) ?? null;
  const simulationSteps = useMemo(() => simulateWorkflowSteps(draft), [draft]);

  return (
    <div className="space-y-4">
      {/* Top Designer Toolbar */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Select value={selectedWfId || draft.id} onValueChange={selectWorkflow}>
              <SelectTrigger className="h-8 w-[240px] text-xs font-medium">
                <SelectValue placeholder="Choose saved access flow..." />
              </SelectTrigger>
              <SelectContent>
                {workflows.map((wf) => (
                  <SelectItem key={wf.id} value={wf.id}>
                    {wf.name} ({wf.ttl_minutes}m)
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <div className="hidden h-5 w-px bg-hairline md:block" />

            {WORKFLOW_TEMPLATES.map((tpl) => (
              <Button
                key={tpl.key}
                type="button"
                size="sm"
                variant="outline"
                className="h-8 cursor-pointer text-xs"
                onClick={() => applyTemplate(tpl.key)}
              >
                <Sparkles className="mr-1 size-3 text-dutchOrange" />
                {tpl.label.split(" ")[0]}
              </Button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 cursor-pointer text-xs"
              onClick={() =>
                openAddEquipmentDrawer({
                  zone: draft.zone,
                  onCreated: (created) => handleAddEquipmentNode(created),
                })
              }
            >
              <Plus className="size-3.5 text-dutchOrange" data-icon="inline-start" />
              Add Equipment
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 cursor-pointer text-xs"
              onClick={handleAutoLayout}
            >
              <LayoutGrid className="size-3.5" data-icon="inline-start" />
              Auto-Layout
            </Button>

            <Button asChild type="button" size="sm" variant="outline" className="h-8 text-xs">
              <Link href="/graph">
                <Network className="size-3.5 text-emerald-500" data-icon="inline-start" />
                Live Open Map
              </Link>
            </Button>

            <Button
              type="button"
              size="sm"
              className="h-8 cursor-pointer text-xs font-semibold"
              disabled={upsertWorkflow.isPending}
              onClick={() => void handleSave()}
            >
              <Save className="size-3.5" data-icon="inline-start" />
              {upsertWorkflow.isPending ? "Saving..." : "Save Flow"}
            </Button>
          </div>
        </div>
      </Card>

      {statusNotice && (
        <Alert variant="info">
          <AlertDescription>{statusNotice}</AlertDescription>
        </Alert>
      )}
      {errorMsg && (
        <Alert variant="destructive">
          <AlertDescription>{errorMsg}</AlertDescription>
        </Alert>
      )}

      {/* 3-Pane Drag-and-Drop Studio */}
      <div className="grid gap-4 xl:grid-cols-12">
        {/* Left Palette: Draggable Flow Gates + Equipment */}
        <Card className="xl:col-span-3">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">Drag onto Canvas</CardTitle>
            <CardDescription>
              Drag or click gates and OT equipment to design the access path.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                Access Gates &amp; Controls
              </div>
              {FLOW_PALETTE_BLOCKS.map((blk) => (
                <div
                  key={blk.key}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData(
                      "application/airlock-flow-block",
                      JSON.stringify({ type: "gate", blockKey: blk.key })
                    );
                    e.dataTransfer.effectAllowed = "move";
                  }}
                  onClick={() =>
                    addBlockToCanvas({
                      id: `${blk.key}-${String(Date.now()).slice(-4)}`,
                      kind: blk.kind,
                      label: blk.label,
                      subtitle: blk.subtitle,
                      badge: blk.badge,
                    })
                  }
                  className="flex cursor-grab items-center justify-between gap-2 rounded-lg border border-hairline bg-subtle/70 px-2.5 py-2 text-xs transition-colors hover:border-dutchOrange/50 hover:bg-subtle active:cursor-grabbing"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <GripVertical className="size-3.5 shrink-0 text-muted" />
                    <div className="min-w-0">
                      <div className="truncate font-medium text-primary">{blk.label}</div>
                      <div className="truncate text-[10px] text-muted">{blk.subtitle}</div>
                    </div>
                  </div>
                  <Badge variant="default" className="shrink-0 text-[10px]">
                    {blk.badge}
                  </Badge>
                </div>
              ))}
            </div>

            <div className="space-y-2 border-t border-hairline pt-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                  Protected OT Equipment ({assets.length})
                </span>
                <button
                  type="button"
                  onClick={() =>
                    openAddEquipmentDrawer({
                      zone: draft.zone,
                      onCreated: (created) => handleAddEquipmentNode(created),
                    })
                  }
                  className="cursor-pointer text-[11px] font-semibold text-dutchOrange hover:underline"
                >
                  + Add New
                </button>
              </div>
              <Input
                value={equipFilter}
                onChange={(e) => setEquipFilter(e.target.value)}
                placeholder="Filter equipment..."
                className="h-8 text-xs"
              />
              <div className="max-h-[240px] space-y-1.5 overflow-y-auto pr-1">
                {filteredAssets.slice(0, 14).map((asset) => {
                  const online = reachMap[asset.id]?.reachable === true;
                  return (
                    <div
                      key={asset.id}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData(
                          "application/airlock-flow-block",
                          JSON.stringify({ type: "equipment", assetId: asset.id })
                        );
                        e.dataTransfer.effectAllowed = "move";
                      }}
                      onClick={() => handleAddEquipmentNode(asset)}
                      className="flex cursor-grab items-center justify-between gap-2 rounded-lg border border-hairline bg-surface px-2.5 py-1.5 text-xs transition-colors hover:border-dutchOrange/50 active:cursor-grabbing"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className={`size-2 shrink-0 rounded-full ${
                            online ? "bg-emerald-500" : "bg-muted/50"
                          }`}
                        />
                        <div className="min-w-0">
                          <div className="truncate font-medium text-primary">{asset.name}</div>
                          <div className="truncate font-mono text-[10px] text-muted">
                            {asset.protocols[0] || "OT"} · {friendlySiteName(asset.zone)}
                          </div>
                        </div>
                      </div>
                      <Plus className="size-3.5 shrink-0 text-muted" />
                    </div>
                  );
                })}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Center Interactive Drag-and-Drop Canvas */}
        <div className="flex flex-col gap-3 xl:col-span-6">
          <div
            ref={canvasWrapRef}
            onDragOver={onDragOver}
            onDrop={onDrop}
            className="h-[540px] w-full overflow-hidden rounded-xl border border-hairline bg-surface shadow-card"
          >
            <ReactFlow
              nodes={nodes}
              edges={edges}
              nodeTypes={NODE_TYPES}
              defaultEdgeOptions={DESIGNER_DEFAULT_EDGE_OPTIONS}
              onNodesChange={handleNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={onConnect}
              onNodeClick={(_, node) => setSelectedNodeId(node.id)}
              onPaneClick={() => setSelectedNodeId(null)}
              colorMode={theme === "dark" ? "dark" : "light"}
              fitView
              fitViewOptions={{ padding: 0.2 }}
            >
              <Background
                color={theme === "dark" ? "rgba(148, 163, 184, 0.16)" : "rgba(20, 23, 31, 0.10)"}
                gap={18}
                size={1}
              />
              <Controls />
              <MiniMap nodeColor="#E05A10" pannable zoomable />
            </ReactFlow>
          </div>

          {/* Plain-English Enforcement Summary */}
          <Card>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {simulationSteps.map((step) => (
                <div
                  key={step.stage}
                  className="rounded-lg border border-hairline bg-subtle/60 p-2.5 text-xs"
                >
                  <div className="font-semibold text-primary">{step.title}</div>
                  <p className="mt-0.5 text-[11px] text-secondary">{step.outcome}</p>
                </div>
              ))}
            </div>
          </Card>
        </div>

        {/* Right Inspector: Configure Flow Rules + Selected Node + Live Test */}
        <Card className="xl:col-span-3">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-sm">Flow Rules &amp; Inspector</CardTitle>
              {selectedNode && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 cursor-pointer px-2 text-xs text-danger hover:text-danger"
                  onClick={handleDeleteSelected}
                >
                  <Trash2 className="mr-1 size-3" />
                  Remove Node
                </Button>
              )}
            </div>
            <CardDescription>
              {selectedNode
                ? `Selected: ${selectedNode.data.label}`
                : "Click any node on the canvas or configure the active access flow below."}
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-3.5 text-xs">
            {selectedNode && selectedNode.data.assetId && (
              <div className="rounded-lg border border-dutchOrange/30 bg-dutchOrange/5 p-2.5">
                <div className="font-semibold text-primary">{selectedNode.data.label}</div>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    className="h-7 cursor-pointer text-[11px]"
                    onClick={() => openGrantDrawer({ assetId: selectedNode.data.assetId })}
                  >
                    <KeyRound className="mr-1 size-3" />
                    Grant Vendor Pass
                  </Button>
                  <Button asChild size="sm" variant="outline" className="h-7 text-[11px]">
                    <Link href={`/workspace?asset=${encodeURIComponent(selectedNode.data.assetId)}`}>
                      Open Console
                    </Link>
                  </Button>
                </div>
              </div>
            )}

            <Field>
              <FieldLabel>Flow Name</FieldLabel>
              <Input
                value={draft.name}
                onChange={(e) => syncDraftToStageLabels({ ...draft, name: e.target.value })}
                className="h-8 text-xs"
              />
            </Field>

            <div className="grid grid-cols-2 gap-2">
              <Field>
                <FieldLabel>Target Zone</FieldLabel>
                <Input
                  value={draft.zone}
                  onChange={(e) => syncDraftToStageLabels({ ...draft, zone: e.target.value })}
                  className="h-8 font-mono text-xs"
                />
              </Field>
              <Field>
                <FieldLabel>Timeout (min)</FieldLabel>
                <Input
                  type="number"
                  min={5}
                  max={1440}
                  value={draft.ttl_minutes}
                  onChange={(e) =>
                    syncDraftToStageLabels({
                      ...draft,
                      ttl_minutes: Math.max(5, Number(e.target.value) || 30),
                    })
                  }
                  className="h-8 font-mono text-xs"
                />
              </Field>
            </div>

            <Field>
              <FieldLabel>Approver Notification Channel</FieldLabel>
              <Input
                value={draft.chatops_channel}
                onChange={(e) =>
                  syncDraftToStageLabels({ ...draft, chatops_channel: e.target.value })
                }
                className="h-8 font-mono text-xs"
              />
            </Field>

            <div className="space-y-2 rounded-lg border border-hairline bg-subtle/60 p-2.5">
              {[
                {
                  key: "require_ticket" as const,
                  label: "Require Authorization Work Ticket",
                },
                {
                  key: "require_dual_approval" as const,
                  label: "Enforce 4-Eyes Dual Approval",
                },
                {
                  key: "require_mfa_step_up" as const,
                  label: "Require MFA Step-Up Verification",
                },
                {
                  key: "break_glass_auto_rotate" as const,
                  label: "Auto-Rotate Credentials on Exit",
                },
              ].map((toggle) => (
                <label
                  key={toggle.key}
                  className="flex cursor-pointer items-center justify-between gap-2 text-xs"
                >
                  <span className="text-primary">{toggle.label}</span>
                  <input
                    type="checkbox"
                    checked={draft[toggle.key]}
                    onChange={(e) =>
                      syncDraftToStageLabels({ ...draft, [toggle.key]: e.target.checked })
                    }
                    className="size-4 accent-dutchOrange"
                  />
                </label>
              ))}
            </div>

            <div className="space-y-2 border-t border-hairline pt-3">
              <div className="font-semibold text-primary">Test Flow Against Live Equipment</div>
              <Select
                value={testAssetId || recommendedTestAsset?.id || assets[0]?.id || ""}
                onValueChange={setTestAssetId}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="Pick equipment..." />
                </SelectTrigger>
                <SelectContent>
                  {assets.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.name} ({a.zone})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={testTicketRef || openTickets[0]?.ticket_ref || ""}
                onValueChange={setTestTicketRef}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="Link open Work Ticket..." />
                </SelectTrigger>
                <SelectContent>
                  {openTickets.map((tk) => (
                    <SelectItem key={tk.ticket_ref} value={tk.ticket_ref}>
                      {tk.ticket_ref} · {tk.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="w-full cursor-pointer"
                disabled={submitJit.isPending || upsertWorkflow.isPending}
                onClick={() => void handleRunTestRequest()}
              >
                <Play className="size-3.5 text-dutchOrange" data-icon="inline-start" />
                {upsertWorkflow.isPending
                  ? "Saving Flow..."
                  : submitJit.isPending
                    ? "Submitting..."
                    : "Submit Live Test Request"}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
