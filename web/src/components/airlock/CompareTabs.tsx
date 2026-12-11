"use client";

/**
 * CompareTabs: the launch page's one comparison band in three views (what each one does, the security record, the
 * five-year cost), so the price appears only here and the page does not repeat itself. ARIA tabs with arrow keys;
 * every panel stays in the DOM (hidden), as StoryTabs does, so search, print and tests still read every word.
 * Styled with the Airlock kit's segmented control (ui.ts SEG), larger, since it heads a whole band.
 */
import React, { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { SEG } from "./ui";

export type CompareTab = { key: string; label: string; panel: ReactNode };

export function CompareTabs({ label, tabs, testId }: { label: string; tabs: readonly CompareTab[]; testId?: string }) {
  const base = useId();
  const [active, setActive] = useState(0);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const k = (next + tabs.length) % tabs.length;
    setActive(k);
    refs.current[k]?.focus();
  };
  return (
    <div data-testid={testId}>
      <div role="tablist" aria-label={label} className={`${SEG} max-w-full flex-wrap`}>
        {tabs.map((tab, i) => (
          <button
            key={tab.key}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`${base}-t-${tab.key}`}
            aria-selected={i === active}
            aria-controls={`${base}-p-${tab.key}`}
            tabIndex={i === active ? 0 : -1}
            onClick={() => setActive(i)}
            onKeyDown={(e) => onKey(e, i)}
            className={`min-h-11 rounded-full px-5 text-[14px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--focus-ring)] ${i === active ? "bg-action text-white shadow-sm" : "text-secondary hover:text-primary"}`}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {tabs.map((tab, i) => (
        <div key={tab.key} id={`${base}-p-${tab.key}`} role="tabpanel" aria-labelledby={`${base}-t-${tab.key}`} hidden={i !== active} className="mt-8">
          {tab.panel}
        </div>
      ))}
    </div>
  );
}
