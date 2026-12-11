"use client";

import React, { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Box, Maximize2, Sparkles } from "lucide-react";
import { REAL_CDT_MODELS, type CdtModelId } from "@/components/solutions/commercialStoryConfig";
import { Button } from "@/components/ui/button";

interface RealCyberDigitalTwinEmbedProps {
  defaultModelId: CdtModelId;
  onBundleCdtPilot?: (summary: string) => void;
}

/**
 * Embeds Eigenia's genuine full-facility Cyber Digital Twin 3D engines in a sandboxed
 * same-origin frame with full-facility tabs, fullscreen support, and CDT provenance framing.
 */
export function RealCyberDigitalTwinEmbed({
  defaultModelId,
  onBundleCdtPilot,
}: RealCyberDigitalTwinEmbedProps) {
  const [selectedId, setSelectedId] = useState<CdtModelId>(defaultModelId);
  const frameRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    setSelectedId(defaultModelId);
  }, [defaultModelId]);

  const active = REAL_CDT_MODELS.find((m) => m.id === selectedId) ?? REAL_CDT_MODELS[0];

  return (
    <section
      id="cdt-stage"
      className="border-b border-[#e4ddd2] bg-[#f2ede4] py-20 text-[#181614]"
    >
      <div className="mx-auto max-w-6xl px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[#c64405]">
              EIGENIA CYBER DIGITAL TWIN (CDT) · LIVE 3D FACILITY WALKTHROUGH
            </p>
            <h2 className="mt-2 font-serif text-4xl font-normal leading-[1.06] tracking-tight text-[#141210] sm:text-5xl">
              Airlock controls every hand.{" "}
              <span className="not-italic text-[#c64405]">The Cyber Digital Twin proves why.</span>
            </h2>
            <p className="mt-3 text-base leading-relaxed text-[#524d47]">
              Explore our full-facility 3D reference models—including the{" "}
              <strong className="font-semibold text-[#141210]">
                Electric Cooperative with Zone-5 PAM &amp; Zone-6 Data Diode
              </strong>
              —interactive directly in your browser.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {REAL_CDT_MODELS.map((model) => (
              <button
                key={model.id}
                type="button"
                onClick={() => setSelectedId(model.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                  selectedId === model.id
                    ? "border-[#c64405] bg-[#141210] text-white shadow-sm"
                    : "border-[#d8d1c6] bg-white text-[#524d47] hover:border-[#141210] hover:text-[#141210]"
                }`}
              >
                <Box className="size-3.5 text-[#e05a10]" />
                {model.shortLabel}
              </button>
            ))}
          </div>
        </div>

        {/* Clean Dark Architectural Viewport Hosting Real CDT Standalone Engine */}
        <div className="mt-8 overflow-hidden rounded-2xl border border-[#141210]/15 bg-[#0b0d12] shadow-[0_24px_60px_-15px_rgba(20,18,16,0.22)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#12151b] px-4 py-2.5 text-xs text-zinc-200">
            <div className="flex items-center gap-2.5">
              <span className="size-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
              <span className="font-semibold text-white">{active.title}</span>
              <span className="hidden font-mono text-[11px] text-zinc-400 md:inline">
                · {active.statsLabel}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => frameRef.current?.requestFullscreen?.()}
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition hover:bg-white/10"
              >
                <Maximize2 className="size-3" />
                Fullscreen
              </button>
              <a
                href={active.standaloneUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition hover:bg-white/10"
              >
                Open Full 3D Explorer
                <ArrowUpRight className="size-3" />
              </a>
            </div>
          </div>

          <iframe
            ref={frameRef}
            key={active.embedUrl}
            src={active.embedUrl}
            title={active.title}
            loading="lazy"
            allow="fullscreen"
            className="h-[520px] w-full border-0 bg-[#0b0d12] sm:h-[620px]"
          />

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 bg-[#12151b] px-5 py-3.5 text-xs text-zinc-300">
            <div className="flex items-center gap-2.5">
              <Sparkles className="size-4 shrink-0 text-[#e5a952]" />
              <span>
                <strong className="text-white">Eigenia Cyber Digital Twin Integration:</strong>{" "}
                {active.cdtPitch}
              </span>
            </div>
            {onBundleCdtPilot ? (
              <Button
                type="button"
                size="sm"
                onClick={() =>
                  onBundleCdtPilot(
                    `Requesting joint Eigenia Airlock + Eigenia OneWay + Cyber Digital Twin walkthrough (${active.title}).`
                  )
                }
              >
                Bundle Airlock + CDT Twin
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
