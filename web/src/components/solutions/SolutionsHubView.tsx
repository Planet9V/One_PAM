"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, TrainFront } from "lucide-react";
import { ReferenceProvider } from "@/components/airlock/Cite";
import { AirlockCommercialFooter } from "@/components/solutions/AirlockCommercialChrome";
import {
  AirlockCompareAndValueBand,
  AirlockPamAndMapBand,
  AirlockSeeItWorkBand,
} from "@/components/solutions/AirlockProductShowcaseSections";
import { CommercialCinemaHero } from "@/components/solutions/CommercialCinemaHero";
import {
  COMMERCIAL_STORIES,
  type CommercialVerticalSlug,
} from "@/components/solutions/commercialStoryConfig";
import { EngineeringDiodePamDiagram } from "@/components/solutions/EngineeringDiodePamDiagram";
import { RealCyberDigitalTwinEmbed } from "@/components/solutions/RealCyberDigitalTwinEmbed";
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
 * Commercial Solutions Hub uniting Nocturnal Cinema Hero + Live Glass with Eigenia's
 * plain-English PAM Explainer, interactive Today/Airlock facility map, Soft-Exit sim,
 * Role Consoles, Data Diode architecture, Real 3D CDT, 4-Tab Platform Comparison, and Downloads.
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
    { label: "What is PAM", href: "#what-is-pam" },
    { label: "Architecture", href: "#architecture" },
    { label: "3D Cyber Twin", href: "#cdt-stage" },
    { label: "Compare", href: "/compare" },
    { label: "Whitepaper", href: "/whitepaper" },
  ] as const;

  return (
    <div className="min-h-screen bg-[#07080A] text-[#F4F5F7]">
      <ReferenceProvider>
        {/* Act 1: Nocturnal Cinema Hero + Interactive Live Glass */}
        <CommercialCinemaHero
          profile={story}
          navLinks={navLinks}
          onPrimaryCta={() => scrollToSection("what-is-pam")}
          onSecondaryCta={() => scrollToSection("cdt-stage")}
          onPilotCta={() => scrollToSection("sectors")}
        />

        {/* Act 2: Plain-English PAM Explainer + Interactive Today vs. With Airlock Facility Map */}
        <AirlockPamAndMapBand />

        {/* Act 3: Interactive Soft-Exit Sim + Session Journey + Role Consoles + Real Product Footage */}
        <AirlockSeeItWorkBand
          vignettesEyebrow={story.vignettesEyebrow}
          vignettesTitle={story.vignettesTitle}
          vignettes={story.vignettes}
        />

        {/* Act 4: Engineering Diagrams (PAM + Eigenia OneWay Data Diode) + Real 3D CDT */}
        <EngineeringDiodePamDiagram />
        <RealCyberDigitalTwinEmbed
          defaultModelId={story.defaultCdtModelId}
          onBundleCdtPilot={() => scrollToSection("sectors")}
        />

        {/* Act 5: How Does It Compare? 4-Tab Benchmark + Escape Calculator + Value Per Person */}
        <AirlockCompareAndValueBand />

        {/* Act 6: Focused Industry Editions (Grid, Factory, Water + Transit) */}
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

        {/* Sovereign Economics + Executive Library + Footer */}
        <SovereignEconomicsPaper benchmark={story.benchmark} showAllSectors />
        <WhitepaperDownloadLibrary />
        <AirlockCommercialFooter />
      </ReferenceProvider>
    </div>
  );
}
