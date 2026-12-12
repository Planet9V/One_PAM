"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, TrainFront } from "lucide-react";
import { ReferenceProvider } from "@/components/airlock/Cite";
import { EigeniaCard } from "@/components/airlock/EigeniaCard";
import { EYEBROW, H2, LEAD } from "@/components/airlock/sectionType";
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
 * Commercial Solutions Hub uniting Nocturnal Cinema Hero + Eigenia AirlockConsole & Live Glass,
 * plain-English PAM Explainer + React Flow PamDiagram, auto-stepping Today/Airlock facility map,
 * Soft-Exit sim, Session Journey, Role Consoles, HA Failover & 4-Week Pilot, Data Diode + CDT,
 * 4-Tab Benchmark, Double-Bezel Sector Editions, Sovereign Economics, and Downloads.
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
    { label: "Whitepaper", href: "/airlock/whitepaper" },
  ] as const;

  return (
    <div className="min-h-screen overflow-x-hidden bg-canvas text-primary">
      <ReferenceProvider>
        {/* Act 1: Nocturnal Cinema Hero + AirlockConsole / Live Glass */}
        <CommercialCinemaHero
          profile={story}
          navLinks={navLinks}
          onPrimaryCta={() => scrollToSection("what-is-pam")}
          onSecondaryCta={() => scrollToSection("cdt-stage")}
          onPilotCta={() => scrollToSection("sectors")}
        />

        {/* Act 2: Plain-English PAM Explainer + PamDiagram + Auto-Stepping Facility Map */}
        <AirlockPamAndMapBand />

        {/* Act 3: Soft-Exit Sim + Session Journey + Role Consoles + Failover + Pilot + Footage */}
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

        {/* Act 5: How Does It Compare? 4-Tab Auto-Tour + Escape Calculator + Value Per Person */}
        <AirlockCompareAndValueBand />

        {/* Act 6: Focused Industry Editions (Double-Bezel Cards) */}
        <section
          id="sectors"
          className="border-b border-hairline bg-canvas py-20 text-primary lg:py-24"
        >
          <div className="mx-auto max-w-7xl px-6">
            <div className="max-w-2xl space-y-3">
              <p className={EYEBROW}>MODULAR VERTICAL EDITIONS · SMALLER ATTACK SURFACE</p>
              <h2 className={H2}>
                Built strictly for your{" "}
                <span className="not-italic text-dutchOrange">operational stack.</span>
              </h2>
              <p className={LEAD}>
                Each industry edition removes features your operators never touch—keeping the UI calm,
                attack surface minimal, and software license permanently $0 under MPL-2.0.
              </p>
            </div>

            <div className="mt-10 grid gap-6 lg:grid-cols-3">
              {EDITION_SLUGS.map((slug) => {
                const ed = COMMERCIAL_STORIES[slug];
                const live = liveBySlug.get(slug);
                return (
                  <EigeniaCard
                    key={slug}
                    as="article"
                    hoverEffect
                    spotlight
                    innerClassName="flex flex-col overflow-hidden"
                  >
                    <div className="relative z-10 aspect-[16/10] overflow-hidden bg-subtle">
                      <img
                        src={ed.heroImageSrc}
                        alt={ed.heroImageAlt}
                        className="h-full w-full object-cover transition-transform duration-500 ease-spring group-hover/plate:scale-[1.03]"
                      />
                      <span className="absolute left-3.5 top-3.5 rounded-full border border-white/15 bg-canvas/85 px-3 py-1 font-mono text-[10px] font-medium text-primary backdrop-blur-md">
                        {SECTOR_LABELS[slug]}
                      </span>
                    </div>
                    <div className="relative z-10 flex flex-1 flex-col justify-between p-5">
                      <div>
                        <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-dutchOrange">
                          {ed.benchmark.installBenchmark} INSTALL · {ed.benchmark.supportBenchmark}
                        </p>
                        <h3 className="mt-2 font-sans text-xl font-semibold tracking-tight text-primary">
                          {ed.brandTitle}
                        </h3>
                        <p className="mt-2 text-xs font-medium text-primary">
                          {ed.benchmark.sizingLabel}
                        </p>
                        <p className="mt-2 text-xs leading-relaxed text-secondary">
                          {ed.benchmark.scopeSummary}
                        </p>
                        {live && (
                          <p className="mt-3 font-mono text-[11px] text-muted">
                            {live.asset_count} lab assets ·{" "}
                            {live.compliance_frameworks.slice(0, 2).join(" · ")}
                          </p>
                        )}
                      </div>
                      <div className="mt-6 border-t border-hairline pt-4">
                        <Link
                          href={`/solutions/${slug}`}
                          className="inline-flex cursor-pointer items-center gap-1.5 text-sm font-medium text-dutchOrange transition-colors hover:underline"
                        >
                          Open {ed.brandTitle.replace("Eigenia Airlock ", "")} Edition
                          <ArrowRight className="size-4" />
                        </Link>
                      </div>
                    </div>
                  </EigeniaCard>
                );
              })}
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-hairline bg-surface px-6 py-4 text-xs text-secondary shadow-plate">
              <div className="flex items-center gap-2.5">
                <TrainFront className="size-4 shrink-0 text-dutchOrange" />
                <span>
                  <strong className="font-semibold text-primary">
                    Rail &amp; Transit Pack also available:
                  </strong>{" "}
                  PTZ signaling, wayside CTC, fare gates &amp; fleet depots on the same zero-bloat
                  architecture.
                </span>
              </div>
              <Link
                href="/solutions/electric-coop#pilot-section"
                className="cursor-pointer font-semibold text-dutchOrange hover:underline"
              >
                Request Transit Scoping →
              </Link>
            </div>
          </div>
        </section>

        {/* Sovereign Economics + Executive Library + Footer */}
        <SovereignEconomicsPaper benchmark={story.benchmark} showAllSectors bgClass="bg-subtle" />
        <WhitepaperDownloadLibrary />
        <AirlockCommercialFooter />
      </ReferenceProvider>
    </div>
  );
}
