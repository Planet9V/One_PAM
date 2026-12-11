"use client";

/**
 * The ArchitectureMap's connector lines and packets. Lines are measured from the rendered nodes after hydration
 * (ResizeObserver when the browser has one, otherwise the window's resize event); the server, print and no-JavaScript
 * views carry the map's static connectors instead (ArchitectureMap, `measured` false). Packets run only when the map
 * is visible, motion is allowed and the browser can measure a path; under reduced motion the lines stand still with
 * arrowheads. Port of the mockup's draw() and tick() (j3.js).
 */
import React, { useEffect, useId, useRef, useState } from "react";
import type { MapMode } from "./archMapData";

type R = { l: number; t: number; r: number; b: number; w: number; h: number; cx: number; cy: number };
type Paths = { ins: string[]; outs: string[]; evs: string[]; dir: string[]; idl: string };
const EMPTY: Paths = { ins: [], outs: [], evs: [], dir: [], idl: "" };

const Hc = (x1: number, y1: number, x2: number, y2: number) => `M${x1},${y1}C${(x1 + x2) / 2},${y1} ${(x1 + x2) / 2},${y2} ${x2},${y2}`;
const Vc = (x1: number, y1: number, x2: number, y2: number) => `M${x1},${y1}C${x1},${(y1 + y2) / 2} ${x2},${(y1 + y2) / 2} ${x2},${y2}`;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

function measure(stage: HTMLElement, mode: MapMode, stack: boolean): Paths {
  const s = stage.getBoundingClientRect();
  const rel = (el: Element | null): R | null => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { l: r.left - s.left, t: r.top - s.top, r: r.right - s.left, b: r.bottom - s.top, w: r.width, h: r.height, cx: r.left - s.left + r.width / 2, cy: r.top - s.top + r.height / 2 };
  };
  const all = (sel: string) => Array.from(stage.querySelectorAll(sel)).map((e) => rel(e)!);
  const us = all("[data-u]");
  const as = all("[data-a]");
  const ug = rel(stage.querySelector("[data-col='users']"));
  const ag = rel(stage.querySelector("[data-col='assets']"));
  const W = s.width;
  if (!ug || !ag || !us.length || !as.length || !W) return EMPTY;
  const p: Paths = { ins: [], outs: [], evs: [], dir: [], idl: "" };
  if (mode === "airlock") {
    const g = rel(stage.querySelector("[data-gate]"));
    const idb = rel(stage.querySelector("[data-idbox]"));
    const ev = rel(stage.querySelector("[data-evrow]"));
    const es = all("[data-e]");
    if (!g) return EMPTY;
    if (stack) {
      [0, 1, 2].forEach((i) => p.ins.push(Vc(ug.l + ((i + 0.5) / 3) * ug.w, ug.b, g.l + ((i + 0.5) / 3) * g.w, g.t)));
      [0, 1, 2].forEach((k) => p.outs.push(Vc(g.l + ((k + 0.5) / 3) * g.w, g.b, ag.l + 24 + ((k + 0.5) / 3) * (ag.w - 24), ag.t)));
      if (ev) es.forEach(() => p.evs.push(`M${g.l + 9},${g.b}L${g.l + 9},${ev.t}`));
    } else {
      us.forEach((u) => p.ins.push(Hc(u.r, u.cy, g.l, clamp(u.cy, g.t + 26, g.b - 26))));
      as.forEach((a, j) => p.outs.push(Hc(g.r, g.t + ((j + 0.5) / as.length) * g.h, a.l, a.cy)));
      es.forEach((e, j) => p.evs.push(Vc(g.l + ((j + 0.5) / es.length) * g.w, g.b, e.cx, e.t)));
      if (idb) p.idl = Hc(idb.r, idb.cy, g.l, clamp(idb.cy, g.t + 26, g.b - 26));
    }
  } else {
    us.forEach((u, i) =>
      as.forEach((a, j) => {
        if (stack) {
          if ((i + j) % 2) return;
          const x1 = ug.l + ((i + 0.5) / 3) * ug.w;
          const x2 = ag.l + ((j + 0.5) / 7) * ag.w;
          const dy = ag.t - ug.b;
          const sw = (((i * 5 + j * 3) % 5) - 2) * 70;
          p.dir.push(`M${x1},${ug.b}C${clamp(x1 + sw, 4, W - 4)},${ug.b + dy * 0.45} ${clamp(x2 - sw, 4, W - 4)},${ag.t - dy * 0.45} ${x2},${ag.t}`);
        } else {
          const dx = a.l - u.r;
          const o1 = (((i * 5 + j * 11) % 7) - 3) * 20;
          const o2 = (((i * 3 + j * 5) % 5) - 2) * 22;
          p.dir.push(`M${u.r},${u.cy}C${u.r + dx * (0.3 + 0.1 * ((i * 7 + j * 3) % 4))},${u.cy + o1} ${a.l - dx * (0.28 + 0.1 * ((i + j * 5) % 4))},${a.cy + o2} ${a.l},${a.cy}`);
        }
      }),
    );
  }
  return p;
}

