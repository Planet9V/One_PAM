"use client";

/**
 * The three consequences beside the Today map (the problem section): operations, security, compliance, each sourced.
 * The CVE, its CVSS score and its KEV date are filled from lib/airlock/whitepaper.ts (archMapData mapValues).
 */
import React from "react";
import { useLanguage } from "@/context/LanguageContext";
import { fill } from "@/lib/airlock/format";
import { WithCites } from "./Cite";

export const CONSEQUENCES = [1, 2, 3] as const;

export function MapConsequences({ values }: { values: Record<string, string | number> }) {
  const { t } = useLanguage();
  return (
    <div className="grid gap-3 md:grid-cols-3" data-testid="am-cons">
      {CONSEQUENCES.map((n) => (
        <div key={n} className="rounded-xl border border-hairline border-l-[3px] border-l-danger bg-surface p-3.5">
          <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-danger">{t(`al_m_con_${n}_k`)}</span>
          <b className="mb-1.5 mt-1 block font-display font-semibold tracking-tight text-[1.12rem] font-normal leading-tight text-primary">{t(`al_m_con_${n}_t`)}</b>
          <p className="text-[13px] text-secondary">
            <WithCites text={fill(t(`al_m_con_${n}_p`), values)} />
          </p>
        </div>
      ))}
    </div>
  );
}
