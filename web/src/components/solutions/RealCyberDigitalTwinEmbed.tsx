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
 * same-origin frame within a cohesive obsidian viewport and CDT provenance bar.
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
      className="border-b border-white/[0.08] bg-[#07080A] py-24 text-[#F4F5F7]"
    >
      <div className="mx-auto max-w-7xl px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-[#F06418]">
              EIGENIA CYBER DIGITAL TWIN (CDT) · LIVE 3D FACILITY WALKTHROUGH
            </p>
            <h2 className="mt-2 font-display text-3xl font-bold leading-[1.08] tracking-[-0.025em] text-[#F4F5F7] sm:text-5xl">
              Airlock controls every hand.{" "}
              <span className="not-italic text-[#F06418]">The Cyber Digital Twin proves why.</span>
            </h2>
            <p className="mt-3 text-base leading-relaxed text-[#A1A7B3]">
              Explore our full-facility 3D reference models—including the{" "}
              <strong className="font-semibold text-[#F4F5F7]">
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
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors duration-200 cursor-pointer ${
                  selectedId === model.id
                    ? "border-[#F06418] bg-[#E05A10]/15 text-white"
                    : "border-white/[0.1] bg-[#11141A] text-[#A1A7B3] hover:border-white/25 hover:text-white"
                }`}
              >
                <Box className="size-3.5 text-[#F06418]" />
                {model.shortLabel}
              </button>
            ))}
          </div>
        </div>

        {/* Obsidian Architectural Viewport Hosting Real CDT Standalone Engine */}
        <div className="mt-8 overflow-hidden rounded-2xl border border-white/[0.1] bg-[#0B0D12] shadow-[0_24px_70px_-20px_rgba(0,0,0,0.75)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-[#11141A] px-4 py-2.5 text-xs text-[#E5E7EB]">
            <div className="flex items-center gap-2.5">
              <span className="size-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
              <span className="font-semibold text-[#F4F5F7]">{active.title}</span>
              <span className="hidden font-mono text-[11px] text-[#737A87] md:inline">
                · {active.statsLabel}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => frameRef.current?.requestFullscreen?.()}
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.05] px-2.5 py-1 text-[11px] font-medium text-[#E5E7EB] transition-colors hover:bg-white/10 cursor-pointer"
              >
                <Maximize2 className="size-3" />
                Fullscreen
              </button>
              <a
                href={active.standaloneUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.05] px-2.5 py-1 text-[11px] font-medium text-[#E5E7EB] transition-colors hover:bg-white/10 cursor-pointer"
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
            className="h-[520px] w-full border-0 bg-[#0B0D12] sm:h-[620px]"
          />

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] bg-[#11141A] px-5 py-3.5 text-xs text-[#A1A7B3]">
            <div className="flex items-center gap-2.5">
              <Sparkles className="size-4 shrink-0 text-[#F06418]" />
              <span>
                <strong className="text-[#F4F5F7]">Eigenia Cyber Digital Twin Integration:</strong>{" "}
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
                className="rounded-full bg-[#E05A10] px-4 text-xs font-semibold text-white hover:bg-[#F06418] cursor-pointer"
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
