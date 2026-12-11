"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, Building2, FileText, Globe, Layers } from "lucide-react";
import { AirlockCommercialFooter } from "@/components/solutions/AirlockCommercialChrome";
import {
  OneWayDiodeBundleSection,
  SectorSizingBenchmarksSection,
  SovereignDeploymentAndPacksSection,
} from "@/components/solutions/AirlockSovereigntyShowcase";
import { BeforeAfterScrubber } from "@/components/solutions/BeforeAfterScrubber";
import { CommercialCinemaHero } from "@/components/solutions/CommercialCinemaHero";
import { CyberDigitalTwinStage3D } from "@/components/solutions/CyberDigitalTwinStage3D";
import {
  COMMERCIAL_STORIES,
  type CommercialVerticalSlug,
} from "@/components/solutions/commercialStoryConfig";
import { PamEscapeCalculator } from "@/components/solutions/PamEscapeCalculator";
import { DataState } from "@/components/shared/DataState";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useSolutionsQuery } from "@/hooks/useAirlockQueries";
import { solutionArtifactUrl } from "@/lib/api";

const DEMO_SANDBOX_URL =
  process.env.NEXT_PUBLIC_DEMO_SANDBOX_URL || "https://demo.eigenia.nl";

const FRAMEWORK_LABELS: Record<string, string> = {
  NERC_CIP: "NERC CIP",
  IEC62443: "IEC 62443",
  AWIA_EPA: "AWIA / EPA",
};

const VERTICAL_CARD_MEDIA: Record<string, { img: string; alt: string }> = {
  "electric-coop": {
    img: "/images/solutions/airlock-grid-hero.png",
    alt: "High-voltage electric cooperative substation behind obsidian acoustic glass",
  },
  "critical-manufacturing": {
    img: "/images/solutions/airlock-factory-hero.png",
    alt: "Industrial automation robotics cell observation gallery",
  },
  "water-utility": {
    img: "/images/solutions/airlock-water-hero.png",
    alt: "Municipal water treatment clearwell basin behind glass",
  },
};

function scrollToElement(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
}

/**
 * Commercial landing hub for airlock.eigenia.nl combining Concept A nocturnal storytelling,
 * multi-sector 3D Cyber Digital Twin walkthroughs, Before/After scrubber, and OT benchmarks.
 */
