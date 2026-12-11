"use client";

/**
 * TcoRace (Figures 1 and 3, Table 2): every platform's five-year total for the same facility as a bar, with the
 * commodity floor and the five-suite median as lines; a toggle stacks the five cost layers. The first render is the
 * final state (server, print, no JavaScript); after hydration the bars race in once when the figure comes into view,
 * and on Replay. Under reduced motion they never move: Replay empties them and sets them back at once.
 */
import React, { useCallback, useRef, useState } from "react";
import { useWide } from "./useWide";
import { useLanguage } from "@/context/LanguageContext";
import { AIRLOCK_PRICING, FLOOR_TOTAL, MEDIAN_TOTAL, PAPER, PLATFORMS } from "@/lib/airlock/whitepaper";
import { fill, signedPct, times, usd, usdk } from "@/lib/airlock/format";
import { useReducedMotionSafe } from "@/components/airlock/useReducedMotionSafe";
import { Cites, WithCites } from "./Cite";
import { CAP, CHIP, FIG_LABEL, PLATE, PLATE_HEAD, SEG, SEG_BTN } from "./ui";
import { COST_MAX, COST_ROWS, LAYER_COLOR, LAYER_KEYS, rowColor, rowName, type CostFigRow } from "./costRows";
import { fmtLang, useInViewOnce } from "./useInViewOnce";

/** Horizontal position of a value on the track, leaving room on the right for the value label (--res). */
const at = (v: number) => `calc((100% - var(--res)) * ${v / COST_MAX})`;

