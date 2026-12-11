"use client";

/**
 * CostTrajectory (Figure 4): cumulative spend at the end of each year, one line per platform and the floor, with a
 * year scrubber and a Play button. Every point is cumulative() of the data module (year 1 is the paper's first-year
 * outlay, each later year adds a quarter of the renewals and a fifth of infrastructure and staff time), so years 2 to
 * 4 are computed, never read off the chart. The first render is year 5, wide layout; the client re-measures. Under
 * reduced motion Play steps one year per press instead of running a timer.
 */
import React, { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/context/LanguageContext";
import { COSTS, cumulative } from "@/lib/airlock/whitepaper";
import { fill, num, usd, usdk } from "@/lib/airlock/format";
import { useReducedMotionSafe } from "@/components/airlock/useReducedMotionSafe";
import { WithCites } from "./Cite";
import { CAP, CHIP, FIG_LABEL, PLATE, PLATE_HEAD } from "./ui";
import { COST_MAX, COST_ROWS, rowColor, rowShort } from "./costRows";
import { fmtLang } from "./useInViewOnce";

const YEARS = [1, 2, 3, 4, 5] as const;
const cum = (id: (typeof COST_ROWS)[number], n: number) => cumulative(id.cost, n);
const MEDIAN_CLUSTER = (["delinea", "beyondtrust", "teleport", "claroty"] as const).map((id) => cumulative(COSTS[id], 5));

export function CostTrajectory({ fig, compact = false }: { fig?: string; compact?: boolean }) {
  const { t, language } = useLanguage();
  const lang = fmtLang(language);
  const reduce = useReducedMotionSafe();
  const [yr, setYr] = useState(5);
  const [wide, setWide] = useState(false);
  const [playing, setPlaying] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const id = React.useId();

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      if (el.clientWidth) setWide(el.clientWidth > 620);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);

  const stop = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    setPlaying(false);
  };
  const play = () => {
    stop();
    // Reduced motion: no timer; each press steps one year at once (1, 2, ... 5, then 1 again).
    if (reduce) {
      setYr((y) => (y >= 5 ? 1 : y + 1));
      return;
    }
    let n = 1;
    setYr(1);
    setPlaying(true);
    timer.current = setInterval(() => {
      n += 1;
      setYr(n);
      if (n >= 5) stop();
    }, 750);
  };

  const W = wide ? 780 : 360;
  const H = wide ? (compact ? 300 : 360) : 280;
  const L = 48, R = wide ? 190 : 14, T = 14, B = 28;
  const x = (i: number) => L + ((W - L - R) * i) / 4;
  const y = (v: number) => T + (H - T - B) * (1 - v / COST_MAX);
  const k1 = (v: number) => `$${num(v / 1000, 1, lang)}k`;
  const grid = Array.from({ length: 6 }, (_, i) => (COST_MAX / 5) * i);
  const labels = COST_ROWS.map((r) => ({ r, y: y(cum(r, 5)) })).sort((a, b) => a.y - b.y);
  for (let i = 1; i < labels.length; i++) if (labels[i].y - labels[i - 1].y < 14) labels[i].y = labels[i - 1].y + 14;
  const sorted = [...COST_ROWS].sort((a, b) => cum(a, yr) - cum(b, yr));
  const top = Math.max(...COST_ROWS.map((r) => cum(r, 5)));
  const air = COST_ROWS[0];
  const cyber = COST_ROWS.find((r) => r.id === "cyberark")!;
  const floorRow = COST_ROWS.find((r) => r.id === "floor")!;
  const diy = COST_ROWS.find((r) => r.id === "diy")!;

  return (
    <div className={PLATE} data-testid="al-traj">
      <div className={PLATE_HEAD}>
        <span className={FIG_LABEL}>
          {fig ? `${fig} · ` : ""}
          {t("al_c_traj_label")}
        </span>
        <button type="button" className={CHIP} onClick={playing ? stop : play} aria-pressed={playing}>
          {playing ? t("al_c_pause") : t("al_c_traj_play")}
        </button>
      </div>
      <div ref={box}>
        <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full overflow-visible" role="img" aria-label={t("al_c_traj_aria")}>
          {grid.map((v) => (
            <g key={v}>
              <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} style={{ stroke: "var(--border-hairline)" }} />
              <text x={L - 6} y={y(v) + 4} textAnchor="end" className="font-mono" style={{ fill: "var(--text-muted)", fontSize: 11 }}>
                {v ? usdk(v, lang).replace(/[.,]00M$/, "M") : "$0"}
              </text>
            </g>
          ))}
          {YEARS.map((n, i) => (
            <text key={n} x={x(i)} y={H - 8} textAnchor="middle" className="font-mono" style={{ fill: "var(--text-muted)", fontSize: 11 }}>
              {fill(t("al_c_traj_y"), { n })}
            </text>
          ))}
          <line x1={x(yr - 1)} x2={x(yr - 1)} y1={T} y2={H - B} style={{ stroke: "var(--text-secondary)" }} strokeDasharray="3 3" />
          {COST_ROWS.map((r) => (
            <polyline
              key={r.id}
              fill="none"
              points={YEARS.map((n, i) => `${x(i)},${y(cum(r, n))}`).join(" ")}
              style={{ stroke: rowColor(r.id) }}
              strokeWidth={r.id === "airlock" ? 3 : 1.8}
              strokeDasharray={r.id === "floor" ? "4 3" : undefined}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ))}
          {COST_ROWS.map((r) => (
            <circle
              key={r.id}
              data-dot={r.id}
              cx={x(yr - 1)}
              cy={y(cum(r, yr))}
              r={r.id === "airlock" ? 5 : 4}
              style={{ fill: r.id === "airlock" ? "var(--color-accent)" : "var(--al-comp)", stroke: "var(--bg-surface)" }}
              strokeWidth={2}
            />
          ))}
          {wide
            ? labels.map((l) => (
                <text key={l.r.id} x={W - R + 10} y={l.y + 4} style={{ fill: l.r.id === "airlock" ? "var(--text-primary)" : "var(--text-secondary)", fontSize: 11.5, fontWeight: l.r.id === "airlock" ? 700 : 400 }}>
                  {rowShort(l.r, t)} {usdk(cum(l.r, 5), lang)}
                </text>
              ))
            : [
                { k: "c", text: cyber.short, v: top, dy: 16, air: false },
                { k: "m", text: t("al_c_traj_median_cluster"), v: Math.max(...MEDIAN_CLUSTER), dy: -10, air: false },
                { k: "a", text: air.short, v: cum(air, 5), dy: 16, air: true },
              ].map((l) => (
                <text key={l.k} x={x(4) - 6} y={y(l.v) + l.dy} textAnchor="end" style={{ fill: l.air ? "var(--text-primary)" : "var(--text-secondary)", fontSize: 11.5, fontWeight: l.air ? 700 : 400 }}>
                  {l.text}
                </text>
              ))}
        </svg>
      </div>

      <div className="mt-3.5 flex flex-wrap items-center gap-3">
        <label htmlFor={`${id}-yr`} className="font-mono text-[12px] text-secondary">
          {fill(t("al_c_traj_year"), { n: yr })}
        </label>
        <input
          id={`${id}-yr`}
          type="range"
          min={1}
          max={5}
          step={1}
          value={yr}
          onChange={(e) => {
            stop();
            setYr(Number(e.target.value));
          }}
          className="h-8 min-w-[160px] flex-1 accent-dutchOrange"
          aria-label={t("al_c_traj_year_aria")}
        />
      </div>

      <div className="mt-4 grid gap-1.5" aria-live="polite" data-testid="al-traj-list">
        {sorted.map((r) => {
          const v = cum(r, yr);
          const a = r.id === "airlock";
          return (
            <div key={r.id} className={`grid grid-cols-[110px_1fr_78px] items-center gap-2.5 text-[12.5px] sm:grid-cols-[130px_1fr_84px] ${a ? "font-bold text-primary" : "text-secondary"}`} data-yr={r.id}>
              <span className="truncate">{rowShort(r, t)}</span>
              <span>
                <span className="block h-2.5 rounded-r" style={{ width: `${Math.max(1, (v / top) * 100)}%`, background: a ? "var(--color-accent)" : "var(--al-comp)", transition: reduce ? "none" : "width .5s" }} />
              </span>
              <span className="text-right font-mono">{k1(v)}</span>
            </div>
          );
        })}
      </div>

      <p className={CAP}>
        <WithCites
          text={fill(t("al_c_traj_cap"), {
            floor: usdk(cum(floorRow, 5), lang),
            diy: usdk(cum(diy, 5), lang),
            lo: usdk(Math.min(...MEDIAN_CLUSTER), lang),
            hi: usdk(Math.max(...MEDIAN_CLUSTER), lang),
            cyber: usdk(cum(cyber, 5), lang),
            y1: usd(cum(air, 1), lang),
            per: usd(cum(air, 2) - cum(air, 1), lang),
            total: usdk(cum(air, 5), lang),
          })}
        />
      </p>
    </div>
  );
}
