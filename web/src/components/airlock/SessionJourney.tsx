"use client";

/**
 * SessionJourney: one vendor session on one relay, from the request to the sealed record, in seven steps. A tablist
 * (arrow keys move between steps), Play and Pause, previous and next. The console lines are in journeyArt.ts.
 * Play advances every 2.6 s, or 1.2 s under reduced motion; the first render shows step 1.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useLanguage } from "@/context/LanguageContext";
import { useReducedMotionSafe } from "@/components/airlock/useReducedMotionSafe";
import { fill } from "@/lib/airlock/format";
import { JOURNEY_ART, type ArtTone } from "./journeyArt";
import { BTN_SEC, CHIP, FIG_LABEL } from "./ui";

export const JOURNEY_STEPS = JOURNEY_ART.length;
export const JOURNEY_MS = 2600;
export const JOURNEY_MS_REDUCED = 1200;
const TONE: Record<ArtTone, string> = { "": "", w: "text-white", g: "text-[#75E0A7]", o: "text-[#FF8A4C]" };

export function SessionJourney() {
  const { t } = useLanguage();
  const reduce = useReducedMotionSafe();
  const [cur, setCur] = useState(0);
  const [playing, setPlaying] = useState(false);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  const go = useCallback((i: number) => setCur(((i % JOURNEY_STEPS) + JOURNEY_STEPS) % JOURNEY_STEPS), []);

  useEffect(() => {
    if (!playing) return;
    const iv = setInterval(() => {
      setCur((c) => {
        if (c >= JOURNEY_STEPS - 1) {
          setPlaying(false);
          return c;
        }
        return c + 1;
      });
    }, reduce ? JOURNEY_MS_REDUCED : JOURNEY_MS);
    return () => clearInterval(iv);
  }, [playing, reduce]);

  const pick = (i: number) => {
    setPlaying(false);
    go(i);
  };
  const onKey = (e: React.KeyboardEvent, i: number) => {
    const next = e.key === "ArrowRight" || e.key === "ArrowDown" ? i + 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? i - 1 : null;
    if (next === null) return;
    e.preventDefault();
    const n = ((next % JOURNEY_STEPS) + JOURNEY_STEPS) % JOURNEY_STEPS;
    pick(n);
    tabs.current[n]?.focus();
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,300px)_minmax(0,1fr)]" data-testid="al-journey" data-step={cur}>
      <div>
        <div className="grid gap-1" role="tablist" aria-label={t("al_j_sj_steps")}>
          {Array.from({ length: JOURNEY_STEPS }, (_, i) => (
            <button
              key={i}
              ref={(el) => {
                tabs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`al-sj-tab-${i}`}
              aria-selected={cur === i}
              aria-controls="al-sj-panel"
              tabIndex={cur === i ? 0 : -1}
              onClick={() => pick(i)}
              onKeyDown={(e) => onKey(e, i)}
              className={`grid min-h-[46px] grid-cols-[34px_1fr] items-center gap-3 rounded-[10px] px-2 py-1.5 text-left transition-colors duration-150 ${cur === i ? "bg-[var(--al-accent-soft)]" : "hover:bg-subtle"}`}
            >
              <span
                className={`flex h-[30px] w-[30px] items-center justify-center rounded-full border font-mono text-[12px] ${cur === i ? "border-dutchOrange bg-action text-white" : i < cur ? "border-dutchOrange text-[var(--al-accent-ink)]" : "border-hairline text-muted"}`}
              >
                {i + 1}
              </span>
              <b className={`text-[14px] ${cur === i ? "text-primary" : "text-secondary"}`}>{t(`al_j_sj_${i}_t`)}</b>
            </button>
          ))}
        </div>
        <div className="mt-3.5 flex flex-wrap items-center gap-2">
          <button type="button" className={`${BTN_SEC} min-h-9 text-[13px]`} onClick={() => (playing ? setPlaying(false) : (go(0), setPlaying(true)))} data-testid="al-sj-play">
            {playing ? t("al_j_sj_pause") : t("al_j_sj_play")}
          </button>
          <button type="button" className={CHIP} aria-label={t("al_j_sj_prev")} onClick={() => pick(cur - 1)}>
            ←
          </button>
          <button type="button" className={CHIP} aria-label={t("al_j_sj_next")} onClick={() => pick(cur + 1)}>
            →
          </button>
        </div>
      </div>
      <div
        id="al-sj-panel"
        role="tabpanel"
        aria-labelledby={`al-sj-tab-${cur}`}
        aria-live="polite"
        className="min-w-0 rounded-2xl border border-hairline bg-surface p-5 shadow-[var(--shadow-plate)] sm:p-6"
      >
        <span className={FIG_LABEL}>{fill(t("al_j_sj_step"), { n: cur + 1, total: JOURNEY_STEPS, name: t(`al_j_sj_${cur}_t`) })}</span>
        <h4 className="mt-2 font-display font-semibold tracking-tight text-[1.35rem] leading-snug text-primary">{t(`al_j_sj_${cur}_h`)}</h4>
        <p className="mt-2 text-[15px] leading-relaxed text-secondary">{t(`al_j_sj_${cur}_b`)}</p>
        <pre className="mt-4 overflow-x-auto whitespace-pre-wrap break-words rounded-xl bg-[#0E1013] p-4 font-mono text-[12px] leading-[1.7] text-[#D4D4D8]" data-testid="al-sj-art">
          {JOURNEY_ART[cur].map((line, i) => (
            <span key={i} className="block">
              {line.map(([tone, text], j) => (
                <span key={j} className={TONE[tone]}>
                  {text}
                </span>
              ))}
            </span>
          ))}
        </pre>
      </div>
    </div>
  );
}
