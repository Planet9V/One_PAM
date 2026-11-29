"use client";

import React, { useMemo } from "react";
import { Background, Controls, Edge, Node, ReactFlow } from "@xyflow/react";
import { Network, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useLanguage } from "@/context/LanguageContext";
import { TopologyResponse } from "@/lib/api";

interface AccessPathsPreviewProps {
  topology: TopologyResponse | null;
}

const KIND_BORDER: Record<string, string> = {
  user: "#E05A10",
  agent: "#A4BCFD",
  role: "#FEC84B",
  jit: "#75E0A7",
  gateway: "#E05A10",
  asset: "#B42318",
};

export function AccessPathsPreview({ topology }: AccessPathsPreviewProps) {
  const { t } = useLanguage();

  const flowNodes: Node[] = useMemo(() => {
    if (!topology) return [];
    return topology.nodes.map((node) => ({
      id: node.id,
      position: node.position,
      data: {
        label: `${node.data.label} (${node.data.zone})`,
      },
      style: {
        background: "var(--bg-surface)",
        color: "var(--text-primary)",
        border: `1.5px solid ${KIND_BORDER[node.data.kind] || "var(--border-hairline)"}`,
        borderRadius: "8px",
        padding: "8px 10px",
        fontSize: "11px",
        fontWeight: 500,
        width: 195,
      },
    }));
  }, [topology]);

  const flowEdges: Edge[] = useMemo(() => {
    if (!topology) return [];
    return topology.edges.map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      label: edge.label,
      animated: edge.animated,
      style: { stroke: "#E05A10", strokeWidth: 1.5 },
      labelStyle: { fill: "var(--text-secondary)", fontSize: 10 },
      labelBgStyle: { fill: "var(--bg-surface)" },
    }));
  }, [topology]);

  return (
    <Card className="lg:col-span-7">
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Network className="h-4 w-4 text-dutchOrange" />
            {t("graphTitle")}
          </CardTitle>
          <CardDescription>{t("graphSubtitle")}</CardDescription>
        </div>
        {topology && (
          <div className="flex flex-wrap gap-2">
            <Badge variant="default">
              {t("standingLabel")}: {topology.summary.standing_edges}
            </Badge>
            <Badge variant="success">
              {t("jitLabel")}: {topology.summary.jit_edges}
            </Badge>
          </div>
        )}
      </CardHeader>

      <div className="h-[380px] w-full overflow-hidden rounded-md border border-hairline bg-canvas">
        <ReactFlow nodes={flowNodes} edges={flowEdges} fitView>
          <Background gap={18} size={1} />
          <Controls />
        </ReactFlow>
      </div>

      {topology && topology.choke_points.length > 0 && (
        <div className="mt-4">
          <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-secondary">
            <ShieldAlert className="h-3.5 w-3.5 text-dutchOrange" />
            {t("chokeTitle")}
          </p>
          <div className="flex flex-wrap gap-2">
            {topology.choke_points.map((cp) => (
              <Badge key={cp.id} variant="accent">
                {cp.label} · {cp.centrality.toFixed(2)}
              </Badge>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}
