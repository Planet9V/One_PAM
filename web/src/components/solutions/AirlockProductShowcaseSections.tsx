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
import {
  DeployFailover,
  PilotWeeks,
  RoleConsoles,
} from "@/components/airlock/product/ProductParts";
import { PLATE } from "@/components/airlock/ui";
import { EYEBROW, H2, H2_SUB, LEAD } from "@/components/airlock/sectionType";
import { PamEscapeCalculator } from "@/components/solutions/PamEscapeCalculator";
import { SoftExitAndProductProof } from "@/components/solutions/SoftExitAndProductProof";
import type { EditorialVignetteSpec } from "@/components/solutions/commercialStoryConfig";
import { useLanguage } from "@/context/LanguageContext";
import { fill, usd, type Lang } from "@/lib/airlock/format";
import { AIRLOCK_PRICING } from "@/lib/airlock/whitepaper";

/**
 * Act 2: Complete Eigenia PAM Explainer (glossary + full React Flow PamDiagram +
 * double-bezel Without/With cards) followed by the auto-stepping Today/Airlock
 * facility architecture map (`ArchitectureMapWithSteps`).
 */
export function AirlockPamAndMapBand() {
  const { t, lang } = useLanguage();
  return (
    <section
      id="what-is-pam"
      className="border-b border-hairline bg-subtle py-20 text-primary lg:py-24"
    >
      <div className="mx-auto max-w-7xl space-y-12 px-6">
        <div className="space-y-3">
          <span className={EYEBROW}>{t("al_l_pam_eyebrow")}</span>
          <h2 lang={lang} className={`${H2} hyphens-auto`}>
            {t("al_l_pam_h")}
          </h2>
        </div>

        <PamExplainer bridge={false} />

        <div className="space-y-3 border-t border-hairline pt-10">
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
 * Act 3: Auto-progressing Soft-Exit Sim + 7-step Session Journey + Role Consoles +
 * Live HA Failover & 4-Week Pilot proof + captured product MP4 footage & sector stills.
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
      className="border-b border-hairline bg-canvas py-20 text-primary lg:py-24"
    >
      <div className="mx-auto max-w-7xl space-y-16 px-6">
        <div className="space-y-10">
          <div className="space-y-3">
            <span className={EYEBROW}>{t("al_l_see_eyebrow")}</span>
            <h2 lang={lang} className={`${H2} hyphens-auto`}>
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

        {/* Consoles for every role (auto-stepping) */}
        <div className="space-y-8 border-t border-hairline pt-14">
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

        {/* Active HA Failover & 4-Week Pilot Progression */}
        <div className="space-y-10 border-t border-hairline pt-14">
          <div className="space-y-3">
            <span className={EYEBROW}>{t("al_pp_dep_eyebrow")}</span>
            <h3 lang={lang} className={H2_SUB}>
              {t("al_pp_dep_h")}
            </h3>
            <p lang={lang} className={LEAD}>
              <WithCites text={t("al_pp_dep_lead")} />
            </p>
          </div>
          <DeployFailover />
          <div className="space-y-3 pt-4">
            <h3 lang={lang} className={H2_SUB}>
              {t("al_pp_pilot_h")}
            </h3>
            <p lang={lang} className={LEAD}>
              <WithCites text={t("al_pp_pilot_lead")} />
            </p>
          </div>
          <PilotWeeks />
        </div>

        {/* Real product MP4 footage & sector control-room stills */}
        <div className="border-t border-hairline pt-14">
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
 * Act 5: Auto-touring "How does it compare?" 4-tab suite (Transports, Strengths,
 * Which fits you, Five-year cost) + Escape Calculator + 4 Stakeholder Value Cards.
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
      className="border-b border-hairline bg-subtle py-20 text-primary lg:py-24"
    >
      <div className="mx-auto max-w-7xl space-y-16 px-6">
        <div className="space-y-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-3">
              <span className={EYEBROW}>{t("al_pp_cmp_eyebrow")}</span>
              <h2 lang={lang} className={`${H2} hyphens-auto`}>
                {t("al_pp_cmp_h")}
              </h2>
              <p lang={lang} className={LEAD}>
                <WithCites text={t("al_pp_cmp_lead")} />
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <Link
                href="/compare"
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-hairline bg-surface px-4 py-2 text-xs font-semibold text-primary transition-colors duration-300 ease-out-soft hover:border-dutchOrange hover:text-dutchOrange"
              >
                Open Full Comparison Page
                <ArrowRight className="size-3.5" />
              </Link>
              <Link
                href="/airlock/whitepaper"
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-hairline bg-surface px-4 py-2 text-xs font-semibold text-primary transition-colors duration-300 ease-out-soft hover:border-dutchOrange hover:text-dutchOrange"
              >
                <BookOpen className="size-3.5 text-dutchOrange" />
                Read Interactive Whitepaper
              </Link>
            </div>
          </div>

          <CompareTabs
            label={t("al_l_tabs_aria")}
            testId="ap-compare-tabs"
            autoCycle
            intervalMs={6800}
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
                      className="rounded-2xl border border-dutchOrange/45 bg-[var(--al-accent-soft)] p-5"
                      data-testid="al-price"
                    >
                      <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-dutchOrange">
                        {t("al_pp_cost_lab")}
                      </span>
                      <p className="mt-1.5 text-[16px] leading-relaxed text-primary">
                        {priceLineText}
                      </p>
                      <p className="mt-1 text-[12.5px] text-secondary">{t("al_pp_cost_src")}</p>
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
        <div className="space-y-8 border-t border-hairline pt-14">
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
