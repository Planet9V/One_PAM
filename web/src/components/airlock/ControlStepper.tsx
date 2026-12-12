"use client";

/**
 * ControlStepper & ArchitectureMapWithSteps: interactive 6-control walkthrough paired
 * with the React Flow ArchitectureMap. Starts calmly on the visitor's chosen view
 * without unexpected auto-switching; clicking "Play the six controls" runs the tour.
 */
import React, { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { useReducedMotionSafe } from "@/components/airlock/useReducedMotionSafe";
import { useLanguage } from "@/context/LanguageContext";
import { ArchitectureMap, type ArchitectureMapProps } from "./ArchitectureMap";
import { STEPS } from "./archMapData";
import { BTN_SEC, NOTE } from "./ui";

const PLAY_MS = 2300;

export type StepperProps = {
  steps?: "short" | "full";
  active: number;
  playing: boolean;
  onTogglePlay: () => void;
  onChange: (i: number) => void;
};

export function ControlStepper({
  steps = "short",
  active,
  playing,
  onTogglePlay,
  onChange,
}: StepperProps) {
  const { t } = useLanguage();

  return (
    <div>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button
          type="button"
          className={`${BTN_SEC} min-h-9 gap-2 text-[13px]`}
          onClick={onTogglePlay}
          aria-pressed={playing}
        >
          {playing ? (
            <Pause className="h-3.5 w-3.5 text-dutchOrange" />
          ) : (
            <Play className="h-3.5 w-3.5 text-dutchOrange" />
          )}
          {t(playing ? "al_m_st_pause" : "al_m_st_play")}
        </button>
        <span className={NOTE}>{t("al_m_st_note")}</span>
      </div>
      <div
        className={`mt-5 grid gap-2 ${steps === "short" ? "lg:grid-cols-3 lg:gap-2.5" : ""}`}
        role="group"
        aria-label={t("al_m_st_aria")}
      >
        {STEPS.map((s, i) => {
          const on = active === i;
          return (
            <button
              key={i}
              type="button"
              aria-pressed={on}
              data-step={i}
              onClick={() => onChange(on && steps === "short" ? -1 : i)}
              className={`group relative grid min-h-14 cursor-pointer grid-cols-[34px_1fr] gap-3 overflow-hidden rounded-[14px] border bg-surface px-3.5 py-3 text-left transition-all duration-300 ease-out-soft hover:border-dutchOrange/50 ${
                on ? "border-dutchOrange shadow-[0_0_0_1px_#E05A10]" : "border-hairline"
              }`}
            >
              <span
                className={`grid h-[30px] w-[30px] place-items-center rounded-full border-[1.5px] border-dutchOrange font-mono text-[12px] transition-colors ${
                  on ? "bg-dutchOrange text-white font-semibold" : "text-dutchOrange"
                }`}
              >
                {i + 1}
              </span>
              <span>
                <b className="block text-[14.5px] font-semibold text-primary">
                  {t(`al_m_st_${i + 1}_t`)}
                </b>
                <span className="mt-0.5 block text-[13.5px] text-secondary">
                  {t(`al_m_st_${i + 1}_s`)}
                </span>
                {steps === "full" && on && (
                  <span className="tr-in mt-2.5 block border-t border-hairline pt-2.5 text-[13px] text-secondary">
                    {Array.from({ length: s.items }, (_, j) => (
                      <span
                        key={j}
                        className="relative block py-[3px] pl-4 before:absolute before:left-0 before:top-3 before:h-0.5 before:w-[7px] before:bg-dutchOrange"
                      >
                        {t(`al_m_st_${i + 1}_l${j + 1}`)}
                      </span>
                    ))}
                  </span>
                )}
              </span>
              {on && playing && (
                <span
                  key={`step-${i}`}
                  aria-hidden
                  className="quiver-progress absolute bottom-0 left-0 h-[2px] bg-dutchOrange"
                  style={{ animationDuration: `${PLAY_MS}ms` }}
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Combines ArchitectureMap with the six interactive control steps. */
export function ArchitectureMapWithSteps({
  steps = "short",
  mode: initialMode = "today",
  ...map
}: Omit<ArchitectureMapProps, "highlight" | "onModeChange"> & { steps?: "short" | "full" }) {
  const reduce = useReducedMotionSafe();
  const [active, setActive] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const curRef = useRef(active);
  curRef.current = active;

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(
      () => {
        if (curRef.current >= STEPS.length - 1) {
          setPlaying(false);
          return;
        }
        setActive(curRef.current + 1);
      },
      reduce ? 1400 : PLAY_MS
    );
    return () => window.clearInterval(id);
  }, [playing, reduce]);

  const highlight = active >= 0 ? STEPS[active].keys : undefined;

  return (
    <div>
      <ArchitectureMap
        {...map}
        mode={initialMode}
        highlight={highlight}
        onModeChange={() => {
          setPlaying(false);
          setActive(-1);
        }}
        onSelect={() => {
          setPlaying(false);
          setActive(-1);
        }}
      />
      <ControlStepper
        steps={steps}
        active={active}
        playing={playing}
        onTogglePlay={() => {
          if (playing) {
            setPlaying(false);
            return;
          }
          setActive(0);
          setPlaying(true);
        }}
        onChange={(idx) => {
          setPlaying(false);
          setActive(idx);
        }}
      />
    </div>
  );
}
