"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, BookOpen } from "lucide-react";
import { WithCites } from "@/components/airlock/Cite";
import { CompareTabs } from "@/components/airlock/CompareTabs";
import { ArchitectureMapWithSteps } from "@/components/airlock/ControlStepper";
import { PamExplainer } from "@/components/airlock/PamExplainer";
import { ProtocolMatrix } from "@/components/airlock/ProtocolMatrix";
import { ResilienceRadar } from "@/components/airlock/ResilienceRadar";
import { ScenarioChooser } from "@/components/airlock/ScenarioChooser";
import { JOURNEY_STEPS, SessionJourney } from "@/components/airlock/SessionJourney";
import { SoftExitSim } from "@/components/airlock/SoftExitSim";
import { TcoRace } from "@/components/airlock/TcoRace";
import { ValueCards } from "@/components/airlock/ValueCards";
import { RoleConsoles } from "@/components/airlock/product/ProductParts";
import { PLATE } from "@/components/airlock/ui";
import { EYEBROW, H2, H2_SUB, LEAD } from "@/components/airlock/sectionType";
import { PamEscapeCalculator } from "@/components/solutions/PamEscapeCalculator";
import { SoftExitAndProductProof } from "@/components/solutions/SoftExitAndProductProof";
import type { EditorialVignetteSpec } from "@/components/solutions/commercialStoryConfig";
import { useLanguage } from "@/context/LanguageContext";
import { fill, usd, type Lang } from "@/lib/airlock/format";
import { AIRLOCK_PRICING } from "@/lib/airlock/whitepaper";

/**
 * Act 2: Plain-English PAM Explainer + Interactive "Who can reach your controllers today?"
 * architecture map (`Today` vs. `With Airlock`).
 */
export function AirlockPamAndMapBand() {
  const { t, lang } = useLanguage();
  return (
    <section
      id="what-is-pam"
      className="border-b border-white/[0.08] bg-[#0C0E12] py-24 text-[#F4F5F7]"
    >
      <div className="mx-auto max-w-7xl space-y-10 px-6">
        <div className="space-y-3">
          <span className={EYEBROW}>{t("al_l_pam_eyebrow")}</span>
          <h2 lang={lang} className={H2}>
            {t("al_l_pam_h")}
          </h2>
        </div>

        <PamExplainer textOnly />

        <div className="space-y-3 pt-4">
          <h3 lang={lang} className={H2_SUB}>
            {t("al_l_prob_h")}
          </h3>
          <p lang={lang} className={LEAD}>
            <WithCites text={t("al_pp_prob_lead")} />
          </p>
        </div>

        <div className={PLATE}>
          <ArchitectureMapWithSteps steps="full" mode="today" side />
        </div>
      </div>
    </section>
  );
}

/**
 * Act 3: Interactive Soft-Exit Sim + Session Journey tabs + Role Consoles + real product
 * demo footage & sector control-room imagery.
 */
export function AirlockSeeItWorkBand({
  vignettesEyebrow,
  vignettesTitle,
  vignettes,
}: {
  vignettesEyebrow: string;
  vignettesTitle: string;
  vignettes: readonly [EditorialVignetteSpec, EditorialVignetteSpec];
}) {
  const { t, lang } = useLanguage();
  return (
    <section
      id="proof"
      className="border-b border-white/[0.08] bg-[#07080A] py-24 text-[#F4F5F7]"
    >
      <div className="mx-auto max-w-7xl space-y-16 px-6">
        <div className="space-y-10">
          <div className="space-y-3">
            <span className={EYEBROW}>{t("al_l_see_eyebrow")}</span>
            <h2 lang={lang} className={H2}>
              {t("al_pp_end_h")}
            </h2>
            <p lang={lang} className={LEAD}>
              <WithCites text={t("al_pp_end_lead")} />
            </p>
          </div>

          <CompareTabs
            label={t("al_pp_see_tabs_aria")}
            testId="ap-see-tabs"
            tabs={[
              { key: "end", label: t("al_pp_see_tab_end"), panel: <SoftExitSim /> },
              {
                key: "journey",
                label: t("al_pp_see_tab_journey"),
                panel: (
                  <>
                    <p className={LEAD}>
                      {fill(t("al_pp_journey_lead"), { n: JOURNEY_STEPS })}
                    </p>
                    <div className="mt-6">
                      <SessionJourney />
                    </div>
                  </>
                ),
              },
            ]}
          />
        </div>

        {/* Consoles for every role */}
        <div className="space-y-8 border-t border-white/[0.08] pt-14">
          <div className="space-y-3">
            <span className={EYEBROW}>{t("al_pp_roles_eyebrow")}</span>
            <h3 lang={lang} className={H2_SUB}>
              {t("al_pp_roles_h")}
            </h3>
            <p lang={lang} className={LEAD}>
              <WithCites text={t("al_pp_roles_lead")} />
            </p>
          </div>
          <RoleConsoles />
        </div>

        {/* Real product MP4 footage & unique sector stills */}
        <div className="border-t border-white/[0.08] pt-14">
          <SoftExitAndProductProof
            vignettesEyebrow={vignettesEyebrow}
            vignettesTitle={vignettesTitle}
            vignettes={vignettes}
            embeddedInProof
          />
        </div>
      </div>
    </section>
  );
}

