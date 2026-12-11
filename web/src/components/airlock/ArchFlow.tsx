"use client";

/**
 * The ArchitectureMap as a React Flow drawing, the site's own way to draw a diagram (owner, 4 Dec 2026: shared
 * patterns, no bespoke line art; style follows lp-kit/PamDiagram, dw/DwFitFlow and dw/DwTwinFlow). One drawing in its
 * own units that the camera fits to the plate: who connects on the left, the gate (or Today's "no gate") in the
 * centre, what they reach on the right, the evidence row below. The boxes are the map's own (ArchitectureMap renders
 * them and hands them over through context, so the `nodes` array stays the same object while a selection changes;
 * see DwFitFlow). Wide plates only: below 1000 px of its own width the map shows its stacked figure instead.
 * A small mark travels along a live connection, never under reduced motion or on a hidden hero slide.
 */
import React, { createContext, useContext, useEffect, useMemo, useRef } from "react";
import { BaseEdge, Handle, MarkerType, Position, ReactFlow, ReactFlowProvider, getBezierPath, useReactFlow, type Edge, type EdgeProps, type Node, type NodeProps } from "@xyflow/react";
import "@xyflow/react/dist/base.css";
import { ASSETS, EVIDENCE, IDS, USERS, type MapMode } from "./archMapData";

export type FlowParts = {
  /** One box of the map (a user, a directory, an asset, an evidence target), by its id. */
  box: (k: string) => React.ReactNode;
  /** A column label. */
  label: (k: "users" | "assets" | "ev") => React.ReactNode;
  gate: React.ReactNode;
  today: React.ReactNode;
  /** The line under the evidence row in Today's view. */
  none: React.ReactNode;
};
const PartsCtx = createContext<FlowParts | null>(null);

/** The drawing's measures, full and mini (the hero slide's small map). */
const DIM = {
  full: { W: 1160, side: 300, gate: 392, GH: 526, user: 62, id: 54, asset: 52, ev: 78, gap: 10, lab: 26, evTop: 66, today: 344 },
  mini: { W: 560, side: 150, gate: 196, GH: 216, user: 30, id: 28, asset: 26, ev: 30, gap: 5, lab: 0, evTop: 28, today: 196 },
} as const;
type Dim = (typeof DIM)[keyof typeof DIM];

const ORANGE = "#E8702E";
const DANGER = "#C8402F";
const QUIET = "rgba(140,133,123,0.75)";
const HANDLE = "!h-px !w-px !min-h-0 !min-w-0 !border-0 !bg-transparent !opacity-0";

function Box({ id, data }: NodeProps) {
  const parts = useContext(PartsCtx)!;
  const d = data as { w: number; h: number; top?: string };
  return (
    <div style={{ width: d.w, height: d.h }} className="nodrag nopan flex [&>*]:h-full">
      <Handle id="l" type="target" position={Position.Left} className={HANDLE} />
      <Handle id="t" type="target" position={Position.Top} className={HANDLE} style={d.top ? { left: d.top } : undefined} />
      {parts.box(id)}
      <Handle id="r" type="source" position={Position.Right} className={HANDLE} />
    </div>
  );
}

function IdBox({ data }: NodeProps) {
  const d = data as { w: number; h: number; dim: boolean };
  return (
    <div style={{ width: d.w, height: d.h }} className={`rounded-[13px] border border-dashed border-[var(--al-line2)] transition-opacity ${d.dim ? "opacity-35" : ""}`}>
      <Handle id="r" type="source" position={Position.Right} className={HANDLE} />
    </div>
  );
}

function Centre({ data }: NodeProps) {
  const parts = useContext(PartsCtx)!;
  const d = data as { w: number; h: number; today: boolean; ins: number[]; outs: number[]; evs: number[] };
  return (
    <div style={{ width: d.w, height: d.h }} className="nodrag nopan flex [&>*]:h-full [&>*]:w-full">
      {d.ins.map((y, i) => <Handle key={`i${i}`} id={`in${i}`} type="target" position={Position.Left} className={HANDLE} style={{ top: y }} />)}
      {d.today ? parts.today : parts.gate}
      {d.outs.map((y, i) => <Handle key={`o${i}`} id={`out${i}`} type="source" position={Position.Right} className={HANDLE} style={{ top: y }} />)}
      {d.evs.map((x, i) => <Handle key={`e${i}`} id={`ev${i}`} type="source" position={Position.Bottom} className={HANDLE} style={{ left: x }} />)}
    </div>
  );
}

