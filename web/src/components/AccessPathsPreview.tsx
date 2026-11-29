"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Background,
  Controls,
  Edge,
  Handle,
  Node,
  NodeProps,
  Position,
  ReactFlow,
} from "@xyflow/react";
import {
  Bot,
  ChevronDown,
  ChevronUp,
  Database,
  KeyRound,
  Maximize2,
  Minimize2,
  Network,
  Server,
  ShieldAlert,
  User,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useLanguage } from "@/context/LanguageContext";
import { TopologyResponse } from "@/lib/api";

type ViewMode = "minimized" | "standard" | "fullscreen";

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
      return <User className="h-3.5 w-3.5 text-dutchOrange" />;
    case "agent":
      return <Bot className="h-3.5 w-3.5 text-info" />;
    case "role":
    case "jit":
      return <KeyRound className="h-3.5 w-3.5 text-warning" />;
    case "gateway":
      return <Server className="h-3.5 w-3.5 text-dutchOrange" />;
    default:
      return <Database className="h-3.5 w-3.5 text-danger" />;
  }
}

function AirlockNode({ data }: NodeProps<Node<AirlockNodeData>>) {
  const borderColor = KIND_BORDER[data.kind] || "var(--border-hairline)";
  return (
    <div
      style={{
        borderColor: data.highlighted ? "#E05A10" : borderColor,
        opacity: data.dimmed ? 0.35 : 1,
      }}
      className={`w-[220px] rounded-lg border-2 bg-surface px-3 py-2 text-left shadow-card transition-opacity ${
        data.highlighted ? "ring-2 ring-dutchOrange/50" : ""
      }`}
    >
      <Handle type="target" position={Position.Left} className="!bg-dutchOrange" />
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-primary">
          {renderKindIcon(data.kind)}
          <span className="truncate">{data.label}</span>
        </div>
        <span className="rounded bg-subtle px-1.5 py-0.5 font-mono text-[9px] text-muted">
          {data.zone}
        </span>
      </div>
      {(data.protocol || data.auth_mode) && (
        <div className="mt-1.5 flex flex-wrap gap-1">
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
}

const NODE_TYPES = { airlock: AirlockNode };

export function AccessPathsPreview({
  topology,
  selectedNodeId,
  onSelectNode,
}: AccessPathsPreviewProps) {
  const { t } = useLanguage();
  const [viewMode, setViewMode] = useState<ViewMode>("standard");

  useEffect(() => {
    if (viewMode !== "fullscreen") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setViewMode("standard");
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [viewMode]);

  const connectedSet = useMemo(() => {
    if (!topology || !selectedNodeId) return null;
    const ids = new Set<string>([selectedNodeId]);
    let changed = true;
    // Propagate downstream and upstream reachability for clean subgraph highlight
    const forward = new Set<string>([selectedNodeId]);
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

  const flowNodes: Node<AirlockNodeData>[] = useMemo(() => {
    if (!topology) return [];
    return topology.nodes.map((node) => {
      const isHighlighted = connectedSet ? connectedSet.has(node.id) : false;
      const isDimmed = connectedSet ? !connectedSet.has(node.id) : false;
      return {
        id: node.id,
        type: "airlock",
        position: node.position,
        data: {
          ...node.data,
          highlighted: isHighlighted,
          dimmed: isDimmed,
        },
      };
    });
  }, [topology, connectedSet]);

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

  const wrapperClass =
    viewMode === "fullscreen"
      ? "fixed inset-4 z-50 overflow-y-auto shadow-2xl"
      : "w-full";

  return (
    <div className={wrapperClass}>
      <Card className="h-full">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Network className="h-4 w-4 text-dutchOrange" />
              {t("graphTitle")}
            </CardTitle>
            <CardDescription>{t("graphSubtitle")}</CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {topology && (
              <>
                <Badge variant="default">
                  {t("standingLabel")}: {topology.summary.standing_edges}
                </Badge>
                <Badge variant="success">
                  {t("jitLabel")}: {topology.summary.jit_edges}
                </Badge>
              </>
            )}
            {selectedNodeId && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onSelectNode(null)}
              >
                <X className="h-3.5 w-3.5" />
                {t("clearSelection")}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                setViewMode((prev) => (prev === "minimized" ? "standard" : "minimized"))
              }
            >
              {viewMode === "minimized" ? (
                <>
                  <ChevronDown className="h-3.5 w-3.5" />
                  {t("expand")}
                </>
              ) : (
                <>
                  <ChevronUp className="h-3.5 w-3.5" />
                  {t("minimize")}
                </>
              )}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                setViewMode((prev) => (prev === "fullscreen" ? "standard" : "fullscreen"))
              }
            >
              {viewMode === "fullscreen" ? (
                <>
                  <Minimize2 className="h-3.5 w-3.5" />
                  {t("exitFullscreen")}
                </>
              ) : (
                <>
                  <Maximize2 className="h-3.5 w-3.5" />
                  {t("fullscreen")}
                </>
              )}
            </Button>
          </div>
        </CardHeader>

        {viewMode === "minimized" ? (
          topology &&
          topology.choke_points.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="flex items-center gap-1.5 text-xs font-medium text-secondary">
                <ShieldAlert className="h-3.5 w-3.5 text-dutchOrange" />
                {t("chokeTitle")}:
              </span>
              {topology.choke_points.slice(0, 3).map((cp) => (
                <button
                  key={cp.id}
                  type="button"
                  onClick={() => {
                    onSelectNode(cp.id === selectedNodeId ? null : cp.id);
                    setViewMode("standard");
                  }}
                >
                  <Badge variant={selectedNodeId === cp.id ? "danger" : "accent"}>
                    {cp.label} · {cp.centrality.toFixed(2)}
                  </Badge>
                </button>
              ))}
            </div>
          )
        ) : (
          <div
            className={`grid gap-4 ${
              viewMode === "fullscreen" ? "lg:grid-cols-12" : "grid-cols-1"
            }`}
          >
            <div
              className={`${
                viewMode === "fullscreen" ? "h-[74vh] lg:col-span-9" : "h-[430px]"
              } w-full overflow-hidden rounded-md border border-hairline bg-canvas`}
            >
              <ReactFlow
                nodes={flowNodes}
                edges={flowEdges}
                nodeTypes={NODE_TYPES}
                onNodeClick={(_, node) =>
                  onSelectNode(node.id === selectedNodeId ? null : node.id)
                }
                fitView
              >
                <Background gap={18} size={1} />
                <Controls />
              </ReactFlow>
            </div>

            {viewMode === "fullscreen" && topology && (
              <div className="space-y-4 rounded-md border border-hairline bg-subtle p-4 lg:col-span-3">
                <div>
                  <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-primary">
                    <ShieldAlert className="h-3.5 w-3.5 text-dutchOrange" />
                    {t("chokeTitle")}
                  </h4>
                  <div className="space-y-1.5">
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

                <div>
                  <h4 className="mb-2 text-xs font-semibold text-primary">
                    {t("samplePathsTitle")}
                  </h4>
                  <div className="space-y-2 text-[11px] text-secondary">
                    {Object.entries(topology.sample_paths).map(([key, chains]) => (
                      <div
                        key={key}
                        className="rounded border border-hairline bg-canvas p-2 font-mono"
                      >
                        <div className="mb-1 text-[10px] font-semibold uppercase text-muted">
                          {key}
                        </div>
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

            {viewMode === "standard" && topology && topology.choke_points.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="flex items-center gap-1.5 text-xs font-medium text-secondary">
                  <ShieldAlert className="h-3.5 w-3.5 text-dutchOrange" />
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
          </div>
        )}
      </Card>
    </div>
  );
}
