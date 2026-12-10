"use client";

import React, { memo, useMemo, useState } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { Edge, Handle, Node, NodeProps, Position } from "@xyflow/react";
import {
  Bot,
  Database,
  FlaskConical,
  GitCompareArrows,
  KeyRound,
  LayoutGrid,
  Network,
  Server,
  ShieldAlert,
  Sparkles,
  User,
  X,
} from "lucide-react";
import { AccessOnboardingWizard } from "@/components/AccessOnboardingWizard";
import { AirlockFlowCanvas } from "@/components/shared/AirlockFlowCanvas";
import { AirlockPanel } from "@/components/shared/AirlockPanel";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/context/LanguageContext";
import { AIRLOCK_QUERY_KEYS, useWhatIfMutation } from "@/hooks/useAirlockQueries";
import { applyOnboardingSeedPack, TopologyResponse } from "@/lib/api";
import { applyDagreLayout } from "@/lib/dagreLayout";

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
}

const KIND_BORDER: Record<string, string> = {
  user: "#E05A10",
  agent: "#A4BCFD",
  role: "#FEC84B",
  jit: "#75E0A7",
  gateway: "#E05A10",
  asset: "#B42318",
};

function renderKindIcon(kind: string) {
  switch (kind) {
    case "user":
      return <User className="size-3.5 text-dutchOrange" />;
    case "agent":
      return <Bot className="size-3.5 text-info" />;
    case "role":
    case "jit":
      return <KeyRound className="size-3.5 text-warning" />;
    case "gateway":
      return <Server className="size-3.5 text-dutchOrange" />;
    default:
      return <Database className="size-3.5 text-danger" />;
  }
}

const AirlockNode = memo(
  ({ data }: NodeProps<Node<AirlockNodeData>>) => {
    const borderColor = KIND_BORDER[data.kind] || "var(--border-hairline)";
    return (
      <div
        style={{
          borderColor: data.highlighted ? "#E05A10" : borderColor,
          opacity: data.dimmed ? 0.35 : 1,
        }}
        className={`flex w-[244px] flex-col gap-1.5 rounded-lg border-2 bg-surface px-3 py-2 text-left shadow-card transition-opacity ${
          data.highlighted ? "ring-2 ring-dutchOrange/50" : ""
        }`}
      >
        <Handle type="target" position={Position.Left} className="!bg-dutchOrange" />
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 text-[11px] font-semibold text-primary">
            {renderKindIcon(data.kind)}
            <span className="truncate">{data.label}</span>
          </div>
          <span className="shrink-0 whitespace-nowrap rounded bg-subtle px-1.5 py-0.5 font-mono text-[9px] text-muted">
            {data.zone}
          </span>
        </div>
        {(data.protocol || data.auth_mode) && (
          <div className="flex flex-wrap gap-1">
            {data.protocol && (
              <span className="rounded border border-hairline bg-canvas px-1.5 py-0.5 text-[9px] text-secondary">
                {data.protocol}
              </span>
            )}
            {data.auth_mode && (
              <span className="rounded border border-hairline bg-canvas px-1.5 py-0.5 text-[9px] text-muted">
                {data.auth_mode}
              </span>
            )}
          </div>
        )}
        <Handle type="source" position={Position.Right} className="!bg-dutchOrange" />
      </div>
    );
  },
  (prev, next) =>
    prev.data.label === next.data.label &&
    prev.data.zone === next.data.zone &&
    prev.data.protocol === next.data.protocol &&
    prev.data.auth_mode === next.data.auth_mode &&
    prev.data.highlighted === next.data.highlighted &&
    prev.data.dimmed === next.data.dimmed
);
AirlockNode.displayName = "AirlockNode";

const NODE_TYPES = { airlock: AirlockNode };