function Label({ data }: NodeProps) {
  const parts = useContext(PartsCtx)!;
  const d = data as { k: "users" | "assets" | "ev" | "none" };
  return <div className="whitespace-nowrap">{d.k === "none" ? parts.none : parts.label(d.k)}</div>;
}

/** A connection with a small mark travelling along it while it is live (DwTwinFlow's FlowEdge). */
function FlowEdge({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, style, markerEnd, data }: EdgeProps) {
  const d = (data ?? {}) as { pulse?: boolean; r?: number; dur?: number; delay?: number; color?: string };
  const [path] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition });
  return (
    <>
      <BaseEdge id={id} path={path} style={style} markerEnd={markerEnd} />
      {d.pulse && (
        <circle r={d.r ?? 3} fill={d.color ?? ORANGE} className="motion-reduce:hidden">
          <animateMotion dur={`${d.dur ?? 2.8}s`} begin={`${d.delay ?? 0}s`} repeatCount="indefinite" path={path} />
        </circle>
      )}
    </>
  );
}

const nodeTypes = { box: Box, idbox: IdBox, centre: Centre, label: Label };
const edgeTypes = { flow: FlowEdge };

/** Nodes and edges of the drawing (exported for its tests; jsdom has no React Flow layout). */
export function buildArchGraph(mode: MapMode, mini: boolean, animate: boolean): { nodes: Node[]; edges: Edge[]; width: number; height: number } {
  const D: Dim = mini ? DIM.mini : DIM.full;
  const today = mode === "today";
  const fixed = (n: Omit<Node, "data"> & { data?: Record<string, unknown> }, z = 2): Node => ({ data: {}, ...n, zIndex: z, draggable: false, selectable: false, focusable: false });
  const gx = (D.W - D.gate) / 2;
  const ax = D.W - D.side;
  const pad = mini ? 5 : 8;
  // the left column: three users, then the directory and the second factor in their dashed box
  const usersH = USERS.length * D.user + (USERS.length - 1) * D.gap;
  const idH = IDS.length * D.id + (IDS.length - 1) * (D.gap - 4) + pad * 2;
  const leftH = usersH + D.gap + 4 + idH;
  const uy = (D.GH - leftH) / 2 + D.lab / 2;
  const iy = uy + usersH + D.gap + 4;
  const assetsH = ASSETS.length * D.asset + (ASSETS.length - 1) * D.gap;
  const ay = (D.GH - assetsH) / 2 + D.lab / 2;
  const evY = D.GH + D.evTop;
  const evW = (D.W - (EVIDENCE.length - 1) * D.gap) / EVIDENCE.length;
  const userCy = USERS.map((_, i) => uy + i * (D.user + D.gap) + D.user / 2);
  const assetOut = ASSETS.map((_, j) => ((j + 0.5) / ASSETS.length) * D.GH);
  const cw = today ? D.today : D.gate;
  const cx = today ? (D.W - D.today) / 2 : gx;
  const tpad = mini ? 8 : 36;

  const nodes: Node[] = [
    ...USERS.map((u, i) => fixed({ id: u, type: "box", position: { x: 0, y: uy + i * (D.user + D.gap) }, data: { w: D.side, h: D.user } })),
    fixed({ id: "idbox", type: "idbox", position: { x: 0, y: iy }, data: { w: D.side, h: idH, dim: today } }, 1),
    ...IDS.map((k, i) => fixed({ id: k, type: "box", position: { x: pad, y: iy + pad + i * (D.id + D.gap - 4) }, data: { w: D.side - pad * 2, h: D.id } })),
    fixed({ id: "centre", type: "centre", position: { x: cx, y: today ? tpad : 0 }, data: { w: cw, h: today ? D.GH - tpad * 2 : D.GH, today, ins: [...userCy, iy + idH / 2].map((y) => y - (today ? tpad : 0)), outs: assetOut, evs: EVIDENCE.map((_, j) => ((j + 0.5) / EVIDENCE.length) * cw) } }),
    ...ASSETS.map((a, j) => fixed({ id: a, type: "box", position: { x: ax, y: ay + j * (D.asset + D.gap) }, data: { w: D.side, h: D.asset } })),
    ...EVIDENCE.map((e, j) => fixed({ id: e, type: "box", position: { x: j * (evW + D.gap), y: evY }, data: { w: evW, h: D.ev, top: j === 0 && !mini ? "80%" : undefined } })),
  ];
  if (!mini) {
    nodes.push(
      fixed({ id: "l-users", type: "label", position: { x: 0, y: uy - D.lab }, data: { k: "users" } }),
      fixed({ id: "l-assets", type: "label", position: { x: ax, y: ay - D.lab }, data: { k: "assets" } }),
      fixed({ id: "l-ev", type: "label", position: { x: 0, y: evY - D.lab }, data: { k: "ev" } }),
    );
    if (today) nodes.push(fixed({ id: "l-none", type: "label", position: { x: 0, y: evY + D.ev + 10 }, data: { k: "none" } }));
  }

  const w = mini ? 1.1 : 1.6;
  const arrow = (color: string) => ({ type: MarkerType.ArrowClosed, color, width: mini ? 10 : 14, height: mini ? 10 : 14 });
  const edge = (id: string, source: string, target: string, sh: string, th: string, color: string, extra: Partial<Edge> = {}, data: Record<string, unknown> = {}): Edge => ({
    id, source, target, sourceHandle: sh, targetHandle: th, type: "flow", focusable: false,
    markerEnd: arrow(color), style: { stroke: color, strokeWidth: w }, data: { r: mini ? 2 : 3, ...data }, ...extra,
  });
  const edges: Edge[] = [];
  if (today) {
    // Today: every user reaches every asset directly; the lines pass behind the "no gate" box
    USERS.forEach((u, i) => ASSETS.forEach((a, j) => edges.push(edge(`d-${u}-${a}`, u, a, "r", "l", DANGER, { style: { stroke: DANGER, strokeWidth: mini ? 0.9 : 1.2, strokeDasharray: "5 4", opacity: 0.7 }, markerEnd: (i + j) % 3 === 0 ? arrow(DANGER) : undefined }))));
  } else {
    USERS.forEach((u, i) => edges.push(edge(`in-${u}`, u, "centre", "r", `in${i}`, ORANGE, {}, { pulse: animate, delay: i * 0.5 })));
    edges.push(edge("in-id", "idbox", "centre", "r", `in${USERS.length}`, QUIET, { style: { stroke: QUIET, strokeWidth: mini ? 1 : 1.25, strokeDasharray: "4 4" }, markerEnd: undefined }));
    ASSETS.forEach((a, j) => edges.push(edge(`out-${a}`, "centre", a, `out${j}`, "l", ORANGE, {}, { pulse: animate, delay: 1.2 + j * 0.3, dur: 2.4 })));
    EVIDENCE.forEach((e, j) => edges.push(edge(`ev-${e}`, "centre", e, `ev${j}`, "t", QUIET, { style: { stroke: QUIET, strokeWidth: mini ? 1 : 1.25, strokeDasharray: "4 4" } })));
  }
  const height = evY + D.ev + (today && !mini ? 34 : 0);
  return { nodes, edges, width: D.W, height: Math.max(height, evY + D.ev + (mini ? 0 : 34)) };
}