const NS = "http://www.w3.org/2000/svg";
const ACCENT = "#E05A10";

export function ArchMapLines({
  stageRef,
  mode,
  stack,
  mini,
  animate,
  onMeasured,
  accent = ACCENT,
}: {
  stageRef: React.RefObject<HTMLDivElement | null>;
  mode: MapMode;
  stack: boolean;
  mini: boolean;
  animate: boolean;
  onMeasured: (ok: boolean) => void;
  /** The colour of the lines and packets through the gate (Eigenia orange unless a brand passes its own). */
  accent?: string;
}) {
  const [paths, setPaths] = useState<Paths>(EMPTY);
  const pkRef = useRef<SVGGElement>(null);
  const uid = useId().replace(/:/g, "");

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    let raf = 0;
    const run = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const p = measure(stage, mode, stack);
        setPaths(p);
        onMeasured(p.ins.length + p.dir.length > 0);
      });
    };
    run();
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(run);
      ro.observe(stage);
    } else window.addEventListener("resize", run);
    document.fonts?.ready?.then(run).catch(() => {});
    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      window.removeEventListener("resize", run);
    };
  }, [stageRef, mode, stack, onMeasured]);

  // packets: only with motion allowed, the map on screen, and paths the browser can measure
  useEffect(() => {
    const g = pkRef.current;
    const stage = stageRef.current;
    if (!animate || !g || !stage || !(paths.ins.length || paths.dir.length)) return;
    const probe = document.createElementNS(NS, "path") as SVGPathElement;
    if (typeof probe.getTotalLength !== "function") return;
    let visible = typeof IntersectionObserver === "undefined";
    const io = typeof IntersectionObserver !== "undefined" ? new IntersectionObserver((es) => es.forEach((e) => (visible = e.isIntersecting)), { threshold: 0.05 }) : null;
    io?.observe(stage);
    const ctl = Array.from(stage.querySelectorAll<HTMLElement>("[data-ctl]"));
    const mk = (d: string) => {
      const p = document.createElementNS(NS, "path") as SVGPathElement;
      p.setAttribute("d", d);
      return p;
    };
    const dot = (fill: string) => {
      const c = document.createElementNS(NS, "circle");
      c.setAttribute("r", mini ? "3" : "4.5");
      c.setAttribute("fill", fill);
      c.setAttribute("stroke", "var(--bg-surface)");
      c.setAttribute("stroke-width", "2");
      g.appendChild(c);
      return c;
    };
    const at = (c: SVGCircleElement, p: SVGPathElement, f: number) => {
      const L = p.getTotalLength();
      const q = p.getPointAtLength(L * Math.min(1, f));
      c.setAttribute("cx", String(q.x));
      c.setAttribute("cy", String(q.y));
    };
    type Flow = { ph: number; t: number; a: SVGPathElement; b?: SVGPathElement; e?: SVGPathElement; c: SVGCircleElement; ec?: SVGCircleElement; lit: number };
    let flows: Flow[] = [];
    let last = 0;
    let spawnT = 0;
    const timers: number[] = [];
    const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];
    const spawn = () => {
      if (mode === "airlock") {
        if (!paths.ins.length || !paths.outs.length) return;
        flows.push({ ph: 0, t: 0, a: mk(pick(paths.ins)), b: mk(pick(paths.outs)), e: paths.evs.length ? mk(pick(paths.evs)) : undefined, c: dot(accent), lit: -1 });
      } else if (paths.dir.length) flows.push({ ph: 9, t: 0, a: mk(pick(paths.dir)), c: dot("var(--danger)"), lit: -1 });
    };
    let raf = requestAnimationFrame(function tick(now) {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(60, now - (last || now));
      last = now;
      if (!visible) return;
      spawnT -= dt;
      if (spawnT <= 0 && flows.length < (mode === "airlock" ? 4 : 7)) {
        spawn();
        spawnT = mode === "airlock" ? 1250 : 420;
      }
      flows = flows.filter((f) => {
        f.t += dt;
        if (f.ph === 9) {
          at(f.c, f.a, f.t / 1900);
          if (f.t < 1900) return true;
          f.c.remove();
          return false;
        }
        if (f.ph === 0) {
          at(f.c, f.a, f.t / 850);
          if (f.t >= 850) {
            f.ph = 1;
            f.t = 0;
            f.c.style.opacity = "0";
          }
        } else if (f.ph === 1) {
          const k = Math.floor(f.t / 210);
          if (k !== f.lit && k < ctl.length) {
            f.lit = k;
            const el = ctl[k];
            el.dataset.lit = "true";
            timers.push(window.setTimeout(() => delete el.dataset.lit, 430));
          }
          if (f.t >= 210 * ctl.length) {
            f.ph = 2;
            f.t = 0;
            f.c.style.opacity = "1";
            if (f.e) f.ec = dot("var(--al-comp)");
          }
        } else {
          if (f.b) at(f.c, f.b, f.t / 900);
          if (f.ec && f.e) at(f.ec, f.e, f.t / 900);
          if (f.t >= 900) {
            f.c.remove();
            f.ec?.remove();
            return false;
          }
        }
        return true;
      });
    });
    return () => {
      cancelAnimationFrame(raf);
      io?.disconnect();
      timers.forEach(clearTimeout);
      ctl.forEach((el) => delete el.dataset.lit);
      while (g.firstChild) g.removeChild(g.firstChild);
    };
  }, [animate, paths, mode, mini, stageRef, accent]);

  const arrow = animate ? undefined : `url(#ah${uid})`;
  const wire = { fill: "none", stroke: accent, strokeWidth: 1.6, opacity: 0.55, strokeLinecap: "round" as const };
  const ev = { fill: "none", stroke: "var(--al-comp)", strokeWidth: 1.4, strokeDasharray: "2 5", strokeLinecap: "round" as const };
  const direct = { fill: "none", stroke: "var(--danger)", strokeWidth: 1.3, strokeDasharray: "5 4", opacity: 0.6, strokeLinecap: "round" as const };
  const outs = stack ? paths.outs.slice(0, 3) : paths.outs;
  const evs = stack ? paths.evs.slice(0, 1) : paths.evs;
  return (
    <svg className="pointer-events-none absolute inset-0 z-0 h-full w-full overflow-visible" aria-hidden data-testid="am-lines" data-paths={paths.ins.length + paths.dir.length}>
      <defs>
        <marker id={`ah${uid}`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto">
          <path d="M0,0L8,4L0,8z" fill="var(--al-comp)" />
        </marker>
      </defs>
      {mode === "airlock" ? (
        <>
          {paths.idl && <path d={paths.idl} {...ev} strokeWidth={1.3} />}
          {[...paths.ins, ...outs].map((d, i) => (
            <path key={`w${i}`} d={d} {...wire} markerEnd={arrow} />
          ))}
          {evs.map((d, i) => (
            <path key={`e${i}`} d={d} {...ev} markerEnd={arrow} />
          ))}
        </>
      ) : (
        paths.dir.map((d, i) => <path key={`d${i}`} d={d} {...direct} markerEnd={arrow} />)
      )}
      <g ref={pkRef} />
    </svg>
  );
}
