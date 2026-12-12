"use client";

/**
 * ControlStepper & ArchitectureMapWithSteps: interactive 6-control walkthrough paired
 * with the React Flow ArchitectureMap. Auto-cycles smoothly between `Today` (stage 0)
 * and `With Airlock` controls 1–6 while visible in the viewport, pausing cleanly on any click.
 */
import React from "react";
import { Pause, Play } from "lucide-react";
import { useAutoStepInView } from "@/components/airlock/useAutoStepInView";
import { useLanguage } from "@/context/LanguageContext";
import { ArchitectureMap, type ArchitectureMapProps } from "./ArchitectureMap";
import { STEPS } from "./archMapData";
import { BTN_SEC, NOTE } from "./ui";

export type StepperProps = {
  steps?: "short" | "full";
  active: number;
  playing?: boolean;
  running?: boolean;
  tickKey?: number;
  intervalMs?: number;
  onTogglePlay?: () => void;
  onChange: (i: number) => void;
};

export function ControlStepper({
  steps = "short",
  active,
  playing = false,
  running = false,
  tickKey = 0,
  intervalMs = 3600,
  onTogglePlay,
  onChange,
}: StepperProps) {
  const { t } = useLanguage();

  return (
    <div>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        {onTogglePlay ? (
          <button
            type="button"
            className={`${BTN_SEC} min-h-9 gap-2 text-[13px]`}
            onClick={onTogglePlay}
            aria-pressed={playing}
          >
            {playing ? <Pause className="h-3.5 w-3.5 text-dutchOrange" /> : <Play className="h-3.5 w-3.5 text-dutchOrange" />}
            {t(playing ? "al_m_st_pause" : "al_m_st_play")}
          </button>
        ) : null}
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
                on
                  ? "border-dutchOrange shadow-[0_0_0_1px_#E05A10]"
                  : "border-hairline"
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
              {on && running && (
                <span
                  key={`${i}-${tickKey}`}
                  aria-hidden
                  className="quiver-progress absolute bottom-0 left-0 h-[2px] bg-dutchOrange"
                  style={{ animationDuration: `${intervalMs}ms` }}
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const WALK_INTERVAL_MS = 3800;

/**
 * Combines ArchitectureMap with viewport-gated auto-walkthrough across Today (stage 0)
 * and the 6 Airlock controls (stages 1..6).
 */
export function ArchitectureMapWithSteps({
  steps = "short",
  mode: initialMode = "today",
  ...map
}: Omit<ArchitectureMapProps, "highlight" | "onModeChange"> & { steps?: "short" | "full" }) {
  const stageCount = STEPS.length + 1;
  const startStage = initialMode === "today" ? 0 : 1;

  const {
    containerRef,
    active: stage,
    playing,
    running,
    tickKey,
    select,
    togglePlay,
    hoverProps,
  } = useAutoStepInView<HTMLDivElement>({
    count: stageCount,
    intervalMs: WALK_INTERVAL_MS,
    initialIndex: startStage,
    enabled: true,
    loop: true,
  });

  const activeControl = stage === 0 ? -1 : stage - 1;
  const highlight = activeControl >= 0 ? STEPS[activeControl].keys : undefined;
  const currentMode = stage === 0 ? "today" : "airlock";

  return (
    <div ref={containerRef} {...hoverProps}>
      <ArchitectureMap
        {...map}
        mode={currentMode}
        highlight={highlight}
        onModeChange={(nextMode) => select(nextMode === "today" ? 0 : 1)}
        onSelect={() => {
          if (stage > 0) select(0);
        }}
      />
      <ControlStepper
        steps={steps}
        active={activeControl}
        playing={playing}
        running={running && activeControl >= 0}
        tickKey={tickKey}
        intervalMs={WALK_INTERVAL_MS}
        onTogglePlay={togglePlay}
        onChange={(ctrlIndex) => {
          if (ctrlIndex < 0) select(0);
          else select(ctrlIndex + 1);
        }}
      />
    </div>
  );
}
