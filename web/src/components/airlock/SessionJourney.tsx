"use client";

/**
 * SessionJourney: 7-step end-to-end session walkthrough with viewport-gated auto-progression,
 * animated step progress indicator, keyboard arrow navigation, and instant manual override.
 */
import React, { useRef } from "react";
import { Pause, Play } from "lucide-react";
import { useAutoStepInView } from "@/components/airlock/useAutoStepInView";
import { useLanguage } from "@/context/LanguageContext";
import { fill } from "@/lib/airlock/format";
import { JOURNEY_ART, type ArtTone } from "./journeyArt";
import { BTN_SEC, CHIP, FIG_LABEL } from "./ui";

export const JOURNEY_STEPS = JOURNEY_ART.length;
export const JOURNEY_MS = 3200;
const TONE: Record<ArtTone, string> = {
  "": "",
  w: "text-white",
  g: "text-[#75E0A7]",
  o: "text-[#FF8A4C]",
};

export function SessionJourney() {
  const { t } = useLanguage();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const {
    containerRef,
    active: cur,
    playing,
    running,
    tickKey,
    select,
    togglePlay,
    hoverProps,
  } = useAutoStepInView<HTMLDivElement>({
    count: JOURNEY_STEPS,
    intervalMs: JOURNEY_MS,
    initialIndex: 0,
    enabled: true,
    loop: true,
  });

  const pick = (i: number) => {
    const normalized = ((i % JOURNEY_STEPS) + JOURNEY_STEPS) % JOURNEY_STEPS;
    select(normalized);
  };

  const onKey = (e: React.KeyboardEvent, i: number) => {
    const next =
      e.key === "ArrowRight" || e.key === "ArrowDown"
        ? i + 1
        : e.key === "ArrowLeft" || e.key === "ArrowUp"
          ? i - 1
          : null;
    if (next === null) return;
    e.preventDefault();
    const n = ((next % JOURNEY_STEPS) + JOURNEY_STEPS) % JOURNEY_STEPS;
    pick(n);
    tabs.current[n]?.focus();
  };

  return (
    <div
      ref={containerRef}
      {...hoverProps}
      className="grid gap-5 lg:grid-cols-[minmax(0,300px)_minmax(0,1fr)]"
      data-testid="al-journey"
      data-step={cur}
    >
      <div>
        <div className="grid gap-1" role="tablist" aria-label={t("al_j_sj_steps")}>
          {Array.from({ length: JOURNEY_STEPS }, (_, i) => {
            const active = cur === i;
            return (
              <button
                key={i}
                ref={(el) => {
                  tabs.current[i] = el;
                }}
                type="button"
                role="tab"
                id={`al-sj-tab-${i}`}
                aria-selected={active}
                aria-controls="al-sj-panel"
                tabIndex={active ? 0 : -1}
                onClick={() => pick(i)}
                onKeyDown={(e) => onKey(e, i)}
                className={`relative grid min-h-[46px] cursor-pointer grid-cols-[34px_1fr] items-center gap-3 overflow-hidden rounded-[10px] px-2 py-1.5 text-left transition-colors duration-200 ${
                  active ? "bg-[var(--al-accent-soft)]" : "hover:bg-subtle"
                }`}
              >
                <span
                  className={`flex h-[30px] w-[30px] items-center justify-center rounded-full border font-mono text-[12px] ${
                    active
                      ? "border-dutchOrange bg-dutchOrange text-white font-semibold"
                      : i < cur
                        ? "border-dutchOrange text-dutchOrange"
                        : "border-hairline text-muted"
                  }`}
                >
                  {i + 1}
                </span>
                <b className={`text-[14px] ${active ? "text-primary" : "text-secondary"}`}>
                  {t(`al_j_sj_${i}_t`)}
                </b>
                {active && running && (
                  <span
                    key={`${cur}-${tickKey}`}
                    aria-hidden
                    className="quiver-progress absolute bottom-0 left-0 h-[2px] bg-dutchOrange"
                    style={{ animationDuration: `${JOURNEY_MS}ms` }}
                  />
                )}
              </button>
            );
          })}
        </div>
        <div className="mt-3.5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={`${BTN_SEC} min-h-9 gap-1.5 text-[13px]`}
            onClick={togglePlay}
            data-testid="al-sj-play"
          >
            {playing ? (
              <Pause className="h-3.5 w-3.5 text-dutchOrange" />
            ) : (
              <Play className="h-3.5 w-3.5 text-dutchOrange" />
            )}
            {playing ? t("al_j_sj_pause") : t("al_j_sj_play")}
          </button>
          <button
            type="button"
            className={CHIP}
            aria-label={t("al_j_sj_prev")}
            onClick={() => pick(cur - 1)}
          >
            ←
          </button>
          <button
            type="button"
            className={CHIP}
            aria-label={t("al_j_sj_next")}
            onClick={() => pick(cur + 1)}
          >
            →
          </button>
        </div>
      </div>

      <div
        key={cur}
        id="al-sj-panel"
        role="tabpanel"
        aria-labelledby={`al-sj-tab-${cur}`}
        aria-live="polite"
        className="tr-in min-w-0 rounded-[1.5rem] border border-hairline bg-surface p-5 shadow-plate sm:p-6"
      >
        <span className={FIG_LABEL}>
          {fill(t("al_j_sj_step"), {
            n: cur + 1,
            total: JOURNEY_STEPS,
            name: t(`al_j_sj_${cur}_t`),
          })}
        </span>
        <h4 className="mt-2 font-sans text-[1.35rem] font-semibold tracking-tight leading-snug text-primary">
          {t(`al_j_sj_${cur}_h`)}
        </h4>
        <p className="mt-2 text-[15px] leading-relaxed text-secondary">
          {t(`al_j_sj_${cur}_b`)}
        </p>
        <pre
          className="mt-4 overflow-x-auto whitespace-pre-wrap break-words rounded-xl border border-hairline bg-[#0B0C0E] p-4 font-mono text-[12px] leading-[1.7] text-[#D4D4D8]"
          data-testid="al-sj-art"
        >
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
