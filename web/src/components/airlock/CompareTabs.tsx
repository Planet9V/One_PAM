"use client";

/**
 * CompareTabs: accessible segmented tab bar with optional viewport-gated auto-cycling
 * (`autoCycle`), animated progress bar on active tab, and `.tr-in` panel entrance transition.
 */
import React, { useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import { Pause, Play } from "lucide-react";
import { useAutoStepInView } from "@/components/airlock/useAutoStepInView";
import { SEG } from "./ui";

export type CompareTab = { key: string; label: string; panel: ReactNode };

export function CompareTabs({
  label,
  tabs,
  testId,
  autoCycle = false,
  intervalMs = 6800,
}: {
  label: string;
  tabs: readonly CompareTab[];
  testId?: string;
  autoCycle?: boolean;
  intervalMs?: number;
}) {
  const base = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const {
    containerRef,
    active,
    playing,
    running,
    tickKey,
    select,
    togglePlay,
    hoverProps,
  } = useAutoStepInView<HTMLDivElement>({
    count: tabs.length,
    intervalMs,
    initialIndex: 0,
    enabled: autoCycle,
    loop: true,
  });

  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const k = (next + tabs.length) % tabs.length;
    select(k);
    refs.current[k]?.focus();
  };

  return (
    <div ref={containerRef} {...hoverProps} data-testid={testId}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label={label} className={`${SEG} max-w-full flex-wrap`}>
          {tabs.map((tab, i) => {
            const isSelected = i === active;
            return (
              <button
                key={tab.key}
                ref={(el) => {
                  refs.current[i] = el;
                }}
                type="button"
                role="tab"
                id={`${base}-t-${tab.key}`}
                aria-selected={isSelected}
                aria-controls={`${base}-p-${tab.key}`}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => select(i)}
                onKeyDown={(e) => onKey(e, i)}
                className={`relative min-h-11 cursor-pointer overflow-hidden rounded-full px-5 text-[14px] font-semibold transition-all duration-300 ease-out-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
                  isSelected
                    ? "bg-dutchOrange text-white shadow-sm"
                    : "text-secondary hover:text-primary"
                }`}
              >
                <span className="relative z-10">{tab.label}</span>
                {autoCycle && isSelected && running && (
                  <span
                    key={`${active}-${tickKey}`}
                    aria-hidden
                    className="quiver-progress absolute bottom-0 left-0 h-[2px] bg-white/70"
                    style={{ animationDuration: `${intervalMs}ms` }}
                  />
                )}
              </button>
            );
          })}
        </div>

        {autoCycle && tabs.length > 1 && (
          <button
            type="button"
            onClick={togglePlay}
            aria-pressed={playing}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-hairline bg-surface px-3 py-1.5 font-mono text-[11px] text-secondary transition-colors hover:border-dutchOrange/60 hover:text-white"
          >
            {playing ? (
              <Pause className="h-3 w-3 text-dutchOrange" />
            ) : (
              <Play className="h-3 w-3 text-dutchOrange" />
            )}
            <span>{playing ? "Auto-tour on" : "Auto-tour paused"}</span>
          </button>
        )}
      </div>

      {tabs.map((tab, i) => (
        <div
          key={i === active ? `${tab.key}-active-${active}` : tab.key}
          id={`${base}-p-${tab.key}`}
          role="tabpanel"
          aria-labelledby={`${base}-t-${tab.key}`}
          hidden={i !== active}
          className={`mt-8 ${i === active ? "tr-in" : ""}`}
        >
          {tab.panel}
        </div>
      ))}
    </div>
  );
}
