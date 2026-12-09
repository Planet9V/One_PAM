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
        colorMode="dark"
        fitView
        fitViewOptions={{ padding: 0.22 }}
      >
        <Background color="rgba(148, 163, 184, 0.16)" gap={18} size={1} />
        <Controls className="!border-hairline !bg-surface [&>button]:!border-hairline [&>button]:!bg-surface [&>button]:!text-primary [&>button:hover]:!bg-subtle" />
        <MiniMap
          bgColor="#0b111c"
          maskColor="rgba(11, 17, 28, 0.72)"
          nodeColor="#e05a10"
          className="!rounded-md !border !border-hairline !bg-surface"
          pannable
          zoomable
        />
      </ReactFlow>
    </div>
  );
}
