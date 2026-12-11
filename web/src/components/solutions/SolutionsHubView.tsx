"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, TrainFront } from "lucide-react";
import { AirlockCommercialFooter } from "@/components/solutions/AirlockCommercialChrome";
import { CommercialCinemaHero } from "@/components/solutions/CommercialCinemaHero";
import {
  COMMERCIAL_STORIES,
  type CommercialVerticalSlug,
} from "@/components/solutions/commercialStoryConfig";
import { EngineeringDiodePamDiagram } from "@/components/solutions/EngineeringDiodePamDiagram";
import { PamEscapeCalculator } from "@/components/solutions/PamEscapeCalculator";
import { RealCyberDigitalTwinEmbed } from "@/components/solutions/RealCyberDigitalTwinEmbed";
import { SoftExitAndProductProof } from "@/components/solutions/SoftExitAndProductProof";
import { SovereignEconomicsPaper } from "@/components/solutions/SovereignEconomicsPaper";
import { WhitepaperDownloadLibrary } from "@/components/solutions/WhitepaperDownloadLibrary";
import { useSolutionsQuery } from "@/hooks/useAirlockQueries";

const EDITION_SLUGS: readonly CommercialVerticalSlug[] = [
  "electric-coop",
  "critical-manufacturing",
  "water-utility",
];

const SECTOR_LABELS: Record<CommercialVerticalSlug, string> = {
  "electric-coop": "Electric Cooperatives",
  "critical-manufacturing": "Critical Manufacturing",
  "water-utility": "Municipal Water",
};

/**
 * Unified Obsidian Commercial Solutions Hub:
 * 1) Nocturnal Cinema Hero + Live Glass
 * 2) Swiss Engineering Diagrams (PAM + Eigenia OneWay Data Diode)
 * 3) Real Full-Facility Eigenia Cyber Digital Twin (CDT) 3D Embed
 * 4) Soft-Exit vs Blind Kill + Product Demo Clips + Editorial Vignettes
 * 5) Sector Industry Editions (Grid, Factory, Water + Transit) + Sovereign Economics + Escape Calculator
 * 6) Executive Download Library (v2.6 Specs + Jim McKenney Papers) + FAQ + Footer
 */