type ArchFlowProps = { mode: MapMode; mini: boolean; animate: boolean; parts: FlowParts; label: string };

function Graph({ mode, mini, animate, parts, label }: ArchFlowProps) {
  const rf = useReactFlow();
  const wrap = useRef<HTMLDivElement>(null);
  const { nodes, edges, width, height } = useMemo(() => buildArchGraph(mode, mini, animate), [mode, mini, animate]);
  // keep the whole drawing in view as the plate resizes and when the view changes
  useEffect(() => {
    const el = wrap.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const fit = () => void rf.fitView({ padding: 0.01, maxZoom: 1.2, duration: 0 });
    const timer = window.setTimeout(fit, 60);
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => {
      window.clearTimeout(timer);
      ro.disconnect();
    };
  }, [rf, mode]);
  return (
    <div ref={wrap} className="alf w-full" style={{ aspectRatio: `${width} / ${height}` }} data-testid="am-flow">
      <PartsCtx.Provider value={parts}>
        <ReactFlow
          nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} fitView fitViewOptions={{ padding: 0.01, maxZoom: 1.2 }} minZoom={0.2} maxZoom={1.2}
          proOptions={{ hideAttribution: true }}
          nodesDraggable={false} nodesConnectable={false} nodesFocusable={false} edgesFocusable={false} elementsSelectable={false}
          panOnDrag={false} panOnScroll={false} zoomOnScroll={false} zoomOnPinch={false} zoomOnDoubleClick={false} preventScrolling={false}
          aria-label={label}
        />
      </PartsCtx.Provider>
    </div>
  );
}

export default function ArchFlow(props: ArchFlowProps) {
  return (
    <ReactFlowProvider>
      <Graph {...props} />
    </ReactFlowProvider>
  );
}
