"use client";

/**
 * ResilienceRadar (Figure 6): six of Table 5's ten dimensions as a radar, one polygon per platform; chips switch
 * platforms on and off, and the last one touched is drawn in solid ink. The table beside it carries every value, so
 * the figure reads without the drawing (and without JavaScript).
 */
import React, { useState, useRef } from "react";
import { useWide } from "./useWide";
import { useLanguage } from "@/context/LanguageContext";
import { RADAR_AXES, SCORES, platform, type PlatformId } from "@/lib/airlock/whitepaper";
import { fill, num } from "@/lib/airlock/format";
import { WithCites } from "./Cite";
import { CAP, CHIP, FIG_LABEL, NOTE, PLATE, PLATE_HEAD } from "./ui";
import { fmtLang } from "./useInViewOnce";

const IDS: PlatformId[] = ["airlock", "diy", "claroty", "teleport", "beyondtrust", "cyberark", "delinea"];
const C = 210;
const R = 140;
const val = (id: PlatformId, ax: number) => SCORES[id][RADAR_AXES[ax].dim];
const pt = (i: number, v: number): [number, number] => {
  const a = ((-90 + i * 60) * Math.PI) / 180;
  // rounded so the server and the browser print the same coordinates (their trig can differ in the last digit)
  return [Math.round((C + ((R * v) / 10) * Math.cos(a)) * 100) / 100, Math.round((C + ((R * v) / 10) * Math.sin(a)) * 100) / 100];
};
const poly = (id: PlatformId) => RADAR_AXES.map((_, i) => pt(i, val(id, i)).join(",")).join(" ");
/** Dimension indexes of Table 5 by meaning, for the caption's figures. */
const D = { safety: 0, simple: 1, tco: 2, sovereign: 3, ai: 5, airgap: 8 } as const;