export function SolutionsHubView() {
  const story = COMMERCIAL_STORIES.hub;
  const solutionsQuery = useSolutionsQuery();
  const liveBySlug = new Map(
    (solutionsQuery.data ?? []).map((item) => [item.slug, item])
  );

  function scrollToSection(sectionId: string) {
    if (typeof document === "undefined") return;
    document
      .getElementById(sectionId)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const navLinks = [
    { label: "Architecture", href: "#architecture" },
    { label: "3D Cyber Twin", href: "#cdt-stage" },
    { label: "Soft-Exit & Proof", href: "#proof" },
    { label: "Industries", href: "#sectors" },
    { label: "Economics", href: "#economics" },
    { label: "Whitepapers", href: "#downloads" },
  ] as const;

  return (
    <div className="min-h-screen bg-[#07080A] text-[#F4F5F7]">
      {/* Act 1: Nocturnal Cinema Hero + Interactive Live Glass */}
      <CommercialCinemaHero
        profile={story}
        navLinks={navLinks}
        onPrimaryCta={() => scrollToSection("architecture")}
        onSecondaryCta={() => scrollToSection("cdt-stage")}
        onPilotCta={() => scrollToSection("sectors")}
      />

      {/* Act 2: Engineering Diagrams — PAM + Eigenia OneWay Data Diode */}
      <EngineeringDiodePamDiagram />

      {/* Act 3: Real Full-Facility Eigenia Cyber Digital Twin (CDT) 3D Embed */}
      <RealCyberDigitalTwinEmbed
        defaultModelId={story.defaultCdtModelId}
        onBundleCdtPilot={() => scrollToSection("sectors")}
      />

      {/* Act 4: Soft-Exit vs Blind Kill + Real MP4 Demo Clips + Unique Editorial Stills */}
      <SoftExitAndProductProof
        vignettesEyebrow={story.vignettesEyebrow}
        vignettesTitle={story.vignettesTitle}
        vignettes={story.vignettes}
      />

      {/* Act 5: Focused Industry Packs (Grid, Factory, Water + Transit) */}
      <section
        id="sectors"
        className="border-b border-white/[0.08] bg-[#07080A] py-24 text-[#F4F5F7]"
      >
        <div className="mx-auto max-w-7xl px-6">
          <div className="max-w-2xl">
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-[#F06418]">
              MODULAR VERTICAL EDITIONS · SMALLER ATTACK SURFACE
            </p>
            <h2 className="mt-2 font-display text-3xl font-bold leading-[1.08] tracking-[-0.025em] text-[#F4F5F7] sm:text-5xl">
              Built strictly for your{" "}
              <span className="not-italic text-[#F06418]">operational stack.</span>
            </h2>
            <p className="mt-3 text-base leading-relaxed text-[#A1A7B3]">
              Each industry edition removes features your operators never touch—keeping the UI calm,
              attack surface minimal, and software license permanently $0 under MPL-2.0.
            </p>
          </div>

          <div className="mt-10 grid gap-6 lg:grid-cols-3">
            {EDITION_SLUGS.map((slug) => {
              const ed = COMMERCIAL_STORIES[slug];
              const live = liveBySlug.get(slug);
              return (
                <article
                  key={slug}
                  className="flex flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#11141A] transition-colors duration-200 hover:border-[#F06418]/50"
                >
                  <div className="relative aspect-[16/10] overflow-hidden bg-[#0A0C10]">
                    <img
                      src={ed.heroImageSrc}
                      alt={ed.heroImageAlt}
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute left-3.5 top-3.5 rounded-full border border-white/15 bg-[#07080A]/80 px-3 py-1 font-mono text-[10px] font-medium text-[#F4F5F7] backdrop-blur-md">
                      {SECTOR_LABELS[slug]}
                    </span>
                  </div>
                  <div className="flex flex-1 flex-col justify-between p-6">
                    <div>
                      <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#F06418]">
                        {ed.benchmark.installBenchmark} INSTALL · {ed.benchmark.supportBenchmark}
                      </p>
                      <h3 className="mt-2 font-display text-2xl font-bold tracking-[-0.02em] text-[#F4F5F7]">
                        {ed.brandTitle}
                      </h3>
                      <p className="mt-2 text-xs font-medium text-[#F4F5F7]">
                        {ed.benchmark.sizingLabel}
                      </p>
                      <p className="mt-2 text-xs leading-relaxed text-[#A1A7B3]">
                        {ed.benchmark.scopeSummary}
                      </p>
                      {live && (
                        <p className="mt-3 font-mono text-[11px] text-[#737A87]">
                          {live.asset_count} lab assets ·{" "}
                          {live.compliance_frameworks.slice(0, 2).join(" · ")}
                        </p>
                      )}
                    </div>
                    <div className="mt-6 border-t border-white/[0.08] pt-4">
                      <Link
                        href={`/solutions/${slug}`}
                        className="inline-flex items-center gap-1.5 text-sm font-medium text-[#F06418] transition-colors hover:underline cursor-pointer"
                      >
                        Open {ed.brandTitle.replace("Eigenia Airlock ", "")} Edition
                        <ArrowRight className="size-4" />
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/[0.08] bg-[#11141A] px-6 py-4 text-xs text-[#A1A7B3]">
            <div className="flex items-center gap-2.5">
              <TrainFront className="size-4 shrink-0 text-[#F06418]" />
              <span>
                <strong className="font-semibold text-[#F4F5F7]">
                  Rail &amp; Transit Pack also available:
                </strong>{" "}
                PTZ signaling, wayside CTC, fare gates &amp; fleet depots on the same zero-bloat
                architecture.
              </span>
            </div>
            <Link
              href="/solutions/electric-coop#pilot-section"
              className="font-semibold text-[#F06418] hover:underline cursor-pointer"
            >
              Request Transit Scoping →
            </Link>
          </div>
        </div>
      </section>

      {/* Sovereign Economics, 5 Deployments, All Sector Benchmarks & Escape Calculator */}
      <SovereignEconomicsPaper benchmark={story.benchmark} showAllSectors />
      <section className="border-b border-white/[0.08] bg-[#0C0E12] pb-24">
        <div className="mx-auto max-w-7xl px-6">
          <PamEscapeCalculator surface="dark" />
        </div>
      </section>

      {/* Act 6: Executive Kit Downloads, FAQ & Footer */}
      <WhitepaperDownloadLibrary />
      <AirlockCommercialFooter />
    </div>
  );
}
