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

/**
 * Commercial Solutions Hub (`airlock.eigenia.nl`):
 * 1) Concept A Nocturnal Cinema Hero + Live Glass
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
    <div className="min-h-screen bg-[#faf8f5] text-[#181614]">
      {/* Act 1: Nocturnal Cinema Hero + Interactive Live Glass */}
      <CommercialCinemaHero
        profile={story}
        navLinks={navLinks}
        onPrimaryCta={() => scrollToSection("architecture")}
        onSecondaryCta={() => scrollToSection("cdt-stage")}
        onPilotCta={() => scrollToSection("sectors")}
      />

      {/* Act 2: Swiss Engineering Diagrams — PAM + Eigenia OneWay Data Diode */}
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
        className="border-b border-[#e4ddd2] bg-[#f2ede4] py-20 text-[#181614]"
      >
        <div className="mx-auto max-w-6xl px-6">
          <div className="max-w-2xl">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[#c64405]">
              MODULAR VERTICAL EDITIONS · SMALLER ATTACK SURFACE
            </p>
            <h2 className="mt-2 font-serif text-4xl font-normal leading-[1.06] tracking-tight text-[#141210] sm:text-5xl">
              Built strictly for your{" "}
              <span className="not-italic text-[#c64405]">operational stack.</span>
            </h2>
            <p className="mt-3 text-base leading-relaxed text-[#524d47]">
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
                  className="group flex flex-col overflow-hidden rounded-2xl border border-[#e4ddd2] bg-white shadow-[0_10px_30px_-10px_rgba(24,24,27,0.06)] transition hover:-translate-y-1"
                >
                  <div className="relative aspect-[16/10] overflow-hidden bg-[#141210]">
                    <img
                      src={ed.heroImageSrc}
                      alt={ed.heroImageAlt}
                      className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                    />
                    <span className="absolute left-3.5 top-3.5 rounded-full bg-black/70 px-3 py-1 font-mono text-[10px] font-medium text-white backdrop-blur-md">
                      {ed.domainHost}
                    </span>
                  </div>
                  <div className="flex flex-1 flex-col justify-between p-6">
                    <div>
                      <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#c64405]">
                        {ed.benchmark.installBenchmark} INSTALL · {ed.benchmark.supportBenchmark}
                      </p>
                      <h3 className="mt-2 font-serif text-2xl font-normal text-[#141210]">
                        {ed.brandTitle}
                      </h3>
                      <p className="mt-2 text-xs font-medium text-[#141210]">
                        {ed.benchmark.sizingLabel}
                      </p>
                      <p className="mt-2 text-xs leading-relaxed text-[#524d47]">
                        {ed.benchmark.scopeSummary}
                      </p>
                      {live && (
                        <p className="mt-3 font-mono text-[11px] text-[#524d47]">
                          {live.asset_count} lab assets · {live.compliance_frameworks.slice(0, 2).join(" · ")}
                        </p>
                      )}
                    </div>
                    <div className="mt-6 border-t border-[#e4ddd2] pt-4">
                      <Link
                        href={`/solutions/${slug}`}
                        className="inline-flex items-center gap-1.5 text-sm font-medium text-[#c64405] hover:underline"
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

          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#e4ddd2] bg-white px-6 py-4 text-xs text-[#524d47]">
            <div className="flex items-center gap-2.5">
              <TrainFront className="size-4 shrink-0 text-[#c64405]" />
              <span>
                <strong className="font-semibold text-[#141210]">
                  Rail &amp; Transit Pack also available:
                </strong>{" "}
                PTZ signaling, wayside CTC, fare gates &amp; fleet depots on the same zero-bloat
                architecture.
              </span>
            </div>
            <Link
              href="/solutions/electric-coop#pilot-section"
              className="font-semibold text-[#c64405] hover:underline"
            >
              Request Transit Scoping →
            </Link>
          </div>
        </div>
      </section>

      {/* Sovereign Economics, 5 Deployments, All Sector Benchmarks & Escape Calculator */}
      <SovereignEconomicsPaper benchmark={story.benchmark} showAllSectors />
      <section className="border-b border-[#e4ddd2] bg-[#f2ede4] pb-20">
        <div className="mx-auto max-w-6xl px-6">
          <PamEscapeCalculator surface="paper" />
        </div>
      </section>

      {/* Act 6: Executive Kit Downloads, FAQ & Footer */}
      <WhitepaperDownloadLibrary />
      <AirlockCommercialFooter />
    </div>
  );
}
