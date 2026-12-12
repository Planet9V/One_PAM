"use client";

import React, { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Box, Maximize2, Sparkles } from "lucide-react";
import { EYEBROW, H2, LEAD } from "@/components/airlock/sectionType";
import { PLATE } from "@/components/airlock/ui";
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
      className="border-b border-hairline bg-canvas py-20 text-primary lg:py-24"
    >
      <div className="mx-auto max-w-7xl px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl space-y-3">
            <p className={EYEBROW}>
              EIGENIA CYBER DIGITAL TWIN (CDT) · LIVE 3D FACILITY WALKTHROUGH
            </p>
            <h2 className={H2}>
              Airlock controls every hand.{" "}
              <span className="not-italic text-dutchOrange">The Cyber Digital Twin proves why.</span>
            </h2>
            <p className={LEAD}>
              Explore our full-facility 3D reference models—including the{" "}
              <strong className="font-semibold text-primary">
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
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors duration-200 ${
                  selectedId === model.id
                    ? "border-dutchOrange bg-[var(--al-accent-soft)] text-white"
                    : "border-hairline bg-surface text-secondary hover:border-dutchOrange/50 hover:text-white"
                }`}
              >
                <Box className="size-3.5 text-dutchOrange" />
                {model.shortLabel}
              </button>
            ))}
          </div>
        </div>

        {/* Obsidian Architectural Viewport Hosting Real CDT Standalone Engine */}
        <div className={`${PLATE} mt-8 !p-0 overflow-hidden`}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline bg-subtle px-4 py-2.5 text-xs text-primary">
            <div className="flex items-center gap-2.5">
              <span className="size-2 rounded-full bg-success shadow-[0_0_8px_#34d399]" />
              <span className="font-semibold text-primary">{active.title}</span>
              <span className="hidden font-mono text-[11px] text-muted md:inline">
                · {active.statsLabel}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => frameRef.current?.requestFullscreen?.()}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-hairline bg-surface px-2.5 py-1 text-[11px] font-medium text-primary transition-colors hover:border-dutchOrange/50"
              >
                <Maximize2 className="size-3" />
                Fullscreen
              </button>
              <a
                href={active.standaloneUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-hairline bg-surface px-2.5 py-1 text-[11px] font-medium text-primary transition-colors hover:border-dutchOrange/50"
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
