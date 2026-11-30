import type { Edge, Node } from "@xyflow/react";
import { describe, expect, it } from "vitest";
import { applyDagreLayout } from "../dagreLayout";

describe("applyDagreLayout", () => {
  it("computes non-overlapping left-to-right coordinates for connected nodes", () => {
    const nodes: Node<{ label: string }>[] = [
      { id: "a", position: { x: 0, y: 0 }, data: { label: "User" } },
      { id: "b", position: { x: 0, y: 0 }, data: { label: "Role" } },
      { id: "c", position: { x: 0, y: 0 }, data: { label: "Asset" } },
    ];
    const edges: Edge[] = [
      { id: "e1", source: "a", target: "b" },
      { id: "e2", source: "b", target: "c" },
    ];
    const laidOut = applyDagreLayout(nodes, edges, "LR");
    expect(laidOut).toHaveLength(3);
    expect(laidOut[0].position.x).toBeLessThan(laidOut[1].position.x);
    expect(laidOut[1].position.x).toBeLessThan(laidOut[2].position.x);
  });
});