/**
 * Act 5: "How does it compare?" 4-tab suite (Transports, Strengths, Which fits you, Five-year cost)
 * + Escape Legacy PAM calculator + links to `/compare` & `/whitepaper` + 4 Stakeholder Value Cards.
 */
export function AirlockCompareAndValueBand({
  onAttachToPilot,
}: {
  onAttachToPilot?: (summaryText: string) => void;
}) {
  const { t, lang, language } = useLanguage();
  const lng: Lang = language === "nl" ? "nl" : "en";
  const priceLineText = fill(t("al_pp_cost"), {
    install: usd(AIRLOCK_PRICING.install, lng),
    conns: AIRLOCK_PRICING.remoteConnections,
    monthly: usd(AIRLOCK_PRICING.monthly, lng),
  });

  return (
    <section
      id="compare"
      className="border-b border-white/[0.08] bg-[#0C0E12] py-24 text-[#F4F5F7]"
    >
      <div className="mx-auto max-w-7xl space-y-16 px-6">
        <div className="space-y-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-3">
              <span className={EYEBROW}>{t("al_pp_cmp_eyebrow")}</span>
              <h2 lang={lang} className={H2}>
                {t("al_pp_cmp_h")}
              </h2>
              <p lang={lang} className={LEAD}>
                <WithCites text={t("al_pp_cmp_lead")} />
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <Link
                href="/compare"
                className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#11141A] px-4 py-2 text-xs font-semibold text-[#F4F5F7] transition-colors hover:border-[#F06418] hover:text-[#F06418] cursor-pointer"
              >
                Open Full Comparison Page
                <ArrowRight className="size-3.5" />
              </Link>
              <Link
                href="/whitepaper"
                className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#11141A] px-4 py-2 text-xs font-semibold text-[#F4F5F7] transition-colors hover:border-[#F06418] hover:text-[#F06418] cursor-pointer"
              >
                <BookOpen className="size-3.5 text-[#F06418]" />
                Read Interactive Whitepaper
              </Link>
            </div>
          </div>

          <CompareTabs
            label={t("al_l_tabs_aria")}
            testId="ap-compare-tabs"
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
                    <div
                      className="rounded-2xl border border-[#F06418]/45 bg-[#E05A10]/10 p-5"
                      data-testid="al-price"
                    >
                      <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#F06418]">
                        {t("al_pp_cost_lab")}
                      </span>
                      <p className="mt-1.5 text-[16px] leading-relaxed text-[#F4F5F7]">
                        {priceLineText}
                      </p>
                      <p className="mt-1 text-[12.5px] text-[#A1A7B3]">{t("al_pp_cost_src")}</p>
                    </div>
                  </div>
                ),
              },
            ]}
          />
        </div>

        {/* Escape Calculator */}
        <PamEscapeCalculator surface="dark" onAttachToPilot={onAttachToPilot} />

        {/* Value Per Person / Sign-off */}
        <div className="space-y-8 border-t border-white/[0.08] pt-14">
          <div className="space-y-3">
            <span className={EYEBROW}>{t("al_l_val_eyebrow")}</span>
            <h3 lang={lang} className={H2_SUB}>
              {t("al_l_val_h")}
            </h3>
            <p lang={lang} className={LEAD}>
              <WithCites text={t("al_l_val_lead")} />
            </p>
          </div>
          <ValueCards />
        </div>
      </div>
    </section>
  );
}
