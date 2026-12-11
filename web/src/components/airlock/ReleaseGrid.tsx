"use client";

/**
 * ReleaseGrid: the six changes in Airlock 2.2 as cards (the approved mockup's copy, from the One_PAM README v2.2.0).
 * Each card opens its list of what shipped in a <details>, so it works without JavaScript. One source: these keys (the
 * data module no longer keeps a second copy of the release notes).
 */
import React from "react";
import { useLanguage } from "@/context/LanguageContext";

/** How many "what shipped" lines each card carries (keys al_j_rel_<card>_<line>). */
export const RELEASE_ITEMS = [4, 4, 4, 3, 4, 4] as const;

function ReleaseCard({ i }: { i: number }) {
  const { t } = useLanguage();
  const id = `al-rel-${i}`;
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-hairline bg-surface p-[18px] transition-colors duration-150 hover:border-dutchOrange has-[details[open]]:border-dutchOrange" data-testid={id}>
      <span className="font-mono text-[11px] text-[var(--al-accent-ink)]">
        {String(i + 1).padStart(2, "0")} · {t(`al_j_rel_${i}_k`)}
      </span>
      <b className="font-display font-semibold tracking-tight text-[1.2rem] font-normal leading-tight text-primary">{t(`al_j_rel_${i}_t`)}</b>
      <p className="text-[13.5px] leading-relaxed text-secondary">{t(`al_j_rel_${i}_p`)}</p>
      <details className="group mt-auto">
        <summary className="cursor-pointer list-none pt-1 font-mono text-[12px] text-link underline-offset-2 hover:underline [&::-webkit-details-marker]:hidden">
          <span className="group-open:hidden">{t("al_j_rel_open")} +</span>
          <span className="hidden group-open:inline">{t("al_j_rel_close")} −</span>
        </summary>
        <ul id={id + "-list"} className="mt-2 border-t border-hairline pt-2.5 text-[12.5px] text-secondary">
          {Array.from({ length: RELEASE_ITEMS[i] }, (_, j) => (
            <li key={j} className="relative py-0.5 pl-4 before:absolute before:left-0 before:top-[11px] before:h-0.5 before:w-[7px] before:bg-dutchOrange">
              {t(`al_j_rel_${i}_${j}`)}
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}

export function ReleaseGrid() {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="al-release">
      {RELEASE_ITEMS.map((_, i) => (
        <ReleaseCard key={i} i={i} />
      ))}
    </div>
  );
}
