"use client";

/**
 * IdiotIndexDial (Complexity Idiot Index [2], Figure 1): each platform's five-year cost as a multiple of the commodity
 * floor, on one scale from zero to the largest multiple (an HTML track in the site's bar idiom; owner, 4 Dec 2026: no bespoke
 * line art). Pick a platform to move the marker. First render shows Airlock;
 * after hydration the needle swings from the floor to Airlock once, never under reduced motion.
 */
import React, { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/context/LanguageContext";
import { AIRLOCK_PRICING, FLOOR, FLOOR_TOTAL, PLATFORMS } from "@/lib/airlock/whitepaper";
import { fill, num, pct0, times, usd } from "@/lib/airlock/format";
import { useReducedMotionSafe } from "@/components/airlock/useReducedMotionSafe";
import { Cites, WithCites } from "./Cite";
import { CHIP, FIG_LABEL, NOTE, PLATE, PLATE_HEAD } from "./ui";
import { COST_MAX, COST_ROWS, FTE_SHARE, rowName, type CostRowId } from "./costRows";
import { fmtLang, useInViewOnce } from "./useInViewOnce";

const MAX = Math.ceil(Math.max(...COST_ROWS.map((r) => r.multiple)));
const TICKS = [1, 3, 6, 9, 12, 15, 18].filter((m) => m <= MAX);
/** Where a multiple sits on the scale, in per cent of its length. */
const at = (m: number) => `${(Math.min(m, MAX) / MAX) * 100}%`;
/** The commercial band: from the cheapest of the five suites to the dearest. */
const SUITES = COST_ROWS.filter((r) => r.id !== "airlock" && r.id !== "floor" && r.id !== "diy");
const BAND_LO = Math.min(...SUITES.map((r) => r.multiple));

export function IdiotIndexDial({ fig }: { fig?: string }) {
  const { t, language } = useLanguage();
  const lang = fmtLang(language);
  const reduce = useReducedMotionSafe();
  const [cur, setCur] = useState<CostRowId>("airlock");
  const root = useRef<HTMLDivElement>(null);
  const [snap, setSnap] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  // The swing: jump to the floor without a transition, then sweep to Airlock.
  useInViewOnce(
    root,
    () => {
      if (typeof requestAnimationFrame === "undefined") return;
      setSnap(true);
      setCur("floor");
      requestAnimationFrame(() => requestAnimationFrame(() => setSnap(false)));
      timer.current = setTimeout(() => setCur((c) => (c === "floor" ? "airlock" : c)), 350);
    },
    !reduce,
  );

  const r = COST_ROWS.find((x) => x.id === cur)!;
  const air = cur === "airlock";
  const above = r.total - FLOOR_TOTAL;
  const vsFloor =
    above < 0
      ? fill(t("al_c_dial_below"), { v: usd(-above, lang) })
      : above === 0
        ? t("al_c_dial_at")
        : fill(t("al_c_dial_above"), { v: usd(above, lang), p: pct0(above / r.total, lang) });
  const note = () => {
    if (air) return <WithCites text={fill(t("al_c_dial_note_air"), { fte: usd(FLOOR.fte5y, lang), monthly: usd(AIRLOCK_PRICING.monthly, lang) })} />;
    if (cur === "floor") return <WithCites text={fill(t("al_c_dial_note_floor"), { infra: usd(FLOOR.infra5y, lang), share: num(FTE_SHARE, 2, lang), fte: usd(FLOOR.fte5y, lang) })} />;
    const p = PLATFORMS.find((x) => x.id === cur)!;
    return (
      <>
        {fill(t("al_c_dial_driver"), { d: p.driver })} <Cites refs={p.refs} />
      </>
    );
  };
  const airMult = COST_ROWS[0].multiple;

  return (
    <div ref={root} className={PLATE} data-testid="al-dial">
      <div className={PLATE_HEAD}>
        <span className={FIG_LABEL}>
          {fig ?? t("al_c_dial_fig")} · {fill(t("al_c_dial_label"), { floor: usd(FLOOR_TOTAL, lang) })}
        </span>
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-center lg:gap-10">
        {/* the scale: one track from zero to the largest multiple, the site's bar idiom (no drawn gauge) */}
        <div role="img" aria-label={fill(t("al_c_dial_aria"), { max: times(MAX, lang) })} data-testid="al-dial-scale">
          <div className="relative pb-7 pt-12">
            <div className="relative h-5 rounded-full bg-[var(--al-comp-soft)]">
              <i className="absolute inset-y-0 left-0 rounded-l-full bg-action" style={{ width: at(airMult) }} />
              <i className="absolute inset-y-0 rounded-r-full bg-[var(--al-comp)] opacity-55" style={{ left: at(BAND_LO), right: 0 }} />
              {COST_ROWS.map((p) => (
                <i key={p.id} className={`absolute -inset-y-1 w-[3px] -translate-x-1/2 rounded-full ring-2 ring-[var(--bg-surface)] ${p.id === "airlock" ? "bg-primary" : "bg-secondary"}`} style={{ left: at(p.multiple) }} />
              ))}
            </div>
            <div
              data-needle={cur}
              className="pointer-events-none absolute top-0 flex -translate-x-1/2 flex-col items-center"
              style={{ left: at(r.multiple), transition: reduce || snap ? "none" : "left .9s cubic-bezier(.32,.72,0,1)" }}
            >
              <span className={`whitespace-nowrap rounded-full px-2.5 py-1 font-mono text-[11px] font-semibold ${air ? "bg-action text-white" : "bg-primary text-[var(--bg-surface)]"}`}>{times(r.multiple, lang)}</span>
              <span className={`h-[42px] w-0.5 ${air ? "bg-action" : "bg-primary"}`} />
            </div>
            {TICKS.map((m) => (
              <span key={m} className="absolute bottom-0 -translate-x-1/2 font-mono text-[11px] text-muted" style={{ left: at(m) }}>
                {times(m, lang).replace(/[.,]0x$/, "x")}
              </span>
            ))}
          </div>
          <p className="mt-3 font-mono text-[11px] text-muted">{fill(t("al_c_dial_floor_note"), { one: times(1, lang) })}</p>
        </div>

        <div>
          <div className="flex flex-wrap gap-2" role="group" aria-label={t("al_c_platform")}>
            {COST_ROWS.map((p) => (
              <button key={p.id} type="button" className={CHIP} aria-pressed={cur === p.id} onClick={() => setCur(p.id)} data-p={p.id}>
                <span className="inline-block h-2 w-2 rounded-full" style={{ background: p.id === "airlock" ? "var(--color-accent)" : p.id === "floor" ? "var(--al-floor)" : "var(--al-comp)" }} aria-hidden />
                {rowName(p, t)}
              </button>
            ))}
          </div>
          <div className="mt-6" aria-live="polite">
            <div className={`font-mono text-[clamp(3rem,2rem+5vw,5.2rem)] font-bold leading-none tracking-[-0.05em] ${air ? "text-[var(--al-accent-ink)]" : "text-primary"}`} data-testid="al-dial-read">
              {times(r.multiple, lang)}
            </div>
            <div className="mt-1.5 font-semibold text-primary">{rowName(r, t)}</div>
          </div>
          <div className="mt-3.5 flex h-3.5 overflow-hidden rounded-full bg-[var(--al-comp-soft)]" aria-hidden>
            <i className="block" style={{ width: `${(Math.min(FLOOR_TOTAL, r.total) / COST_MAX) * 100}%`, background: "var(--al-floor)", transition: reduce ? "none" : "width .8s" }} />
            <b
              className="block border-l-2 border-[var(--bg-surface)]"
              style={{ width: `${(Math.max(0, above) / COST_MAX) * 100}%`, background: air ? "var(--color-accent)" : "var(--al-comp)", transition: reduce ? "none" : "width .8s" }}
            />
          </div>
          <dl className="mt-3.5 grid grid-cols-[auto_1fr] gap-x-3.5 gap-y-1 text-[13.5px]">
            <dt className="text-muted">{t("al_c_dial_cost")}</dt>
            <dd className="text-right font-mono font-medium text-primary" data-testid="al-dial-cost">{usd(r.total, lang)}</dd>
            <dt className="text-muted">{t("al_c_dial_floor")}</dt>
            <dd className="text-right font-mono font-medium text-primary">{usd(FLOOR_TOTAL, lang)}</dd>
            <dt className="text-muted">{t("al_c_dial_against")}</dt>
            <dd className="text-right font-mono font-medium text-primary">{vsFloor}</dd>
          </dl>
          <p className={`${NOTE} mt-3`}>{note()}</p>
        </div>
      </div>
    </div>
  );
}
