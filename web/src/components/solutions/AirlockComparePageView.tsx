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
import { useLanguage } from "@/context/LanguageContext";
import { fill, usd, type Lang } from "@/lib/airlock/format";
import { AIRLOCK_PRICING } from "@/lib/airlock/whitepaper";

/**
 * Standalone interactive `/compare` page ("How does it compare?") combining Eigenia's
 * 7-platform Transport Matrix, Resilience Radar, Scenario Chooser, 5-Year TCO Curve,
 * CVE Exposure Wall, Complexity Index Dial, and 5-Year Escape Calculator on Obsidian.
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
    <div className="min-h-screen bg-[#07080A] text-[#F4F5F7]">
      <ReferenceProvider>
        <CommercialTopNav activePath="/compare" />

        {/* Header Band */}
        <section className="border-b border-white/[0.08] bg-[#07080A] pb-16 pt-12">
          <div className="mx-auto max-w-7xl px-6">
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-[#F06418]">
              APPLIED COMPLEXITY SCIENCE · PLATFORM BENCHMARK
            </p>
            <h1 className="mt-3 max-w-4xl font-display text-4xl font-bold leading-[1.06] tracking-[-0.03em] text-[#F4F5F7] sm:text-6xl">
              {t("al_pp_cmp_h")}
            </h1>
            <p className="mt-4 max-w-3xl text-base leading-relaxed text-[#A1A7B3] sm:text-lg">
              <WithCites text={t("al_pp_cmp_lead")} />
            </p>

            {/* Primary 4-Tab Benchmark Suite */}
            <div className="mt-10">
              <CompareTabs
                label={t("al_l_tabs_aria")}
                testId="compare-page-tabs"
                tabs={[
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
                        <div className="rounded-2xl border border-[#F06418]/40 bg-[#E05A10]/10 p-6">
                          <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#F06418]">
                            {t("al_pp_cost_lab")}
                          </span>
                          <p className="mt-1.5 text-base leading-relaxed text-[#F4F5F7]">
                            {priceSummary}
                          </p>
                          <p className="mt-1 text-xs text-[#A1A7B3]">{t("al_pp_cost_src")}</p>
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
        <section className="border-b border-white/[0.08] bg-[#0C0E12] py-20">
          <div className="mx-auto max-w-7xl space-y-12 px-6">
            <div className="max-w-3xl">
              <p className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-[#F06418]">
                EVIDENCE · ATTACK SURFACE &amp; COMPLEXITY MULTIPLIER
              </p>
              <h2 className="mt-2 font-display text-3xl font-bold tracking-[-0.025em] text-[#F4F5F7] sm:text-4xl">
                Fewer moving parts. Smaller blast radius. Lower 5-year rent.
              </h2>
            </div>
            <CveWall />
            <IdiotIndexDial />
            <ArchitectureStack />
          </div>
        </section>

        {/* Closing CTA to Interactive Whitepaper & Pilot */}
        <section className="border-b border-white/[0.08] bg-[#07080A] py-16">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-6 px-6">
            <div className="max-w-2xl">
              <p className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-[#F06418]">
                READ THE FULL METHODOLOGY
              </p>
              <h2 className="mt-2 font-display text-3xl font-bold tracking-[-0.025em] text-[#F4F5F7]">
                Inspect every derivation in the Interactive Whitepaper.
              </h2>
              <p className="mt-2 text-sm text-[#A1A7B3]">
                Every table, CVE record, Soft-Exit trace, and 5-year cash curve published live with
                both downloadable PDF editions.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link
                href="/whitepaper"
                className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-[#11141A] px-6 py-3 text-sm font-semibold text-[#F4F5F7] transition-colors hover:border-[#F06418] cursor-pointer"
              >
                <BookOpen className="size-4 text-[#F06418]" />
                Read Interactive Whitepaper
              </Link>
              <Link
                href="/solutions/electric-coop#pilot-section"
                className="inline-flex items-center gap-2 rounded-full bg-[#E05A10] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#F06418] cursor-pointer"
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