export function TcoRace({ fig, compact = false, layers: layersDefault = false }: { fig?: string; compact?: boolean; layers?: boolean }) {
  const { t, language } = useLanguage();
  const lang = fmtLang(language);
  const reduce = useReducedMotionSafe();
  const [layers, setLayers] = useState(layersDefault);
  const [zero, setZero] = useState(false);
  const [animate, setAnimate] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  // The value labels need room beside the longest bar: the figure follows its own width (a page column can be far
  // narrower than the screen) and shows the variance against the median only when it fits, as the mockup did.
  const wide = useWide(root, 900);

  const race = useCallback(() => {
    if (typeof requestAnimationFrame === "undefined") return;
    // Reduced motion: Replay empties the bars and sets them back at full length a moment later, with no transition.
    if (reduce) {
      setAnimate(false);
      setZero(true);
      setTimeout(() => setZero(false), 250);
      return;
    }
    setAnimate(true);
    setZero(true);
    requestAnimationFrame(() => requestAnimationFrame(() => setZero(false)));
  }, [reduce]);
  useInViewOnce(root, race, !reduce);

  const layerLabel = (k: (typeof LAYER_KEYS)[number]) => fill(t(`al_c_layer_${k}`), { fte: usdk(PAPER.basis.fteLoadedPerYear, lang) });
  const driver = (r: CostFigRow) => {
    if (r.id === "airlock") return <WithCites text={fill(t("al_c_drv_airlock"), { install: usd(AIRLOCK_PRICING.install, lang), monthly: usd(AIRLOCK_PRICING.monthly, lang) })} />;
    if (r.id === "floor") return <WithCites text={t("al_c_drv_floor")} />;
    const p = PLATFORMS.find((x) => x.id === r.id)!;
    return (
      <>
        {p.driver} <Cites refs={p.refs} />
      </>
    );
  };
  const variance = (r: CostFigRow) => (Math.abs(r.vsMedian) < 0.0005 ? t("al_c_the_median") : fill(t("al_c_vs_median"), { v: signedPct(r.vsMedian, lang) }));

  return (
    <div ref={root} className={PLATE} data-testid="al-tco">
      <div className={PLATE_HEAD}>
        <span className={FIG_LABEL}>
          {fig ? `${fig} · ` : ""}
          {fill(t("al_c_tco_label"), { ops: PAPER.basis.operators, assets: PAPER.basis.assets })}
        </span>
        <div className="flex flex-wrap gap-2">
          <div className={SEG} role="group" aria-label={t("al_c_view")}>
            <button type="button" className={SEG_BTN} aria-pressed={!layers} onClick={() => { setLayers(false); if (!reduce) race(); }}>
              {t("al_c_totals")}
            </button>
            <button type="button" className={SEG_BTN} aria-pressed={layers} onClick={() => { setLayers(true); if (!reduce) race(); }}>
              {t("al_c_layers")}
            </button>
          </div>
          <button type="button" className={CHIP} onClick={race}>
            {t("al_c_replay")}
          </button>
        </div>
      </div>

      {layers && (
        <ul className="mb-4 flex flex-wrap gap-x-4 gap-y-1.5 text-[12px] text-secondary" data-testid="al-tco-legend">
          {LAYER_KEYS.map((k) => (
            <li key={k} className="inline-flex items-center gap-1.5">
              <i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: LAYER_COLOR[k] }} aria-hidden />
              {layerLabel(k)}
            </li>
          ))}
        </ul>
      )}

      <div className="relative mt-7 grid gap-2.5 [--res:150px] sm:[--res:170px]" style={wide ? ({ "--res": "270px" } as React.CSSProperties) : undefined}>
        {/* floor and median lines, over the track column */}
        <div className="pointer-events-none absolute inset-y-0 left-0 right-0 sm:left-[162px]" aria-hidden>
          {[
            { v: MEDIAN_TOTAL, label: fill(t("al_c_median_line"), { v: usdk(MEDIAN_TOTAL, lang) }), top: true },
            { v: FLOOR_TOTAL, label: fill(t("al_c_floor_line"), { v: usdk(FLOOR_TOTAL, lang) }), top: false },
          ].map((l) => (
            <div key={l.v} className="absolute -top-4 bottom-0 border-l-[1.5px] border-dashed border-[var(--text-secondary)]" style={{ left: at(l.v) }}>
              <span className={`absolute left-1 whitespace-nowrap bg-surface px-1 font-mono text-[10.5px] text-secondary ${l.top ? "-top-2.5" : "-bottom-4"}`}>{l.label}</span>
            </div>
          ))}
        </div>

        {COST_ROWS.map((r, i) => {
          const air = r.id === "airlock";
          const floor = r.id === "floor";
          return (
            <div key={r.id} className="relative grid grid-cols-1 items-center gap-x-3 gap-y-1 sm:grid-cols-[150px_1fr]" data-row={r.id}>
              <div className={`relative z-[1] w-fit bg-surface pr-1 text-[13.5px] leading-tight ${air ? "font-bold text-primary" : "font-medium text-secondary"}`}>
                {air && <span className="mr-1.5 inline-block h-2 w-2 rounded-[2px] bg-dutchOrange" aria-hidden />}
                {rowName(r, t)}
              </div>
              <div className="relative flex h-[30px] items-center">
                <div
                  className="flex h-[26px] min-w-[2px] flex-none overflow-hidden rounded-r"
                  style={{
                    width: zero ? 0 : at(r.total),
                    transition: animate && !reduce ? `width 1.4s cubic-bezier(.32,.72,0,1) ${i * 70}ms` : "none",
                    background: layers ? "none" : floor ? "repeating-linear-gradient(135deg,var(--al-floor) 0 4px,transparent 4px 7px)" : rowColor(r.id),
                    border: !layers && floor ? "1px solid var(--al-floor)" : undefined,
                  }}
                  title={layers ? undefined : `${usd(r.total, lang)} · ${rowName(r, t)} · ${times(r.multiple, lang)}`}
                  data-bar={r.id}
                >
                  {layers &&
                    LAYER_KEYS.filter((k) => r.cost[k] > 0).map((k) => (
                      <i
                        key={k}
                        className="block h-full border-r-2 border-[var(--bg-surface)] last:border-r-0"
                        style={{ width: `${(r.cost[k] / r.total) * 100}%`, background: LAYER_COLOR[k] }}
                        title={`${usd(r.cost[k], lang)} · ${layerLabel(k)} · ${rowName(r, t)}`}
                      />
                    ))}
                </div>
                <span className={`relative z-[1] ml-1 whitespace-nowrap bg-surface px-1 font-mono text-[12.5px] text-primary ${air ? "font-bold" : "font-medium"}`}>
                  {usd(r.total, lang)}{" "}
                  <small className="text-[11.5px] font-normal text-muted">
                    · {times(r.multiple, lang)}
                    <span className={wide ? "" : "sr-only"}> · {variance(r)}</span>
                  </small>
                </span>
              </div>
              {!compact && <div className="relative z-[1] w-fit bg-surface pr-1.5 text-[12px] text-muted sm:col-start-2">{driver(r)}</div>}
            </div>
          );
        })}
      </div>

      <p className={CAP}>
        <WithCites text={fill(t("al_c_tco_cap"), { floor: usd(FLOOR_TOTAL, lang), median: usd(MEDIAN_TOTAL, lang) })} />
      </p>
    </div>
  );
}
