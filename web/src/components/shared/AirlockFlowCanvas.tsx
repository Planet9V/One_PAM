"use client";

import React, { useEffect, useRef } from "react";
import {
  Background,
  Controls,
  type DefaultEdgeOptions,
  Edge,
  MarkerType,
  MiniMap,
  Node,
  NodeMouseHandler,
  NodeTypes,
  ReactFlow,
  useReactFlow,
} from "@xyflow/react";
import { useTheme } from "@/context/ThemeContext";

const DEFAULT_EDGE_OPTIONS: DefaultEdgeOptions = {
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

function FitViewOnChange({ fitViewKey }: { fitViewKey?: string | number }) {
  const { fitView } = useReactFlow();
  const prevKeyRef = useRef<string | number | undefined>(fitViewKey);

  useEffect(() => {
    if (fitViewKey === undefined || prevKeyRef.current === fitViewKey) return;
    prevKeyRef.current = fitViewKey;
    const frame = window.requestAnimationFrame(() => {
      void fitView({ padding: 0.22, duration: 240 });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [fitView, fitViewKey]);

  return null;
}

interface AirlockFlowCanvasProps {
  nodes: Node[];
  edges: Edge[];
  nodeTypes: NodeTypes;
  onNodeClick?: NodeMouseHandler;
  onNodeContextMenu?: NodeMouseHandler;
  onPaneClick?: (event: React.MouseEvent) => void;
  heightClassName?: string;
  fitViewKey?: string | number;
  defaultEdgeOptions?: DefaultEdgeOptions;
  emptyState?: React.ReactNode;
}

export function AirlockFlowCanvas({
  nodes,
  edges,
  nodeTypes,
  onNodeClick,
  onNodeContextMenu,
  onPaneClick,
  heightClassName = "h-[480px]",
  fitViewKey,
  defaultEdgeOptions = DEFAULT_EDGE_OPTIONS,
  emptyState,
}: AirlockFlowCanvasProps) {
  const { theme } = useTheme();
  const isDark = theme === "dark";

  return (
    <div
      className={`relative ${heightClassName} w-full overflow-hidden rounded-xl border border-hairline bg-canvas`}
    >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        defaultEdgeOptions={defaultEdgeOptions}
        onNodeClick={onNodeClick}
        onNodeContextMenu={onNodeContextMenu}
        onPaneClick={onPaneClick}
        colorMode={isDark ? "dark" : "light"}
        minZoom={0.2}
        maxZoom={1.6}
        fitView
        fitViewOptions={{ padding: 0.22 }}
      >
        <FitViewOnChange fitViewKey={fitViewKey} />
        <Background
          color={isDark ? "rgba(148, 163, 184, 0.16)" : "rgba(20, 23, 31, 0.09)"}
          gap={18}
          size={1}
        />
        <Controls />
        <MiniMap nodeColor="#e05a10" pannable zoomable />
      </ReactFlow>
      {nodes.length === 0 && emptyState && (
        <div className="pointer-events-auto absolute inset-0 flex items-center justify-center bg-canvas/75 p-6">
          {emptyState}
        </div>
      )}
    </div>
  );
}
