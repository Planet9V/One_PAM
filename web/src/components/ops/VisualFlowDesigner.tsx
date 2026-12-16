"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  Background,
  type Connection,
  Controls,
  type Edge,
  type EdgeChange,
  MiniMap,
  type Node,
  type NodeChange,
  ReactFlow,
  type ReactFlowInstance,
} from "@xyflow/react";
import {
  CheckCircle2,
  Eye,
  Grid,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Pencil,
  Redo2,
  Save,
  Sparkles,
  Undo2,
} from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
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
import { hasAnyPermission } from "@/lib/navigation";
import {
  useAssetsQuery,
  useAssetsReachabilityQuery,
  useCloseoutRunMutation,
  useDecideJitMutation,
  useJitRequestsQuery,
  useMetaQuery,
  useRetryProvisioningMutation,
  useSoftFreezeSessionMutation,
  useSubmitJitMutation,
  useTicketsQuery,
  useUpsertWorkflowMutation,
  useValidateWorkflowMutation,
  useWorkflowRunStateQuery,
  useWorkflowsQuery,
} from "@/hooks/useAirlockQueries";
import type { AssetItem, WorkflowValidationResult } from "@/lib/api";
import {
  buildItilEdge,
  getBlockDefinition,
  ITIL_STARTER_TEMPLATES,
  type ItilBlockDefinition,
  type ItilNodeData,
  type TargetAssetBinding,
} from "@/components/ops/itil/itilCatalog";
import {
  appendAssetToTargetNode,
  applyItilDagreLayout,
  createEmptyHistory,
  createItilNodeFromBlock,
  defaultAccessModeForAsset,
  type FlowHistoryState,
  hydrateItilCanvasFromWorkflow,
  pushFlowHistory,
  redoFlowHistory,
  serializeItilCanvasToWorkflow,
  undoFlowHistory,
} from "@/components/ops/itil/itilFlowModel";
import { ItilNodeCard } from "@/components/ops/itil/ItilNodeCard";
import { ItilLibrarySidebar } from "@/components/ops/itil/ItilLibrarySidebar";
import { ItilCardInspector } from "@/components/ops/itil/ItilCardInspector";
import { ItilWatchLiveBar } from "@/components/ops/itil/ItilWatchLiveBar";

const NODE_TYPES = { itilNode: ItilNodeCard };

