"use client";

import React, { useState } from "react";
import type { BeforeAfterSpec } from "@/components/solutions/commercialStoryConfig";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

/**
 * Interactive split-screen Before/After comparison slider contrasting legacy PAM ELAs
 * and flat VPNs against Eigenia Airlock + Eigenia OneWay unidirectional telemetry.
 */
export function BeforeAfterScrubber({ spec }: { spec: BeforeAfterSpec }) {
  const [splitPct, setSplitPct] = useState(50);

  return (
    <section id="story" className="border-b border-hairline bg-[#090b0e] py-20 text-[#f7f3ed]">
      <div className="mx-auto max-w-7xl px-6">
        <div className="max-w-2xl">
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#e5a952]">
            {spec.eyebrow}
          </p>
          <h2 className="mt-3 font-serif text-4xl font-normal leading-[1.06] tracking-tight sm:text-5xl">
            {spec.headline}
          </h2>
          <p className="mt-4 text-base font-light leading-relaxed text-[#c8c0b4]">{spec.lede}</p>
        </div>

        {/* Interactive Split Stage */}
        <div className="relative mt-10 min-h-[420px] select-none overflow-hidden rounded-2xl border border-white/10 bg-[#12151b]">
          {/* BEFORE pane */}
          <div className="grid min-h-[420px] items-center gap-8 bg-gradient-to-br from-[#1b1113] to-[#0d0e12] p-8 sm:p-11 lg:grid-cols-2">
            <div>
              <Badge variant="danger">{spec.beforeTag}</Badge>
              <h3 className="mt-4 font-serif text-3xl font-normal leading-tight text-white">
                {spec.beforeTitle}
              </h3>
              <ul className="mt-5 space-y-2.5 text-sm text-zinc-300">
                {spec.beforeBullets.map((b) => (
                  <li key={b}>• {b}</li>
                ))}
              </ul>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-7">
              <p className="font-mono text-[11px] uppercase tracking-wider text-rose-400">
                {spec.beforeStatLabel}
              </p>
              <p className="mt-2 font-mono text-4xl font-semibold text-rose-400">
                {spec.beforeStatValue}
              </p>
              <p className="mt-2 text-xs text-zinc-300">{spec.beforeStatNote}</p>
            </div>
          </div>

          {/* AFTER pane (clipped dynamically by slider %) */}
          <div
            style={{ clipPath: `inset(0 0 0 ${splitPct}%)` }}
            className="absolute inset-0 grid min-h-[420px] items-center gap-8 bg-gradient-to-br from-[#0e1915] to-[#10151d] p-8 sm:p-11 lg:grid-cols-2"
          >
            <div>
              <Badge variant="success">{spec.afterTag}</Badge>
              <h3 className="mt-4 font-serif text-3xl font-normal leading-tight text-white">
                {spec.afterTitle}
              </h3>
              <ul className="mt-5 space-y-2.5 text-sm text-zinc-200">
                {spec.afterBullets.map((b) => (
                  <li key={b}>• {b}</li>
                ))}
              </ul>
            </div>
            <div className="rounded-2xl border border-emerald-400/25 bg-white/[0.04] p-7">
              <p className="font-mono text-[11px] uppercase tracking-wider text-emerald-400">
                {spec.afterStatLabel}
              </p>
              <p className="mt-2 font-mono text-4xl font-semibold text-emerald-400">
                {spec.afterStatValue}
              </p>
              <p className="mt-2 text-xs text-zinc-200">{spec.afterStatNote}</p>
            </div>
          </div>

          {/* Visual Handle & Accessible Range Input */}
          <div
            style={{ left: `${splitPct}%` }}
            className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-[#e5a952]"
          >
            <div className="absolute left-1/2 top-1/2 flex size-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-[#e5a952] font-mono text-xs font-bold text-[#090b0e] shadow-xl">
              ⇄
            </div>
          </div>
          <input
            type="range"
            min={10}
            max={90}
            value={splitPct}
            onChange={(e) => setSplitPct(Number(e.target.value))}
            aria-label="Drag to compare Legacy PAM vs Eigenia Airlock"
            className="absolute inset-0 z-20 h-full w-full cursor-ew-resize opacity-0"
          />
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <span className="font-mono text-xs text-zinc-400">
            Drag handle across canvas to inspect the architectural shift
          </span>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant={splitPct >= 80 ? "default" : "outline"}
              onClick={() => setSplitPct(88)}
            >
              Show Before
            </Button>
            <Button
              type="button"
              size="sm"
              variant={splitPct > 20 && splitPct < 80 ? "default" : "outline"}
              onClick={() => setSplitPct(50)}
            >
              Split 50/50
            </Button>
            <Button
              type="button"
              size="sm"
              variant={splitPct <= 20 ? "default" : "outline"}
              onClick={() => setSplitPct(12)}
            >
              Show Airlock + OneWay
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