export function AccessPathsPreview({
  topology,
  selectedNodeId,
  onSelectNode,
}: AccessPathsPreviewProps) {
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const [useDagre, setUseDagre] = useState(true);
  const whatIfMutation = useWhatIfMutation();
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

  const connectedSet = useMemo(() => {
    if (!topology || !selectedNodeId) return null;
    const ids = new Set<string>([selectedNodeId]);
    const forward = new Set<string>([selectedNodeId]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const edge of topology.edges) {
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
      for (const edge of topology.edges) {
        if (backward.has(edge.target) && !backward.has(edge.source)) {
          backward.add(edge.source);
          ids.add(edge.source);
          changed = true;
        }
      }
    }
    return ids;
  }, [topology, selectedNodeId]);

  const flowEdges: Edge[] = useMemo(() => {
    if (!topology) return [];
    return topology.edges.map((edge) => {
      const active = connectedSet
        ? connectedSet.has(edge.source) && connectedSet.has(edge.target)
        : true;
      return {
        id: edge.id,
        source: edge.source,
        target: edge.target,
        label: edge.label,
        animated: edge.animated && active,
        style: {
          stroke: active ? "#E05A10" : "var(--border-hairline)",
          strokeWidth: active ? 2 : 1,
          opacity: active ? 1 : 0.3,
        },
        labelStyle: {
          fill: active ? "var(--text-primary)" : "var(--text-muted)",
          fontSize: 10,
          fontWeight: active ? 600 : 400,
        },
        labelBgStyle: { fill: "var(--bg-surface)" },
      };
    });
  }, [topology, connectedSet]);

  const flowNodes: Node<AirlockNodeData>[] = useMemo(() => {
    if (!topology) return [];
    const base = topology.nodes.map((node) => ({
      id: node.id,
      type: "airlock",
      position: node.position,
      data: {
        ...node.data,
        highlighted: connectedSet ? connectedSet.has(node.id) : false,
        dimmed: connectedSet ? !connectedSet.has(node.id) : false,
      },
    }));
    return useDagre ? applyDagreLayout(base, flowEdges, "LR") : base;
  }, [topology, connectedSet, flowEdges, useDagre]);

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
      x: Math.min(event.clientX, typeof window !== "undefined" ? window.innerWidth - 260 : event.clientX),
      y: Math.min(event.clientY, typeof window !== "undefined" ? window.innerHeight - 220 : event.clientY),
    });
  };

  const grficsSeeded = Boolean(topology?.nodes.some((n) => n.id === "ast:grfics-openplc"));

  const handleLoadGrficsPack = async () => {
    setSeedPending(true);
    setSeedError(null);
    setSeedNotice(null);
    try {
      const res = await applyOnboardingSeedPack("grfics_chemical_plant");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.topology }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.assets }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.assetTree }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.accounts }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.workflows }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.policies }),
      ]);
      setSeedNotice(
        `GRFICSv3 Chemical Plant wired (${res.assets_created.length} assets, ${res.blueprint_ids.length} repeatable blueprints).`
      );
      onSelectNode("ast:grfics-openplc");
    } catch (err) {
      setSeedError(err instanceof Error ? err.message : "Failed to load GRFICSv3 Chemical Plant pack.");
    } finally {
      setSeedPending(false);
    }
  };

  const badges = topology ? (
    <>
      <Badge variant="default">
        {t("standingLabel")}: {topology.summary.standing_edges}
      </Badge>
      <Badge variant="success">
        {t("jitLabel")}: {topology.summary.jit_edges}
      </Badge>
    </>
  ) : null;

  const toolbarExtra = (
    <>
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
        What-If Diff
      </Button>
      <Button
        type="button"
        variant={grficsSeeded ? "outline" : "secondary"}
        size="sm"
        disabled={seedPending}
        onClick={() => void handleLoadGrficsPack()}
      >
        <FlaskConical className="size-3.5 text-emerald-500" data-icon="inline-start" />
        {seedPending
          ? "Seeding GRFICSv3..."
          : grficsSeeded
            ? "GRFICSv3 Plant Seeded"
            : "Load GRFICSv3 Plant"}
      </Button>
      <Button asChild type="button" variant="outline" size="sm">
        <Link href="/admin/labs">
          Manage Virtual Labs
        </Link>
      </Button>
      {selectedNodeId && (
        <>
          <Button
            type="button"
            size="sm"
            onClick={() => setWizardState({ nodeId: selectedNodeId, initialStep: 1 })}
          >
            <Sparkles className="size-3.5" data-icon="inline-start" />
            AI Onboard &amp; Test
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => onSelectNode(null)}>
            <X className="size-3.5" data-icon="inline-start" />
            {t("clearSelection")}
          </Button>
        </>
      )}
    </>
  );

  const minimizedPreview =
    topology && topology.choke_points.length > 0 ? (
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1.5 text-xs font-medium text-secondary">
          <ShieldAlert className="size-3.5 text-dutchOrange" />
          {t("chokeTitle")}:
        </span>
        {topology.choke_points.slice(0, 3).map((cp) => (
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
    ) : null;

  const fullscreenContent = (
    <div className="grid flex-1 gap-4 lg:grid-cols-12">
      <div className="lg:col-span-9">
        <AirlockFlowCanvas
          nodes={flowNodes}
          edges={flowEdges}
          nodeTypes={NODE_TYPES}
          onNodeClick={handleNodeClick}
          onNodeContextMenu={handleNodeContextMenu}
          onPaneClick={() => setContextMenu(null)}
          heightClassName="h-[68vh]"
        />
      </div>
      {topology && (
        <div className="flex flex-col gap-4 rounded-md border border-hairline bg-subtle p-4 lg:col-span-3">
          <div className="flex flex-col gap-2">
            <h4 className="flex items-center gap-1.5 text-xs font-semibold text-primary">
              <ShieldAlert className="size-3.5 text-dutchOrange" />
              {t("chokeTitle")}
            </h4>
            <div className="flex flex-col gap-1.5">
              {topology.choke_points.map((cp) => (
                <button
                  key={cp.id}
                  type="button"
                  onClick={() => onSelectNode(cp.id === selectedNodeId ? null : cp.id)}
                  className={`flex w-full items-center justify-between rounded border px-2.5 py-1.5 text-left text-xs transition-colors ${
                    selectedNodeId === cp.id
                      ? "border-dutchOrange bg-surface text-primary"
                      : "border-hairline bg-canvas text-secondary hover:text-primary"
                  }`}
                >
                  <span className="truncate font-medium">{cp.label}</span>
                  <span className="font-mono text-[11px] text-dutchOrange">
                    {cp.centrality.toFixed(2)}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <h4 className="text-xs font-semibold text-primary">{t("samplePathsTitle")}</h4>
            <div className="flex flex-col gap-2 text-[11px] text-secondary">
              {Object.entries(topology.sample_paths).map(([key, chains]) => (
                <div key={key} className="rounded border border-hairline bg-canvas p-2 font-mono">
                  <div className="pb-1 text-[10px] font-semibold uppercase text-muted">{key}</div>
                  {chains.map((chain, idx) => (
                    <div key={idx} className="leading-relaxed text-primary">
                      {chain.join(" → ")}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <AirlockPanel
      icon={<Network className="size-4 text-dutchOrange" />}
      title={t("graphTitle")}
      description={t("graphSubtitle")}
      badges={badges}
      toolbarExtra={toolbarExtra}
      minimizedPreview={minimizedPreview}
      fullscreenContent={fullscreenContent}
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

      <AirlockFlowCanvas
        nodes={flowNodes}
        edges={flowEdges}
        nodeTypes={NODE_TYPES}
        onNodeClick={handleNodeClick}
        onNodeContextMenu={handleNodeContextMenu}
        onPaneClick={() => setContextMenu(null)}
      />

      <p className="text-[11px] text-muted">
        Tip: <strong>Right-click</strong> any asset node (e.g., Substation SCADA HMI or Co-op PLC)
        to open the <strong>AI Access Onboarding Wizard</strong> and run the 6-gate live readiness test.
      </p>

      {contextMenu && (
        <div
          style={{ left: contextMenu.x, top: contextMenu.y }}
          className="fixed z-40 w-60 rounded-lg border border-hairline bg-surface p-1.5 shadow-xl"
          role="menu"
        >
          <div className="border-b border-hairline px-2.5 py-1.5 text-[11px] font-semibold text-primary">
            {contextMenu.label}
          </div>
          <button
            type="button"
            className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-primary hover:bg-subtle"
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
            className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-primary hover:bg-subtle"
            onClick={() => {
              const id = contextMenu.nodeId;
              setContextMenu(null);
              setWizardState({ nodeId: id, initialStep: 5, autoRunTest: true });
            }}
          >
            <FlaskConical className="size-3.5 text-emerald-500" />
            Test Access Path (6 Live Gates)
          </button>
          <button
            type="button"
            className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-secondary hover:bg-subtle"
            onClick={() => {
              const id = contextMenu.nodeId;
              setContextMenu(null);
              whatIfMutation.mutate({ add_edges: [[id, "gw:eu-bastion", "whatif-jit-review"]] });
            }}
          >
            <GitCompareArrows className="size-3.5 text-dutchOrange" />
            Simulate What-If Diff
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