export function ResilienceRadar({ fig }: { fig?: string }) {
  const { t, language } = useLanguage();
  const lang = fmtLang(language);
  const [on, setOn] = useState<Set<PlatformId>>(() => new Set<PlatformId>(["airlock", "claroty", "cyberark"]));
  const [focus, setFocus] = useState<PlatformId>("cyberark");

  const toggle = (id: PlatformId) => {
    const next = new Set(on);
    if (next.has(id) && (id === focus || id === "airlock")) next.delete(id);
    else {
      next.add(id);
      if (id !== "airlock") setFocus(id);
    }
    setOn(next);
  };
  const order = IDS.filter((i) => on.has(i) && i !== "airlock" && i !== focus)
    .concat(on.has(focus) && focus !== "airlock" ? [focus] : [])
    .concat(on.has("airlock") ? ["airlock"] : []);
  const f1 = (v: number) => num(v, 1, lang);
  const airVals = [D.sovereign, D.tco, D.safety, D.ai, D.airgap].map((d) => SCORES.airlock[d]);

  const root = useRef<HTMLDivElement>(null);
  const wide = useWide(root, 820);
  return (
    <div ref={root} className={PLATE} data-testid="al-radar">
      <div className={PLATE_HEAD}>
        <span className={FIG_LABEL}>
          {fig ? `${fig} · ` : ""}
          {t("al_c_rad_label")}
        </span>
      </div>
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label={t("al_c_rad_shown")}>
        {IDS.map((id) => (
          <button key={id} type="button" className={CHIP} aria-pressed={on.has(id)} onClick={() => toggle(id)} data-t={id}>
            <span className="inline-block h-2 w-2 rounded-full" style={{ background: id === "airlock" ? "var(--color-accent)" : "var(--al-comp)" }} aria-hidden />
            {platform(id).name}
          </button>
        ))}
      </div>
      <div className={`grid gap-5 ${wide ? "grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] items-center" : "grid-cols-[minmax(0,1fr)]"}`}>
        <svg viewBox="-40 16 500 392" className="mx-auto block h-auto w-full max-w-[520px] overflow-visible" role="img" aria-label={t("al_c_rad_aria")}>
          {[2, 4, 6, 8, 10].map((v) => (
            <polygon key={v} points={RADAR_AXES.map((_, i) => pt(i, v).join(",")).join(" ")} fill="none" style={{ stroke: "var(--al-line2)" }} />
          ))}
          {RADAR_AXES.map((a, i) => {
            const [x, y] = pt(i, 10);
            const [lx, ly] = pt(i, 11.6);
            const words = a.label.split(" ");
            const m = Math.ceil(words.length / 2);
            const anchor = Math.abs(lx - C) < 5 ? "middle" : lx > C ? "start" : "end";
            return (
              <g key={a.label}>
                <line x1={C} y1={C} x2={x} y2={y} style={{ stroke: "var(--al-line2)" }} />
                <text x={lx} y={ly - 4} textAnchor={anchor} style={{ fill: "var(--text-secondary)", fontSize: 11.5 }}>
                  <tspan x={lx}>{words.slice(0, m).join(" ")}</tspan>
                  <tspan x={lx} dy={13}>
                    {words.slice(m).join(" ")}
                  </tspan>
                </text>
              </g>
            );
          })}
          {[2, 4, 6, 8, 10].map((v) => (
            <text key={v} x={C + 4} y={C - (R * v) / 10 + 3} className="font-mono" style={{ fill: "var(--text-muted)", fontSize: 9.5 }}>
              {v}
            </text>
          ))}
          {order.map((id) => {
            const air = id === "airlock";
            const f = id === focus;
            const col = air ? "var(--color-accent)" : f ? "var(--text-primary)" : "var(--al-comp)";
            return (
              <g key={id} data-poly={id}>
                <polygon
                  points={poly(id)}
                  style={{ fill: col, fillOpacity: air ? 0.2 : f ? 0.07 : 0.05, stroke: col }}
                  strokeWidth={air ? 3 : f ? 2 : 1.4}
                  strokeLinejoin="round"
                  strokeDasharray={!air && !f ? "4 3" : undefined}
                />
                {(air || f) &&
                  RADAR_AXES.map((a, i) => {
                    const [x, y] = pt(i, val(id, i));
                    return (
                      <circle key={i} cx={x} cy={y} r={air ? 4.5 : 4} style={{ fill: air ? "var(--color-accent)" : "var(--text-primary)", stroke: "var(--bg-surface)" }} strokeWidth={2}>
                        <title>{`${f1(val(id, i))} ${a.label} · ${platform(id).name}`}</title>
                      </circle>
                    );
                  })}
              </g>
            );
          })}
        </svg>
        <div>
          <div className="relative overflow-x-auto">
            <table className="w-full border-collapse text-[12.5px]" data-testid="al-rad-table">
              <thead>
                <tr>
                  <th className="border-b border-hairline px-1.5 py-1.5 text-left text-[10.5px] font-medium text-muted">{t("al_c_platform")}</th>
                  {RADAR_AXES.map((a, i) => (
                    <th key={a.label} title={a.label} className="border-b border-hairline px-1.5 py-1.5 text-right font-mono text-[10.5px] font-medium text-muted">
                      {t(`al_c_rad_h${i}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {IDS.map((id) => (
                  <tr key={id} className={`${id === "airlock" ? "font-bold text-primary" : "text-secondary"} ${on.has(id) ? "" : "opacity-40"}`} data-row={id}>
                    <td className="border-b border-hairline px-1.5 py-1.5">
                      {id === focus && on.has(id) && id !== "airlock" ? "● " : ""}
                      {platform(id).short}
                    </td>
                    {RADAR_AXES.map((a, i) => (
                      <td key={a.label} className="border-b border-hairline px-1.5 py-1.5 text-right font-mono">
                        {f1(val(id, i))}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={`${NOTE} mt-3`}>{t("al_c_rad_note")}</p>
        </div>
      </div>
      <p className={CAP}>
        <WithCites
          text={fill(t("al_c_rad_cap"), {
            lo: f1(Math.min(...airVals)),
            hi: f1(Math.max(...airVals)),
            diyLic: f1(SCORES.diy[D.sovereign]),
            diyTco: f1(SCORES.diy[D.tco]),
            diySafe: f1(SCORES.diy[D.safety]),
            diyAi: f1(SCORES.diy[D.ai]),
            tpSimple: f1(SCORES.teleport[D.simple]),
            tpSafe: f1(SCORES.teleport[D.safety]),
          })}
        />
      </p>
    </div>
  );
}
