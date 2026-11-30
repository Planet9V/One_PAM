import dagre from "@dagrejs/dagre";
import type { Edge, Node } from "@xyflow/react";

export function applyDagreLayout<T extends Record<string, unknown>>(
  nodes: Node<T>[],
  edges: Edge[],
  direction: "LR" | "TB" = "LR"
): Node<T>[] {
  if (nodes.length === 0) return [];
  const graph = new dagre.graphlib.Graph();
  graph.setDefaultEdgeLabel(() => ({}));
  graph.setGraph({ rankdir: direction, nodesep: 42, ranksep: 110 });

  for (const node of nodes) {
    graph.setNode(node.id, { width: 224, height: 76 });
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
        x: Math.round(pos.x - 112),
        y: Math.round(pos.y - 38),
      },
    };
  });
}
