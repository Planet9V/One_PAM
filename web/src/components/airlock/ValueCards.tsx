"use client";

import React from "react";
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
          <div
            key={r}
            data-role={r}
            className={`rounded-2xl border p-5 sm:p-6 ${
              cfo
                ? "border-[#F06418]/45 bg-[#11141A] md:col-span-2 xl:col-span-3"
                : "border-white/[0.08] bg-[#11141A]"
            }`}
          >
            <div
              className={`h-full gap-x-8 gap-y-4 ${
                cfo
                  ? "grid lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)] lg:items-start"
                  : "flex flex-col"
              }`}
            >
              <div className="flex flex-col gap-3">
                <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.2em] text-[#F06418]">
                  {t(`al_m_v_${r}_who`)}
                </span>
                {cfo ? (
                  <span className="font-mono text-[1.35rem] font-bold leading-none tracking-[-0.03em] text-[#F06418]">
                    {fill(t("al_m_v_cfo_big"), f)}
                  </span>
                ) : (
                  <b className="font-display text-xl font-bold leading-tight text-[#F4F5F7]">
                    {t(`al_m_v_${r}_t`)}
                  </b>
                )}
                <p className="text-sm leading-relaxed text-[#A1A7B3]">
                  <WithCites text={fill(t(`al_m_v_${r}_p`), f)} />
                </p>
              </div>
              <div className={`grid gap-1.5 text-[12.5px] ${cfo ? "" : "mt-auto"}`}>
                <div className="rounded-[9px] border border-white/[0.06] bg-[#0A0C10] px-3 py-2 text-[#A1A7B3]">
                  <span className={`${lab} text-[#737A87]`}>{t("al_m_today")}</span>
                  {fill(t(`al_m_v_${r}_before`), f)}
                </div>
                <div className="rounded-[9px] border border-[#F06418]/25 bg-[#E05A10]/10 px-3 py-2 text-[#F4F5F7]">
                  <span className={`${lab} text-[#F06418]`}>{t("al_m_with")}</span>
                  {fill(t(`al_m_v_${r}_after`), { ...f, under: f.underExact })}
                </div>
              </div>
              {cfo && (
                <div className="rounded-xl border border-white/[0.08] border-l-[3px] border-l-[#F06418] bg-[#0A0C10] px-3.5 py-3 text-[12.5px] text-[#F4F5F7]">
                  <span className={`${lab} mb-1 text-[10.5px] text-[#F06418]`}>
                    {t("al_m_v_cost_lab")}
                  </span>
                  {fill(t("al_m_v_cost"), f)}
                  <small className="mt-1.5 block text-[12px] text-[#737A87]">
                    {t("al_m_v_cost_src")}
                  </small>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