export function VisualFlowDesigner() {
  const queryClient = useQueryClient();
  const { principal, signIn } = useAuth();
  const { theme } = useTheme();
  const { openAddEquipmentDrawer } = useDemoOps();

  const workflowsQuery = useWorkflowsQuery();
  const assetsQuery = useAssetsQuery();
  const reachQuery = useAssetsReachabilityQuery();
  const ticketsQuery = useTicketsQuery("open");
  const jitRequestsQuery = useJitRequestsQuery();
  const metaQuery = useMetaQuery();

  const upsertWorkflow = useUpsertWorkflowMutation();
  const validateWorkflow = useValidateWorkflowMutation();
  const submitJit = useSubmitJitMutation();
  const decideJit = useDecideJitMutation();
  const retryProvisioning = useRetryProvisioningMutation();
  const closeoutRun = useCloseoutRunMutation();
  const freezeSession = useSoftFreezeSessionMutation();

  const workflows = useMemo(() => workflowsQuery.data ?? [], [workflowsQuery.data]);
  const assets = useMemo(() => assetsQuery.data ?? [], [assetsQuery.data]);
  const reachMap = useMemo(() => reachQuery.data ?? {}, [reachQuery.data]);
  const openTickets = useMemo(() => ticketsQuery.data ?? [], [ticketsQuery.data]);
  const allRequests = useMemo(() => jitRequestsQuery.data ?? [], [jitRequestsQuery.data]);
  const isDemoMode =
    Boolean(metaQuery.data?.demo_sandbox) && metaQuery.data?.production_mode !== true;

  const initialTpl = ITIL_STARTER_TEMPLATES[0];
  const initialNodes = useMemo(
    () => applyItilDagreLayout(initialTpl.nodes, initialTpl.edges, "LR"),
    [initialTpl]
  );

  const [mode, setMode] = useState<"design" | "watch">("design");
  const [fullscreen, setFullscreen] = useState(false);
  const [libraryCollapsed, setLibraryCollapsed] = useState(false);
  const [inspectorCollapsed, setInspectorCollapsed] = useState(false);
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [layoutDir, setLayoutDir] = useState<"LR" | "TB">("LR");

  const [workflowId, setWorkflowId] = useState(initialTpl.id);
  const [workflowName, setWorkflowName] = useState(initialTpl.name);
  const [workflowZone, setWorkflowZone] = useState(initialTpl.zone);
  const [workflowChatops, setWorkflowChatops] = useState("#ot-approvals");
  const canWriteWorkflows = hasAnyPermission(["workflows:write"], principal);
  const [history, setHistory] = useState<FlowHistoryState>(() =>
    createEmptyHistory(initialNodes, initialTpl.edges)
  );
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(initialNodes[0]?.id ?? null);
  const [selectedRunId, setSelectedRunId] = useState<string>("");
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [validationReport, setValidationReport] = useState<WorkflowValidationResult | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  const rfInstanceRef = useRef<ReactFlowInstance<Node<ItilNodeData>, Edge> | null>(null);
  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const hydratedInitialRef = useRef(false);

  const nodes = history.present.nodes;
  const edges = history.present.edges;

  const commitGraph = useCallback(
    (nextNodes: Node<ItilNodeData>[], nextEdges: Edge[]) => {
      setHistory((prev) => pushFlowHistory(prev, nextNodes, nextEdges));
    },
    []
  );

  const focusReadableZoom = useCallback((targetNodes: readonly Node<ItilNodeData>[]) => {
    const inst = rfInstanceRef.current;
    if (!inst || targetNodes.length === 0) return;
    const first = targetNodes[0];
    inst.setViewport(
      {
        x: Math.max(24, 48 - first.position.x * 0.92),
        y: Math.max(40, 72 - first.position.y * 0.92),
        zoom: 0.92,
      },
      { duration: 250 }
    );
  }, []);

  // Hydrate first saved ITIL workflow if present on initial load
  useEffect(() => {
    if (hydratedInitialRef.current || workflows.length === 0) return;
    hydratedInitialRef.current = true;
    const existingItil = workflows.find((w) =>
      (w.nodes ?? []).some((n) => n.type === "itilNode")
    );
    if (existingItil) {
      const snap = hydrateItilCanvasFromWorkflow(existingItil, assets);
      setWorkflowId(existingItil.id);
      setWorkflowName(existingItil.name);
      setWorkflowZone(existingItil.zone);
      setWorkflowChatops(existingItil.chatops_channel || "#ot-approvals");
      setHistory(createEmptyHistory(snap.nodes, snap.edges));
      setSelectedNodeId(snap.nodes[0]?.id ?? null);
    }
  }, [workflows, assets]);

  // Honor deep links from Operations Monitor: /workflows?mode=watch&run=<id>&workflow=<wfId>
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const qMode = params.get("mode");
    const qRun = params.get("run");
    const qWorkflow = params.get("workflow");
    const qTemplate = params.get("template");
    if (qMode === "watch") {
      setMode("watch");
      setInspectorCollapsed(false);
    }
    if (qRun) {
      setSelectedRunId(qRun);
    }
    if (qWorkflow) {
      const match = workflows.find((w) => w.id === qWorkflow);
      if (match) {
        const snap = hydrateItilCanvasFromWorkflow(match, assets);
        setWorkflowId(match.id);
        setWorkflowName(match.name);
        setWorkflowZone(match.zone);
        setWorkflowChatops(match.chatops_channel || "#ot-approvals");
        setHistory(createEmptyHistory(snap.nodes, snap.edges));
      }
    } else if (qTemplate) {
      const tpl = ITIL_STARTER_TEMPLATES.find((t) => t.id === qTemplate);
      if (tpl) {
        const laid = applyItilDagreLayout(tpl.nodes, tpl.edges, layoutDir);
        setWorkflowId(tpl.id);
        setWorkflowName(tpl.name);
        setWorkflowZone(tpl.zone);
        setHistory(createEmptyHistory(laid, tpl.edges));
      }
    }
  }, [workflows, assets, layoutDir]);

  // Runs matching current workflow
  const workflowRuns = useMemo(
    () => allRequests.filter((r) => r.workflow_id === workflowId),
    [allRequests, workflowId]
  );

  useEffect(() => {
    if (mode === "watch" && !selectedRunId && workflowRuns.length > 0) {
      setSelectedRunId(workflowRuns[0].id);
    }
  }, [mode, selectedRunId, workflowRuns]);

  const runStateQuery = useWorkflowRunStateQuery(
    workflowId,
    selectedRunId,
    mode === "watch" && Boolean(selectedRunId)
  );
  const runState = runStateQuery.data ?? null;

  // Overlay live states onto canvas nodes & edges in Watch Live mode
  const renderedNodes = useMemo<Node<ItilNodeData>[]>(() => {
    if (mode !== "watch" || !runState) return nodes;
    return nodes.map((n) => {
      const live = runState.node_states[n.id];
      if (!live) return n;
      return {
        ...n,
        data: {
          ...n.data,
          liveState: {
            status: live.status,
            badge: live.badge,
            detail: live.detail,
            timestamp: live.timestamp,
            available_actions: live.available_actions,
          },
        },
      };
    });
  }, [mode, nodes, runState]);

  const renderedEdges = useMemo<Edge[]>(() => {
    if (mode !== "watch" || !runState) return edges;
    return edges.map((e) => {
      const srcState = runState.node_states[e.source]?.status;
      const tgtState = runState.node_states[e.target]?.status;
      let edgeStatus: "default" | "completed" | "active" | "denied" = "default";
      if (e.sourceHandle === "deny" && srcState === "denied") {
        edgeStatus = "denied";
      } else if (srcState === "completed" && tgtState === "completed") {
        edgeStatus = "completed";
      } else if (
        srcState === "completed" &&
        (tgtState === "active" || tgtState === "waiting" || tgtState === "escalated")
      ) {
        edgeStatus = "active";
      }
      return buildItilEdge({
        id: e.id,
        source: e.source,
        target: e.target,
        label: e.label ? String(e.label) : undefined,
        sourceHandle: e.sourceHandle ?? undefined,
        status: edgeStatus,
      });
    });
  }, [mode, edges, runState]);

  // Keyboard shortcuts (Ctrl+Z, Ctrl+Y, Esc exit fullscreen, Delete selected node)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const isEditingText = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
      if (e.key === "Escape" && fullscreen) {
        setFullscreen(false);
        return;
      }
      if (isEditingText || mode !== "design") return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) {
        e.preventDefault();
        setHistory((h) => undoFlowHistory(h));
      } else if (
        ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "z")
      ) {
        e.preventDefault();
        setHistory((h) => redoFlowHistory(h));
      } else if ((e.key === "Delete" || e.key === "Backspace") && selectedNodeId) {
        e.preventDefault();
        commitGraph(
          nodes.filter((n) => n.id !== selectedNodeId),
          edges.filter((ed) => ed.source !== selectedNodeId && ed.target !== selectedNodeId)
        );
        setSelectedNodeId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [fullscreen, mode, selectedNodeId, nodes, edges, commitGraph]);

  const handleNodesChange = useCallback(
    (changes: NodeChange<Node<ItilNodeData>>[]) => {
      setHistory((prev) => ({
        ...prev,
        present: {
          ...prev.present,
          nodes: applyNodeChanges(changes, prev.present.nodes),
        },
      }));
    },
    []
  );

  const handleEdgesChange = useCallback((changes: EdgeChange<Edge>[]) => {
    setHistory((prev) => ({
      ...prev,
      present: {
        ...prev.present,
        edges: applyEdgeChanges(changes, prev.present.edges),
      },
    }));
  }, []);

  const handleConnect = useCallback(
    (connection: Connection) => {
      if (!connection.source || !connection.target) return;
      const nextEdge = buildItilEdge({
        id: `e-${connection.source}-${connection.target}-${Date.now().toString(36).slice(-4)}`,
        source: connection.source,
        target: connection.target,
        sourceHandle: connection.sourceHandle ?? undefined,
        label: connection.sourceHandle === "deny" ? "On Deny" : undefined,
      });
      commitGraph(nodes, addEdge(nextEdge, edges));
    },
    [nodes, edges, commitGraph]
  );

  const handleAddBlock = useCallback(
    (block: ItilBlockDefinition, position?: { x: number; y: number }) => {
      const last = nodes[nodes.length - 1];
      const pos = position ?? {
        x: last ? last.position.x + 360 : 40,
        y: last ? last.position.y : 40,
      };
      const newNode = createItilNodeFromBlock(block, pos);
      const nextNodes = [...nodes, newNode];
      const nextEdges =
        !position && last
          ? [
              ...edges,
              buildItilEdge({
                id: `e-${last.id}-${newNode.id}`,
                source: last.id,
                target: newNode.id,
              }),
            ]
          : edges;
      commitGraph(nextNodes, nextEdges);
      setSelectedNodeId(newNode.id);
      setInspectorCollapsed(false);
    },
    [nodes, edges, commitGraph]
  );

  const handleAddEquipment = useCallback(
    (asset: AssetItem, dropPos?: { x: number; y: number }) => {
      const existingTarget = nodes.find((n) => n.data.category === "target");
      if (existingTarget) {
        const nextNodes = appendAssetToTargetNode(nodes, existingTarget.id, asset);
        commitGraph(nextNodes, edges);
        setSelectedNodeId(existingTarget.id);
        setInspectorCollapsed(false);
        setStatusNotice(`Added '${asset.name}' to '${existingTarget.data.label}'.`);
        return;
      }
      const targetDef = getBlockDefinition("target_asset_group")!;
      const last = nodes[nodes.length - 1];
      const pos = dropPos ?? { x: last ? last.position.x + 360 : 40, y: last ? last.position.y : 40 };
      const created = createItilNodeFromBlock(targetDef, pos);
      created.data.label = `${asset.name} Scope`;
      created.data.config = {
        targets: [
          {
            asset_id: asset.id,
            asset_name: asset.name,
            zone: asset.zone,
            protocol: asset.protocols[0] || "OT",
            access_mode: defaultAccessModeForAsset(asset),
          } satisfies TargetAssetBinding,
        ],
      };
      commitGraph([...nodes, created], edges);
      setSelectedNodeId(created.id);
      setInspectorCollapsed(false);
    },
    [nodes, edges, commitGraph]
  );

  const handleDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      const raw = event.dataTransfer.getData("application/airlock-itil-block");
      if (!raw || !rfInstanceRef.current) return;
      const pos = rfInstanceRef.current.screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });
      try {
        const parsed = JSON.parse(raw) as { type: string; blockType?: string; assetId?: string };
        if (parsed.type === "block" && parsed.blockType) {
          const def = getBlockDefinition(parsed.blockType);
          if (def) handleAddBlock(def, pos);
        } else if (parsed.type === "equipment" && parsed.assetId) {
          const found = assets.find((a) => a.id === parsed.assetId);
          if (found) handleAddEquipment(found, pos);
        }
      } catch {
        /* ignore invalid drop payload */
      }
    },
    [assets, handleAddBlock, handleAddEquipment]
  );

  const handleLoadSavedWorkflow = (targetId: string) => {
    const wf = workflows.find((w) => w.id === targetId);
    if (!wf) return;
    const snap = hydrateItilCanvasFromWorkflow(wf, assets);
    setWorkflowId(wf.id);
    setWorkflowName(wf.name);
    setWorkflowZone(wf.zone);
    setWorkflowChatops(wf.chatops_channel || "#ot-approvals");
    setHistory(createEmptyHistory(snap.nodes, snap.edges));
    setSelectedNodeId(snap.nodes[0]?.id ?? null);
    setSelectedRunId("");
    setValidationReport(null);
    setTimeout(() => focusReadableZoom(snap.nodes), 60);
  };

  const handleLoadTemplate = (tplId: string) => {
    const tpl = ITIL_STARTER_TEMPLATES.find((t) => t.id === tplId);
    if (!tpl) return;
    const laidOut = applyItilDagreLayout(tpl.nodes, tpl.edges, layoutDir);
    setWorkflowId(tpl.id);
    setWorkflowName(tpl.name);
    setWorkflowZone(tpl.zone);
    setHistory(createEmptyHistory(laidOut, tpl.edges));
    setSelectedNodeId(laidOut[0]?.id ?? null);
    setSelectedRunId("");
    setValidationReport(null);
    setStatusNotice(`Loaded starter template '${tpl.name}'. Click Save Flow to persist.`);
    setTimeout(() => focusReadableZoom(laidOut), 60);
  };

  const handleSave = async () => {
    setErrorMsg(null);
    setStatusNotice(null);
    const payload = serializeItilCanvasToWorkflow(
      {
        id: workflowId,
        name: workflowName.trim() || workflowId,
        zone: workflowZone,
        chatops_channel: workflowChatops,
      },
      nodes,
      edges
    );
    try {
      const val = await validateWorkflow.mutateAsync(payload);
      setValidationReport(val);
      if (!val.valid) {
        setErrorMsg(val.errors.join(" "));
        return null;
      }
      const saved = await upsertWorkflow.mutateAsync(payload);
      setStatusNotice(`Saved ITIL workflow '${saved.name}' (${saved.nodes.length} blocks).`);
      return saved;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to save workflow.");
      return null;
    }
  };

  const handleAutoLayout = (dir: "LR" | "TB" = layoutDir) => {
    setLayoutDir(dir);
    const laidOut = applyItilDagreLayout(nodes, edges, dir);
    commitGraph(laidOut, edges);
    setTimeout(() => focusReadableZoom(laidOut), 60);
  };

  // Derive window & target defaults for Watch Live launch bar
  const windowNode = nodes.find((n) => n.data.category === "window");
  const defaultTtlMinutes = Number(windowNode?.data.config.default_ttl_minutes ?? 45);
  const maxTtlMinutes = Number(windowNode?.data.config.max_ttl_minutes ?? 120);
  const allowTtlChoice = windowNode?.data.config.allow_requester_choice !== false;
  const targetNodes = nodes.filter((n) => n.data.category === "target");
  const firstTargetAsset = useMemo(() => {
    for (const tn of targetNodes) {
      const list = (tn.data.config.targets as TargetAssetBinding[] | undefined) ?? [];
      if (list.length > 0) return list[0];
    }
    const zoneAsset = assets.find((a) => workflowZone === "*" || a.zone === workflowZone) ?? assets[0];
    return zoneAsset
      ? { asset_id: zoneAsset.id, asset_name: zoneAsset.name, zone: zoneAsset.zone }
      : { asset_id: "ast:energy-ems-hmi", asset_name: "Substation EMS HMI", zone: "ot-energy-ems" };
  }, [targetNodes, assets, workflowZone]);

  const handleLaunchLiveRun = async (input: {
    ticketRef: string;
    vendorEmail: string;
    vendorPhone: string;
    ttlMinutes: number;
    reason: string;
  }) => {
    setBusyAction(true);
    setErrorMsg(null);
    setStatusNotice(null);
    try {
      const alreadySaved = workflows.some((w) => w.id === workflowId);
      let targetWorkflowId = workflowId;
      if (!alreadySaved || canWriteWorkflows) {
        const saved = await handleSave();
        if (!saved) return;
        targetWorkflowId = saved.id;
      }
      const targetIds = targetNodes.flatMap((tn) =>
        ((tn.data.config.targets as TargetAssetBinding[] | undefined) ?? []).map((t) => t.asset_id)
      );
      const created = await submitJit.mutateAsync({
        requester: principal?.username || "marcus",
        asset_id: firstTargetAsset.asset_id,
        zone: workflowZone === "*" ? firstTargetAsset.zone || "ot-energy-ems" : workflowZone,
        workflow_id: targetWorkflowId,
        ticket_ref: input.ticketRef || undefined,
        reason: input.reason,
        vendor_email: input.vendorEmail || undefined,
        vendor_phone: input.vendorPhone || undefined,
        ttl_minutes: input.ttlMinutes,
        asset_ids: targetIds.length > 0 ? targetIds : undefined,
      });
      setSelectedRunId(created.id);
      setInspectorCollapsed(false);
      setStatusNotice(`Live run ${created.id.slice(0, 8)} launched — watching cards update in real time.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Unable to launch live run.");
    } finally {
      setBusyAction(false);
    }
  };

  const handleDecideRun = async (decision: "approve" | "deny") => {
    if (!selectedRunId) return;
    setBusyAction(true);
    setErrorMsg(null);
    try {
      const updated = await decideJit.mutateAsync({
        requestId: selectedRunId,
        approver: principal?.username || "elena",
        decision,
      });
      await queryClient.invalidateQueries({ queryKey: ["workflowRunState"] });
      setStatusNotice(
        decision === "approve"
          ? updated.status === "approved"
            ? "Final approval recorded — provisioning & Delivery Outbox triggered."
            : `Stage approval recorded (${updated.approvers.length}/${updated.approvals_required}) — awaiting next stage.`
          : "Access request denied."
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Approval action failed.");
    } finally {
      setBusyAction(false);
    }
  };

  const handleSwitchDemoApprover = async (username: "priya" | "elena") => {
    setBusyAction(true);
    setErrorMsg(null);
    try {
      await signIn(username, "OTLead!2026");
      await queryClient.invalidateQueries();
      setStatusNotice(
        username === "priya"
          ? "Switched to Priya (OT Lead · Stage 1 Approver)."
          : "Switched to Elena (Facility Manager · Stage 2 Approver)."
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to switch demo approver.");
    } finally {
      setBusyAction(false);
    }
  };

  const selectedNode = useMemo(
    () => renderedNodes.find((n) => n.id === selectedNodeId) ?? null,
    [renderedNodes, selectedNodeId]
  );

  return (
    <div
      data-testid="itil-process-studio"
      className={
        fullscreen
          ? "fixed inset-0 z-50 flex flex-col bg-canvas"
          : "flex flex-col overflow-hidden rounded-xl border border-hairline bg-surface shadow-card"
      }
    >
      {/* Studio Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline bg-surface px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {/* Design | Watch Live Toggle */}
          <div
            role="group"
            aria-label="Studio Mode"
            className="inline-flex rounded-lg border border-hairline bg-subtle p-0.5"
          >
            <button
              type="button"
              data-testid="studio-mode-design"
              onClick={() => setMode("design")}
              className={`inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors ${
                mode === "design"
                  ? "bg-dutchOrange text-white shadow-xs"
                  : "text-secondary hover:text-primary"
              }`}
            >
              <Pencil className="size-3.5" />
              Design
            </button>
            <button
              type="button"
              data-testid="studio-mode-watch"
              onClick={() => {
                setMode("watch");
                setInspectorCollapsed(false);
              }}
              className={`inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors ${
                mode === "watch"
                  ? "bg-emerald-600 text-white shadow-xs"
                  : "text-secondary hover:text-primary"
              }`}
            >
              <Eye className="size-3.5" />
              Watch Live
            </button>
          </div>

          <Select value={workflowId} onValueChange={handleLoadSavedWorkflow}>
            <SelectTrigger className="h-8 w-[220px] text-xs font-medium" aria-label="Saved flows">
              <SelectValue placeholder="Saved ITIL flow..." />
            </SelectTrigger>
            <SelectContent>
              {!workflows.some((w) => w.id === workflowId) && (
                <SelectItem value={workflowId}>{workflowName} (Draft)</SelectItem>
              )}
              {workflows.map((wf) => (
                <SelectItem key={wf.id} value={wf.id}>
                  {wf.name} ({wf.ttl_minutes}m)
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value="__tpl__" onValueChange={(v) => v !== "__tpl__" && handleLoadTemplate(v)}>
            <SelectTrigger className="h-8 w-[170px] text-xs" aria-label="Load starter template">
              <Sparkles className="mr-1 size-3.5 text-dutchOrange" />
              <SelectValue placeholder="Starter Templates" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__tpl__">Starter Templates...</SelectItem>
              {ITIL_STARTER_TEMPLATES.map((tpl) => (
                <SelectItem key={tpl.id} value={tpl.id}>
                  {tpl.shortLabel}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Zoom, Layout, Undo/Redo, Fullscreen, Save */}
        <div className="flex flex-wrap items-center gap-1.5">
          {mode === "design" && (
            <>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="size-8 cursor-pointer p-0"
                disabled={history.past.length === 0}
                title="Undo (Ctrl+Z)"
                onClick={() => setHistory((h) => undoFlowHistory(h))}
              >
                <Undo2 className="size-3.5" />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="size-8 cursor-pointer p-0"
                disabled={history.future.length === 0}
                title="Redo (Ctrl+Y)"
                onClick={() => setHistory((h) => redoFlowHistory(h))}
              >
                <Redo2 className="size-3.5" />
              </Button>
              <Button
                type="button"
                size="sm"
                variant={snapToGrid ? "default" : "outline"}
                className="size-8 cursor-pointer p-0"
                title="Toggle Snap to Grid"
                onClick={() => setSnapToGrid((s) => !s)}
              >
                <Grid className="size-3.5" />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 cursor-pointer px-2 text-xs"
                title="Switch Horizontal / Vertical Layout"
                onClick={() => handleAutoLayout(layoutDir === "LR" ? "TB" : "LR")}
              >
                <LayoutGrid className="mr-1 size-3.5" />
                {layoutDir === "LR" ? "Horizontal" : "Vertical"}
              </Button>
            </>
          )}

          {/* Readable Zoom Presets */}
          <div className="hidden items-center rounded-md border border-hairline bg-subtle p-0.5 sm:inline-flex">
            <button
              type="button"
              onClick={() => rfInstanceRef.current?.zoomTo(0.75, { duration: 200 })}
              className="cursor-pointer rounded px-2 py-1 font-mono text-[11px] text-secondary hover:bg-surface hover:text-primary"
            >
              75%
            </button>
            <button
              type="button"
              onClick={() => rfInstanceRef.current?.zoomTo(1.0, { duration: 200 })}
              className="cursor-pointer rounded px-2 py-1 font-mono text-[11px] font-semibold text-primary hover:bg-surface"
            >
              100%
            </button>
            <button
              type="button"
              onClick={() => rfInstanceRef.current?.fitView({ padding: 0.16, duration: 220 })}
              className="cursor-pointer rounded px-2 py-1 font-mono text-[11px] text-secondary hover:bg-surface hover:text-primary"
            >
              Fit
            </button>
          </div>

          <Button
            type="button"
            size="sm"
            variant="outline"
            className="size-8 cursor-pointer p-0"
            title={fullscreen ? "Exit Fullscreen (Esc)" : "Expand Fullscreen"}
            aria-label={fullscreen ? "Exit Fullscreen" : "Expand Fullscreen"}
            onClick={() => setFullscreen((f) => !f)}
          >
            {fullscreen ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
          </Button>

          {mode === "design" && (
            <Button
              type="button"
              size="sm"
              className="h-8 cursor-pointer px-3 text-xs font-semibold"
              disabled={upsertWorkflow.isPending}
              onClick={() => void handleSave()}
            >
              <Save className="mr-1.5 size-3.5" />
              {upsertWorkflow.isPending ? "Saving..." : "Save Flow"}
            </Button>
          )}
        </div>
      </div>

      {/* Inline Workflow Name & Zone Editor (visible on all viewports in Design mode) */}
      {mode === "design" && (
        <div className="flex flex-wrap items-center gap-2 border-b border-hairline bg-subtle/50 px-3 py-1.5 text-xs">
          <label className="flex min-w-0 flex-1 items-center gap-1.5 sm:max-w-[340px]">
            <span className="shrink-0 text-[11px] font-medium text-muted">Flow Name</span>
            <Input
              value={workflowName}
              onChange={(e) => setWorkflowName(e.target.value)}
              aria-label="Workflow name"
              className="h-7 min-w-0 flex-1 bg-surface text-xs font-medium"
            />
          </label>
          <label className="flex items-center gap-1.5">
            <span className="shrink-0 text-[11px] font-medium text-muted">Target Zone</span>
            <Select value={workflowZone} onValueChange={setWorkflowZone}>
              <SelectTrigger
                className="h-7 w-[180px] bg-surface font-mono text-[11px]"
                aria-label="Workflow target zone"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[
                  "*",
                  "ot-energy-ems",
                  "ot-water-wtp",
                  "ot-transit-rail",
                  "ot-l1-sis",
                  "ot-scada",
                  ...(workflowZone &&
                  ![
                    "*",
                    "ot-energy-ems",
                    "ot-water-wtp",
                    "ot-transit-rail",
                    "ot-l1-sis",
                    "ot-scada",
                  ].includes(workflowZone)
                    ? [workflowZone]
                    : []),
                ].map((z) => (
                  <SelectItem key={z} value={z}>
                    {z === "*" ? "* (All OT Zones)" : z}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
        </div>
      )}

      {/* Notices & Validation Feedback */}
      {(statusNotice || errorMsg || (validationReport && validationReport.warnings.length > 0)) && (
        <div className="space-y-1.5 border-b border-hairline bg-subtle/60 px-4 py-2">
          {statusNotice && (
            <Alert variant="info">
              <AlertDescription className="flex items-center gap-1.5 text-xs">
                <CheckCircle2 className="size-3.5 text-emerald-500" />
                {statusNotice}
              </AlertDescription>
            </Alert>
          )}
          {errorMsg && (
            <Alert variant="destructive">
              <AlertDescription className="text-xs">{errorMsg}</AlertDescription>
            </Alert>
          )}
          {validationReport && validationReport.warnings.length > 0 && (
            <div className="text-[11px] text-amber-600 dark:text-amber-400">
              Warnings: {validationReport.warnings.join(" · ")}
            </div>
          )}
        </div>
      )}

      {/* Watch Live Run Selector & Launch Form */}
      {mode === "watch" && (
        <ItilWatchLiveBar
          key={workflowId}
          workflowName={workflowName}
          runs={workflowRuns}
          selectedRunId={selectedRunId}
          onSelectRun={setSelectedRunId}
          openTickets={openTickets}
          defaultTtlMinutes={defaultTtlMinutes}
          maxTtlMinutes={maxTtlMinutes}
          allowTtlChoice={allowTtlChoice}
          defaultAssetLabel={firstTargetAsset.asset_name}
          launching={busyAction || submitJit.isPending}
          onLaunchRun={handleLaunchLiveRun}
        />
      )}

      {/* Full-Bleed 3-Zone Draw.io Canvas */}
      <div
        className={`flex min-h-0 flex-1 ${
          fullscreen ? "h-full" : "h-[calc(100vh-210px)] min-h-[680px]"
        }`}
      >
        {mode === "design" && (
          <ItilLibrarySidebar
            collapsed={libraryCollapsed}
            onToggleCollapse={() => setLibraryCollapsed((c) => !c)}
            assets={assets}
            reachMap={reachMap}
            onAddBlock={(blk) => handleAddBlock(blk)}
            onAddEquipment={(asset) => handleAddEquipment(asset)}
            onOpenNewEquipment={() =>
              openAddEquipmentDrawer({
                zone: workflowZone === "*" ? "ot-energy-ems" : workflowZone,
                onCreated: (created) => handleAddEquipment(created),
              })
            }
          />
        )}

        <div
          ref={canvasWrapRef}
          onDragOver={(e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
          }}
          onDrop={handleDrop}
          className="relative min-w-0 flex-1 bg-canvas"
        >
          <ReactFlow
            nodes={renderedNodes}
            edges={renderedEdges}
            nodeTypes={NODE_TYPES}
            onInit={(inst) => {
              rfInstanceRef.current = inst;
              focusReadableZoom(nodes);
            }}
            onNodesChange={mode === "design" ? handleNodesChange : undefined}
            onEdgesChange={mode === "design" ? handleEdgesChange : undefined}
            onConnect={mode === "design" ? handleConnect : undefined}
            onNodeClick={(_, node) => {
              setSelectedNodeId(node.id);
              setInspectorCollapsed(false);
            }}
            onPaneClick={() => setSelectedNodeId(null)}
            snapToGrid={snapToGrid}
            snapGrid={[16, 16]}
            minZoom={0.4}
            maxZoom={1.6}
            defaultViewport={{ x: 48, y: 72, zoom: 0.92 }}
            colorMode={theme === "dark" ? "dark" : "light"}
          >
            <Background
              color={theme === "dark" ? "rgba(148, 163, 184, 0.16)" : "rgba(20, 23, 31, 0.10)"}
              gap={16}
              size={1}
            />
            <Controls />
            <MiniMap nodeColor="#E05A10" pannable zoomable />
          </ReactFlow>
        </div>

        <ItilCardInspector
          mode={mode}
          collapsed={inspectorCollapsed}
          onToggleCollapse={() => setInspectorCollapsed((c) => !c)}
          selectedNode={selectedNode}
          assets={assets}
          onUpdateNode={(nid, updater) => {
            const next = nodes.map((n) => (n.id === nid ? { ...n, data: updater(n.data) } : n));
            commitGraph(next, edges);
          }}
          onDuplicateNode={(nid) => {
            const src = nodes.find((n) => n.id === nid);
            if (!src) return;
            const copy: Node<ItilNodeData> = {
              ...src,
              id: `${src.data.blockType}-${Date.now().toString(36).slice(-5)}`,
              position: { x: src.position.x + 40, y: src.position.y + 40 },
              data: JSON.parse(JSON.stringify(src.data)),
            };
            commitGraph([...nodes, copy], edges);
            setSelectedNodeId(copy.id);
          }}
          onDeleteNode={(nid) => {
            commitGraph(
              nodes.filter((n) => n.id !== nid),
              edges.filter((e) => e.source !== nid && e.target !== nid)
            );
            setSelectedNodeId(null);
          }}
          runState={runState}
          busyAction={busyAction}
          onApprove={() => void handleDecideRun("approve")}
          onDeny={() => void handleDecideRun("deny")}
          onRetryProvisioning={() => {
            if (!selectedRunId) return;
            setBusyAction(true);
            void retryProvisioning
              .mutateAsync(selectedRunId)
              .then(() => setStatusNotice("Retried 6-gate provisioning."))
              .catch((err) => setErrorMsg(err instanceof Error ? err.message : "Retry failed."))
              .finally(() => setBusyAction(false));
          }}
          onCloseout={() => {
            if (!selectedRunId) return;
            setBusyAction(true);
            void closeoutRun
              .mutateAsync({ requestId: selectedRunId, summary: "Completed via Watch Live Studio" })
              .then(() =>
                setStatusNotice("Close-out complete: session terminated, ticket closed & audit sealed.")
              )
              .catch((err) => setErrorMsg(err instanceof Error ? err.message : "Close-out failed."))
              .finally(() => setBusyAction(false));
          }}
          onPauseSession={(sid) => {
            void freezeSession
              .mutateAsync({ sessionId: sid, reason: "Paused safely from Watch Live Studio" })
              .then(() => setStatusNotice(`Session ${sid} paused safely (Soft-Freeze).`));
          }}
          onSwitchDemoApprover={(u) => void handleSwitchDemoApprover(u)}
          isDemoMode={isDemoMode}
        />
      </div>
    </div>
  );
}
