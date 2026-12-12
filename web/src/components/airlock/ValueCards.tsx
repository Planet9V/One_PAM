"use client";

import React from "react";
import { EigeniaCard } from "@/components/airlock/EigeniaCard";
import { useLanguage } from "@/context/LanguageContext";
import {
  AIRLOCK_CODE,
  AIRLOCK_PRICING,
  COSTS,
  MEDIAN_TOTAL,
  PAPER,
  total,
  vsMedian,
} from "@/lib/airlock/whitepaper";
import { fill, num, pct0, times, usd, type Lang } from "@/lib/airlock/format";
import { WithCites } from "./Cite";

export const VALUE_ROLES = ["ops", "ciso", "comp", "cfo"] as const;

export function valueFigures(lang: Lang) {
  const air = total(COSTS.airlock);
  return {
    total: usd(air, lang),
    median: usd(MEDIAN_TOTAL, lang),
    under: pct0(-vsMedian("airlock"), lang),
    underExact: `${num(-vsMedian("airlock") * 100, 1, lang)}%`,
    cyberark: usd(total(COSTS.cyberark), lang),
    mult: times(total(COSTS.cyberark) / air, lang),
    ops: PAPER.basis.operators,
    assets: PAPER.basis.assets,
    install: usd(AIRLOCK_PRICING.install, lang),
    monthly: usd(AIRLOCK_PRICING.monthly, lang),
    conns: AIRLOCK_PRICING.remoteConnections,
    sbom: AIRLOCK_CODE.v22.sbomComponents,
    copyleft: AIRLOCK_CODE.v22.copyleft,
    tag: AIRLOCK_CODE.v22.tag,
  };
}

/**
 * Four double-bezel stakeholder value cards (Operations, CISO, Compliance, CFO & Board).
 */
export function ValueCards() {
  const { t, language } = useLanguage();
  const lang: Lang = language === "nl" ? "nl" : "en";
  const f = valueFigures(lang);
  const lab = "block font-mono text-[9.5px] not-italic uppercase tracking-[0.08em]";

  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" data-testid="value-cards">
      {VALUE_ROLES.map((r) => {
        const cfo = r === "cfo";
        return (
          <EigeniaCard
            key={r}
            data-role={r}
            accent={cfo}
            spotlight
            hoverEffect
            className={cfo ? "h-full md:col-span-2 xl:col-span-3" : "h-full"}
            innerClassName={`h-full gap-x-8 gap-y-4 p-[18px] sm:p-[22px] ${
              cfo
                ? "grid lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)] lg:items-start"
                : "flex flex-col"
            }`}
          >
            <div className="relative z-10 flex flex-col gap-3">
              <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.2em] text-dutchOrange">
                {t(`al_m_v_${r}_who`)}
              </span>
              {cfo ? (
                <span className="font-mono text-[1.35rem] font-bold leading-none tracking-[-0.03em] text-dutchOrange">
                  {fill(t("al_m_v_cfo_big"), f)}
                </span>
              ) : (
                <b className="font-serif text-[1.3rem] font-normal not-italic leading-tight text-primary">
                  {t(`al_m_v_${r}_t`)}
                </b>
              )}
              <p className="text-sm leading-relaxed text-secondary">
                <WithCites text={fill(t(`al_m_v_${r}_p`), f)} />
              </p>
            </div>
            <div className={`relative z-10 grid gap-1.5 text-[12.5px] ${cfo ? "" : "mt-auto"}`}>
              <div className="rounded-[9px] border border-hairline bg-subtle px-3 py-2 text-secondary">
                <span className={`${lab} text-muted`}>{t("al_m_today")}</span>
                {fill(t(`al_m_v_${r}_before`), f)}
              </div>
              <div className="rounded-[9px] border border-[var(--al-accent-line)] bg-[var(--al-accent-soft)] px-3 py-2 text-primary">
                <span className={`${lab} text-dutchOrange`}>{t("al_m_with")}</span>
                {fill(t(`al_m_v_${r}_after`), { ...f, under: f.underExact })}
              </div>
            </div>
            {cfo && (
              <div className="relative z-10 rounded-xl border border-hairline border-l-[3px] border-l-dutchOrange bg-subtle px-3.5 py-3 text-[12.5px] text-primary">
                <span className={`${lab} mb-1 text-[10.5px] text-dutchOrange`}>
                  {t("al_m_v_cost_lab")}
                </span>
                {fill(t("al_m_v_cost"), f)}
                <small className="mt-1.5 block text-[12px] text-muted">
                  {t("al_m_v_cost_src")}
                </small>
              </div>
            )}
          </EigeniaCard>
        );
      })}
    </div>
  );
}
