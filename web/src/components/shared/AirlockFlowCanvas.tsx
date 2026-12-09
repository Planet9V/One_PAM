"use client";

import React from "react";
import {
  Background,
  Controls,
  Edge,
  MiniMap,
  Node,
  NodeMouseHandler,
  NodeTypes,
  ReactFlow,
} from "@xyflow/react";

interface AirlockFlowCanvasProps {
  nodes: Node[];
  edges: Edge[];
  nodeTypes: NodeTypes;
  onNodeClick?: NodeMouseHandler;
  onNodeContextMenu?: NodeMouseHandler;
  onPaneClick?: (event: React.MouseEvent) => void;
  heightClassName?: string;
}

export function AirlockFlowCanvas({
  nodes,
  edges,
  nodeTypes,
  onNodeClick,
  onNodeContextMenu,
  onPaneClick,
  heightClassName = "h-[430px]",
}: AirlockFlowCanvasProps) {
  return (
    <div
      className={`${heightClassName} w-full overflow-hidden rounded-md border border-hairline bg-canvas`}
    >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodeClick={onNodeClick}
        onNodeContextMenu={onNodeContextMenu}
        onPaneClick={onPaneClick}
        fitView
      >
        <Background gap={18} size={1} />
        <Controls />
        <MiniMap pannable zoomable />
      </ReactFlow>
    </div>
  );
}
