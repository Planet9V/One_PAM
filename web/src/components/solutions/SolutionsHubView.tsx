"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowRight, Download, Eye, ShieldCheck, SlidersHorizontal, TrainFront } from "lucide-react";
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
  const [heroStep, setHeroStep] = useState<0 | 1 | 2>(0);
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

        {/* Act 1b: Interactive 60-Second v2.8 Operations Glass Click-Through */}
        <section
          id="operations-glass-tour"
          data-testid="solutions-60s-walkthrough"
          className="relative overflow-hidden border-b border-hairline bg-subtle py-16 text-primary"
        >
          <div className="al-ambient-vignette absolute inset-0" aria-hidden="true" />
          <div className="al-cinema-grain absolute inset-0" aria-hidden="true" />
          <div className="relative z-10 mx-auto max-w-7xl space-y-8 px-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="max-w-2xl space-y-2">
                <p className={EYEBROW}>60-SECOND WALKTHROUGH · v2.8 OPERATIONS GLASS (40/40 UX SCORE)</p>
                <h2 className={H2}>
                  Hide vault plumbing.{" "}
                  <span className="not-italic text-dutchOrange">Surface live plant truth.</span>
                </h2>
                <p className={LEAD}>
                  Unlike vault-heavy IT PAMs or flat OT request lists, Eigenia Airlock unites a
                  Draw.io ITIL Process Builder, bundled single-PIN vendor access, and OT-Safe
                  Soft-Freeze in one sovereign MPL-2.0 console.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href="/compare"
                  className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface px-4 py-2 text-xs font-semibold text-primary transition-colors hover:border-dutchOrange"
                >
                  <Eye className="size-3.5 text-dutchOrange" />
                  Compare Against 6 PAMs
                </Link>
                <a
                  href="/whitepapers/PAM-UX-and-Operations-Clarity-Whitepaper.pdf"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full bg-dutchOrange px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-dutchOrange-600"
                >
                  <Download className="size-3.5" />
                  23-Page UX Whitepaper (PDF)
                </a>
              </div>
            </div>

            <div className="grid gap-6 lg:grid-cols-12">
              <div className="space-y-3 lg:col-span-5">
                {[
                  {
                    idx: 0 as const,
                    badge: "STEP 1 · DESIGN",
                    title: "Drag PLCs & 8-Stage ITIL Blocks",
                    desc: "Build deterministic approval flows visually—Approval Groups, criticality gates, 6-gate prechecks, and Merkle close-out with zero YAML or scripting.",
                    href: "/workflows",
                    cta: "Open ITIL Studio →",
                    icon: SlidersHorizontal,
                  },
                  {
                    idx: 1 as const,
                    badge: "STEP 2 · WATCH LIVE & BUNDLE",
                    title: "Approve 2-Stage & Mint 1-PIN Multi-Asset Pass",
                    desc: "Watch cards light up live as OT Leads and Facility Managers sign off, then hand contractors one link, one 6-digit PIN, and one cookie across multiple PLCs & HMIs.",
                    href: "/workflows?mode=watch",
                    cta: "Launch Watch Live →",
                    icon: Eye,
                  },
                  {
                    idx: 2 as const,
                    badge: "STEP 3 · PROTECT & SEAL",
                    title: "Pause Safely with OT Soft-Freeze",
                    desc: "Read live vendor activity in plain English. If an anomaly fires, Pause Safely locks unsafe keystrokes while holding live PLC/HMI outputs steady.",
                    href: "/approvals",
                    cta: "Inspect Live Glass →",
                    icon: ShieldCheck,
                  },
                ].map((step) => {
                  const Icon = step.icon;
                  const active = heroStep === step.idx;
                  return (
                    <div
                      key={step.badge}
                      onClick={() => setHeroStep(step.idx)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setHeroStep(step.idx);
                        }
                      }}
                      className={`cursor-pointer rounded-2xl border p-4 transition-all ${
                        active
                          ? "border-dutchOrange bg-surface shadow-card ring-1 ring-dutchOrange/30"
                          : "border-hairline bg-surface/60 hover:border-dutchOrange/40"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-dutchOrange">
                          {step.badge}
                        </span>
                        <Icon className={`size-4 ${active ? "text-dutchOrange" : "text-muted"}`} />
                      </div>
                      <h3 className="mt-1.5 text-sm font-semibold text-primary">{step.title}</h3>
                      <p className="mt-1 text-xs leading-relaxed text-secondary">{step.desc}</p>
                      <Link
                        href={step.href}
                        onClick={(e) => e.stopPropagation()}
                        className="mt-2.5 inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-dutchOrange hover:underline"
                      >
                        {step.cta}
                      </Link>
                    </div>
                  );
                })}
              </div>

              <div className="al-anamorphic-streak al-stage-reveal al-surface-bezel overflow-hidden rounded-2xl border border-hairline bg-surface p-2.5 lg:col-span-7">
                <img
                  key={heroStep}
                  src={
                    heroStep === 0
                      ? "/compare-ux/airlock-itil.png"
                      : heroStep === 1
                        ? "/compare-ux/airlock-watch-live.png"
                        : "/compare-ux/airlock-softfreeze.png"
                  }
                  alt="Eigenia Airlock v2.8 Operations Glass preview"
                  className="al-media-swap aspect-[16/10] w-full rounded-xl border border-hairline object-cover object-top"
                />
              </div>
            </div>
          </div>
        </section>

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
