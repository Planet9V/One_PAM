"use client";

/**
 * ControlStepper: the six controls every session passes, in order (mockup j3.js STEPS). Pick one, or play them all;
 * each lights its boxes on the ArchitectureMap. "short" shows each control's sentence; "full" opens its detail list.
 * ArchitectureMapWithSteps puts the two together, as the launch and product pages use them.
 */
import React, { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/context/LanguageContext";
import { useReducedMotionSafe } from "@/components/airlock/useReducedMotionSafe";
import { ArchitectureMap, type ArchitectureMapProps } from "./ArchitectureMap";
import { STEPS } from "./archMapData";
import { BTN_SEC, NOTE } from "./ui";

export type StepperProps = {
  steps?: "short" | "full";
  /** The chosen control, 0 to 5, or -1 for none. */
  active: number;
  onChange: (i: number) => void;
};

export function ControlStepper({ steps = "short", active, onChange }: StepperProps) {
  const { t } = useLanguage();
  const reduce = useReducedMotionSafe();
  const [playing, setPlaying] = useState(false);
  const cur = useRef(active);
  cur.current = active;

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      if (cur.current >= STEPS.length - 1) {
        setPlaying(false);
        return;
      }
      onChange(cur.current + 1);
    }, reduce ? 1400 : 2300);
    return () => window.clearInterval(id);
  }, [playing, reduce, onChange]);

  const play = () => {
    if (playing) return setPlaying(false);
    onChange(0);
    setPlaying(true);
  };

  return (
    <div>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button type="button" className={`${BTN_SEC} min-h-9 text-[13px]`} onClick={play} aria-pressed={playing}>
          {t(playing ? "al_m_st_pause" : "al_m_st_play")}
        </button>
        <span className={NOTE}>{t("al_m_st_note")}</span>
      </div>
      <div className={`mt-5 grid gap-1.5 ${steps === "short" ? "lg:grid-cols-3 lg:gap-2.5" : ""}`} role="group" aria-label={t("al_m_st_aria")}>
        {STEPS.map((s, i) => {
          const on = active === i;
          return (
            <button
              key={i}
              type="button"
              aria-pressed={on}
              data-step={i}
              onClick={() => {
                setPlaying(false);
                onChange(on && steps === "short" ? -1 : i);
              }}
              className={`group grid min-h-14 grid-cols-[34px_1fr] gap-3 rounded-[14px] border bg-surface px-3.5 py-3 text-left transition-[border-color,box-shadow] duration-200 ${on ? "border-dutchOrange shadow-[0_0_0_1px_#E05A10]" : "border-hairline"}`}
            >
              <span className={`grid h-[30px] w-[30px] place-items-center rounded-full border-[1.5px] border-dutchOrange font-mono text-[12px] ${on ? "bg-action text-white" : "text-[var(--al-accent-ink)]"}`}>{i + 1}</span>
              <span>
                <b className="block text-[14.5px] text-primary">{t(`al_m_st_${i + 1}_t`)}</b>
                <span className="mt-0.5 block text-[13.5px] text-secondary">{t(`al_m_st_${i + 1}_s`)}</span>
                {steps === "full" && on && (
                  <span className="mt-2.5 block border-t border-hairline pt-2.5 text-[13px] text-secondary">
                    {Array.from({ length: s.items }, (_, j) => (
                      <span key={j} className="relative block py-[3px] pl-4 before:absolute before:left-0 before:top-3 before:h-0.5 before:w-[7px] before:bg-dutchOrange">
                        {t(`al_m_st_${i + 1}_l${j + 1}`)}
                      </span>
                    ))}
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** The map with the six controls under it: a chosen control lights its boxes; switching the view clears it. */
export function ArchitectureMapWithSteps({ steps = "short", ...map }: Omit<ArchitectureMapProps, "highlight" | "onModeChange"> & { steps?: "short" | "full" }) {
  const [active, setActive] = useState(-1);
  const highlight = active >= 0 ? STEPS[active].keys : undefined;
  return (
    <div>
      <ArchitectureMap {...map} highlight={highlight} onModeChange={() => setActive(-1)} onSelect={() => setActive(-1)} />
      <ControlStepper steps={steps} active={active} onChange={setActive} />
    </div>
  );
}