export function SolutionsHubView() {
  const solutionsQuery = useSolutionsQuery();
  const solutions = solutionsQuery.data ?? [];
  const story = COMMERCIAL_STORIES.hub;

  return (
    <div className="min-h-screen bg-[#090b0e] text-[#f7f3ed]">
      <CommercialCinemaHero
        profile={story}
        navLinks={[
          { label: "Industry Sites", href: "#sectors" },
          { label: "Before & After", href: "#story" },
          { label: "3D Cyber Digital Twin", href: "#cdt-stage" },
          { label: "Pricing & Deploy", href: "#economics" },
        ]}
        onPrimaryCta={() => scrollToElement("cdt-stage")}
        onSecondaryCta={() => scrollToElement("story")}
      />

      {/* Sector Photography Showcase */}
      <section id="sectors" className="border-b border-hairline bg-[#0b0d12] py-20">
        <div className="mx-auto max-w-7xl px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#e5a952]">
                PURPOSE-BUILT INDUSTRY EDITIONS · SMALLER ATTACK SURFACE
              </p>
              <h2 className="mt-2 font-serif text-4xl font-normal leading-tight tracking-tight sm:text-5xl">
                Choose your operational world. Leave generic enterprise bloat behind.
              </h2>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline" size="sm">
                <a
                  href={solutionArtifactUrl("electric-coop", "product-spec.pdf")}
                  target="_blank"
                  rel="noreferrer"
                >
                  <FileText className="size-3.5" data-icon="inline-start" />
                  Spec Sheet PDF
                </a>
              </Button>
              <Button asChild variant="outline" size="sm">
                <a
                  href={solutionArtifactUrl("electric-coop", "brochure.pdf")}
                  target="_blank"
                  rel="noreferrer"
                >
                  <FileText className="size-3.5" data-icon="inline-start" />
                  4-Page Brochure PDF
                </a>
              </Button>
              <Button asChild size="sm">
                <a href={`${DEMO_SANDBOX_URL}/graph`} target="_blank" rel="noreferrer">
                  Launch Live /graph Sandbox
                </a>
              </Button>
            </div>
          </div>

          <div className="mt-10">
            <DataState
              isLoading={solutionsQuery.isLoading}
              error={solutionsQuery.error}
              isEmpty={solutions.length === 0}
              emptyLabel="No Airlock business variations returned from backend."
              onRetry={() => solutionsQuery.refetch()}
            >
              <div className="grid gap-6 md:grid-cols-3">
                {solutions.map((item) => {
                  const media =
                    VERTICAL_CARD_MEDIA[item.slug as CommercialVerticalSlug] ??
                    VERTICAL_CARD_MEDIA["electric-coop"];
                  return (
                    <Card
                      key={item.slug}
                      className="group flex flex-col justify-between overflow-hidden border-white/10 bg-[#12151b] transition hover:-translate-y-1 hover:border-[#e5a952]/50"
                    >
                      <div>
                        <div className="relative aspect-[16/10] w-full overflow-hidden bg-black">
                          <img
                            src={media.img}
                            alt={media.alt}
                            className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-[#12151b] via-transparent to-transparent" />
                          <div className="absolute left-3 top-3 flex gap-1.5">
                            <Badge variant="accent">MPL-2.0</Badge>
                            <Badge variant="success">Zero Standing Creds</Badge>
                          </div>
                        </div>

                        <CardHeader className="pb-2">
                          <CardTitle className="flex items-center gap-2 font-serif text-2xl font-normal text-white">
                            <Building2 className="size-4 text-dutchOrange" />
                            {item.brand_name}
                          </CardTitle>
                          <p className="text-xs font-semibold text-[#e5a952]">
                            {item.vertical_title}
                          </p>
                          <p className="text-xs leading-relaxed text-zinc-300">{item.tagline}</p>
                        </CardHeader>
                      </div>

                      <CardContent className="flex flex-col gap-4 pt-2 text-xs">
                        <div className="flex flex-wrap gap-1.5">
                          {item.compliance_frameworks.map((fw) => (
                            <Badge key={fw} variant="info">
                              {FRAMEWORK_LABELS[fw] ?? fw}
                            </Badge>
                          ))}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Button asChild className="flex-1" size="sm">
                            <Link href={`/solutions/${item.slug}`}>
                              <Globe className="size-3.5" data-icon="inline-start" />
                              Explore {item.brand_name.replace(/^Eigenia\s+/i, "")}
                              <ArrowRight className="size-3.5" data-icon="inline-end" />
                            </Link>
                          </Button>
                          <Button asChild variant="outline" size="sm">
                            <a
                              href={solutionArtifactUrl(item.slug, "slides.html")}
                              target="_blank"
                              rel="noreferrer"
                            >
                              <Layers className="size-3.5" data-icon="inline-start" />
                              Deck
                            </a>
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </DataState>
          </div>
        </div>
      </section>

      <BeforeAfterScrubber spec={story.beforeAfter} />

      <CyberDigitalTwinStage3D defaultScene={story.defaultCdtScene} allowSceneSwitcher />

      {/* Editorial Photography Spread */}
      <section className="border-b border-hairline bg-[#090b0e] py-20">
        <div className="mx-auto max-w-7xl px-6">
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#e5a952]">
            {story.vignettesEyebrow}
          </p>
          <h2 className="mt-2 max-w-2xl font-serif text-4xl font-normal leading-tight tracking-tight sm:text-5xl">
            {story.vignettesTitle}
          </h2>
          <div className="mt-10 grid gap-7 md:grid-cols-2">
            {story.vignettes.map((vig) => (
              <article
                key={vig.title}
                className="group overflow-hidden rounded-2xl border border-white/10 bg-[#12151b] transition hover:-translate-y-1 hover:border-[#e5a952]/45"
              >
                <div className="aspect-[16/10] overflow-hidden">
                  <img
                    src={vig.imageSrc}
                    alt={vig.imageAlt}
                    className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                  />
                </div>
                <div className="p-7">
                  <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#e5a952]">
                    {vig.eyebrow}
                  </p>
                  <h3 className="mt-2 font-serif text-3xl font-normal text-white">{vig.title}</h3>
                  <p className="mt-3 text-sm leading-relaxed text-zinc-300">{vig.description}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* OneWay Diode, Benchmarks, Deployments & Calculator */}
      <section id="economics" className="mx-auto flex max-w-7xl flex-col gap-8 px-6 py-16">
        <OneWayDiodeBundleSection />
        <SectorSizingBenchmarksSection />
        <SovereignDeploymentAndPacksSection />
        <PamEscapeCalculator />
      </section>

      <AirlockCommercialFooter />
    </div>
  );
}
