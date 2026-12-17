"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, BookOpen } from "lucide-react";
import { AirlockCommercialFooter } from "@/components/solutions/AirlockCommercialChrome";
import { CommercialTopNav } from "@/components/solutions/CommercialTopNav";
import { PamEscapeCalculator } from "@/components/solutions/PamEscapeCalculator";
import { ArchitectureStack } from "@/components/airlock/ArchitectureStack";
import { ReferenceProvider, WithCites } from "@/components/airlock/Cite";
import { CompareTabs } from "@/components/airlock/CompareTabs";
import { CostTrajectory } from "@/components/airlock/CostTrajectory";
import { CveWall } from "@/components/airlock/CveWall";
import { IdiotIndexDial } from "@/components/airlock/IdiotIndexDial";
import { ProtocolMatrix } from "@/components/airlock/ProtocolMatrix";
import { ResilienceRadar } from "@/components/airlock/ResilienceRadar";
import { ScenarioChooser } from "@/components/airlock/ScenarioChooser";
import { TcoRace } from "@/components/airlock/TcoRace";
import { UxClarityMatrix } from "@/components/airlock/UxClarityMatrix";
import { EYEBROW, H2, HERO_SERIF, HERO_TYPE, LEAD } from "@/components/airlock/sectionType";
import { useLanguage } from "@/context/LanguageContext";
import { fill, usd, type Lang } from "@/lib/airlock/format";
import { AIRLOCK_PRICING } from "@/lib/airlock/whitepaper";

/**
 * Standalone interactive `/compare` page uniting Eigenia's 7-platform Transport Matrix,
 * Resilience Radar, Scenario Chooser, 5-Year TCO Curve, CVE Exposure Wall, Complexity
 * Index Dial, and 5-Year Escape Calculator with standard Eigenia typography.
 */
export function AirlockComparePageView() {
  const { t, language } = useLanguage();
  const lang: Lang = language === "nl" ? "nl" : "en";
  const priceSummary = fill(t("al_pp_cost"), {
    install: usd(AIRLOCK_PRICING.install, lang),
    conns: AIRLOCK_PRICING.remoteConnections,
    monthly: usd(AIRLOCK_PRICING.monthly, lang),
  });

  return (
    <div className="min-h-screen bg-canvas text-primary">
      <ReferenceProvider>
        <CommercialTopNav activePath="/compare" />

        {/* Header Band */}
        <section className="relative overflow-hidden border-b border-hairline bg-canvas pb-16 pt-12">
          <div className="al-ambient-vignette absolute inset-0" aria-hidden="true" />
          <div className="al-cinema-grain absolute inset-0" aria-hidden="true" />
          <div className="relative z-10 mx-auto max-w-7xl px-6">
            <div className="al-hero-stagger">
              <p className={EYEBROW}>APPLIED COMPLEXITY SCIENCE · PLATFORM BENCHMARK</p>
              <h1 className={`mt-3 max-w-4xl ${HERO_TYPE.title}`} style={HERO_SERIF}>
                {t("al_pp_cmp_h")}
              </h1>
              <p className={`mt-4 ${LEAD}`}>
                <WithCites text={t("al_pp_cmp_lead")} />
              </p>
            </div>

            {/* Primary 4-Tab Benchmark Suite */}
            <div className="mt-10">
              <CompareTabs
                label={t("al_l_tabs_aria")}
                testId="compare-page-tabs"
                tabs={[
                  { key: "ux", label: "UX & Operator Clarity", panel: <UxClarityMatrix /> },
                  { key: "proto", label: t("al_pp_tab_proto"), panel: <ProtocolMatrix /> },
                  { key: "radar", label: t("al_pp_tab_radar"), panel: <ResilienceRadar /> },
                  { key: "fit", label: t("al_pp_tab_fit"), panel: <ScenarioChooser open="D" /> },
                  {
                    key: "cost",
                    label: t("al_l_tab_cost"),
                    panel: (
                      <div className="space-y-8">
                        <TcoRace compact />
                        <CostTrajectory />
                        <div className="rounded-2xl border border-dutchOrange/40 bg-[var(--al-accent-soft)] p-6">
                          <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-dutchOrange">
                            {t("al_pp_cost_lab")}
                          </span>
                          <p className="mt-1.5 text-base leading-relaxed text-primary">
                            {priceSummary}
                          </p>
                          <p className="mt-1 text-xs text-secondary">{t("al_pp_cost_src")}</p>
                        </div>
                        <PamEscapeCalculator surface="dark" />
                      </div>
                    ),
                  },
                ]}
              />
            </div>
          </div>
        </section>

        {/* Attack Surface & Complexity Analysis */}
        <section className="border-b border-hairline bg-subtle py-20">
          <div className="mx-auto max-w-7xl space-y-12 px-6">
            <div className="max-w-3xl space-y-2">
              <p className={EYEBROW}>EVIDENCE · ATTACK SURFACE &amp; COMPLEXITY MULTIPLIER</p>
              <h2 className={H2}>
                Fewer moving parts. Smaller blast radius. Lower 5-year rent.
              </h2>
            </div>
            <CveWall />
            <IdiotIndexDial />
            <ArchitectureStack />
          </div>
        </section>

        {/* Closing CTA to Interactive Whitepaper & Pilot */}
        <section className="border-b border-hairline bg-canvas py-16">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-6 px-6">
            <div className="max-w-2xl space-y-2">
              <p className={EYEBROW}>READ THE FULL METHODOLOGY</p>
              <h2 className={H2}>
                Inspect every derivation in the Interactive Whitepaper.
              </h2>
              <p className="text-sm font-light text-secondary">
                Every table, CVE record, Soft-Exit trace, and 5-year cash curve published live with
                both downloadable PDF editions.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link
                href="/airlock/whitepaper"
                className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-hairline bg-surface px-6 py-3 text-sm font-semibold text-primary transition-colors hover:border-dutchOrange"
              >
                <BookOpen className="size-4 text-dutchOrange" />
                Read Interactive Whitepaper
              </Link>
              <Link
                href="/solutions/electric-coop#pilot-section"
                className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-dutchOrange px-6 py-3 text-sm font-semibold text-white transition-all duration-300 ease-spring hover:bg-dutchOrange-600"
              >
                Start 30-Day Shadow Pilot
                <ArrowRight className="size-4" />
              </Link>
            </div>
          </div>
        </section>

        <AirlockCommercialFooter />
      </ReferenceProvider>
    </div>
  );
}
