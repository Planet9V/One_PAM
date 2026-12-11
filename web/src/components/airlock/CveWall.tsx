"use client";

/**
 * CveWall (Table 3): the verified advisories and the structural exposures the paper records for each platform, beside
 * the Airlock card with what you can inspect in it. Every CVE id, mechanism, scope, severity and KEV date comes from
 * ADVISORIES and EXPOSURES in lib/airlock/whitepaper.ts; Delinea's four advisories are shown as two pairs, as the
 * mockup grouped them. The SBOM card reads AIRLOCK_CODE (v2.2.0 re-measure and the paper's audit).
 */
import React from "react";
import { useLanguage } from "@/context/LanguageContext";
import { ADVISORIES, AIRLOCK_CODE, EXPOSURES, platform, type PlatformId } from "@/lib/airlock/whitepaper";
import { fill, num } from "@/lib/airlock/format";
import { Cites, WithCites } from "./Cite";
import { CAP, NUM } from "./ui";

type Card = { key: string; platform: PlatformId; ids: string[]; headKey?: string; severity: string; text: string; scope?: string; kev?: string; refs: number[]; score?: number };

/** The advisory cards: one per advisory, Delinea's advisories paired in data order. */
export function cveCards(): Card[] {
  const cards: Card[] = [];
  const delinea = ADVISORIES.filter((a) => a.platform === "delinea");
  for (const a of ADVISORIES.filter((x) => x.platform !== "delinea")) {
    const m = /CVSS\s+(\d+(?:\.\d+)?)/.exec(a.severity);
    cards.push({
      key: a.id,
      platform: a.platform,
      ids: [a.id],
      severity: a.severity,
      text: a.mechanism,
      scope: a.scope,
      kev: "kev" in a ? a.kev : undefined,
      refs: [...a.refs],
      score: m ? Number(m[1]) : undefined,
    });
  }
  for (let i = 0; i < delinea.length; i += 2) {
    const pair = delinea.slice(i, i + 2);
    const sev = [...new Set(pair.map((a) => a.severity))].join(" / ");
    cards.push({
      key: pair.map((a) => a.id).join("+"),
      platform: "delinea",
      ids: pair.map((a) => a.id),
      severity: sev,
      text: pair.map((a) => `${a.mechanism}.`).join(" "),
      scope: pair.map((a) => `${a.id}: ${a.scope}`).join(". "),
      refs: [...new Set(pair.flatMap((a) => [...a.refs]))],
    });
  }
  for (const e of EXPOSURES.filter((x) => x.platform !== "airlock")) {
    // the headline is the mockup's short name for the gap (EN and NL); the badge keeps the data's label
    cards.push({ key: e.label, platform: e.platform, ids: [], headKey: `al_j_cve_head_${e.platform}`, severity: e.label, text: e.text, refs: [...e.refs] });
  }
  return cards;
}

function AdvisoryCard({ c }: { c: Card }) {
  const { t } = useLanguage();
  const crit = (c.score ?? 0) >= 9;
  const more = c.scope || c.kev;
  return (
    <div className="flex flex-col gap-2.5 rounded-[14px] border border-hairline bg-surface p-4 text-left transition-colors duration-150 hover:border-[var(--al-comp)]" data-testid={`al-cve-${c.key}`}>
      <span className="font-mono text-[12px] uppercase tracking-[0.06em] text-muted">{platform(c.platform).name}</span>
      <span className="font-mono text-[13.5px] font-bold leading-snug text-primary">
        {c.headKey ? (
          <span className="block">{t(c.headKey)}</span>
        ) : (
          c.ids.map((id) => (
            <span key={id} className="block">
              {id}
            </span>
          ))
        )}
      </span>
      <span
        className={`inline-flex self-start rounded-md border px-2 py-0.5 font-mono text-[11px] font-bold uppercase ${crit ? "border-danger bg-danger-soft text-danger" : "border-[var(--al-line2)] text-secondary"}`}
      >
        {c.severity}
      </span>
      {c.score !== undefined && (
        <div className="flex items-center gap-2" aria-label={`${t("al_j_cve_cvss")} ${num(c.score, 1)}`}>
          <span className="font-mono text-[11px] text-muted">CVSS</span>
          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--al-comp-soft)]">
            <i className="block h-full bg-danger-solid" style={{ width: `${c.score * 10}%` }} />
          </span>
          <b className="font-mono text-[12px] text-primary">{num(c.score, 1)}</b>
        </div>
      )}
      <p className="text-[13.5px] leading-relaxed text-secondary">
        {c.text} <Cites refs={c.refs} />
      </p>
      {more && (
        <details className="group mt-auto" data-testid={`al-cve-more-${c.key}`}>
          <summary className="cursor-pointer list-none font-mono text-[12px] text-link underline-offset-2 hover:underline [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">{t("al_j_cve_tap")}</span>
            <span className="hidden group-open:inline">{t("al_j_cve_hide")}</span>
          </summary>
          <div className="mt-2 border-t border-hairline pt-2.5 text-[12.5px] leading-relaxed text-secondary">
            {c.scope && (
              <p>
                <b className="text-primary">{t("al_j_cve_scope")}:</b> {c.scope}
              </p>
            )}
            {c.kev && (
              <p className="mt-1">
                <b className="text-primary">{t("al_j_cve_kev")}:</b> {c.kev}
              </p>
            )}
          </div>
        </details>
      )}
    </div>
  );
}

export function CveWall({ fig }: { fig?: string }) {
  const { t, language } = useLanguage();
  const lang = language === "nl" ? "nl" : "en";
  const v = AIRLOCK_CODE.v22;
  const air = EXPOSURES.find((e) => e.platform === "airlock")!;
  const sbom: [number, string][] = [
    [v.sbomComponents, t("al_j_cve_sbom_comp")],
    [v.copyleft, t("al_j_cve_sbom_copyleft")],
    [v.pypiDeps, t("al_j_cve_sbom_pypi")],
    [v.backendPythonLoc, fill(t("al_j_cve_sbom_loc"), { m: v.modules })],
  ];
  return (
    <div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="flex flex-col gap-2.5 rounded-[14px] border border-dutchOrange bg-[linear-gradient(180deg,var(--al-accent-soft),transparent_60%)] p-4 sm:row-span-2" data-testid="al-cve-airlock">
          <span className="font-mono text-[12px] uppercase tracking-[0.06em] text-muted">{t("al_j_cve_air_pf")}</span>
          <span className="inline-flex self-start rounded-md border border-success bg-success-soft px-2 py-0.5 font-mono text-[11px] font-bold uppercase text-success">
            {fill(t("al_j_cve_air_sev"), { n: v.copyleft })}
          </span>
          <p className="text-[13.5px] leading-relaxed text-primary">
            <b>{t("al_j_cve_air_lead")}</b> <WithCites text={t("al_j_cve_air_body")} />
          </p>
          {/* One column where the card is narrow (a third of the article at lg), two where it has room. */}
          <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            {sbom.map(([n, label]) => (
              <div key={label} className="min-w-0 rounded-[10px] border border-[var(--al-accent-line)] bg-surface p-2.5">
                <b className={`block text-[1.2rem] leading-tight text-[var(--al-accent-ink)] ${NUM}`}>{num(n, 0, lang)}</b>
                <span lang={lang} className="block break-words text-[11.5px] text-secondary hyphens-auto">{label}</span>
              </div>
            ))}
          </div>
          <p className="text-[12.5px] leading-relaxed text-muted">
            <WithCites
              text={fill(t("al_j_cve_measured"), { tag: v.tag, commit: v.commit })}
            />
          </p>
          <p className="text-[13px] leading-relaxed text-secondary">
            {air.text} <Cites refs={air.refs} />
          </p>
        </div>
        {cveCards().map((c) => (
          <AdvisoryCard key={c.key} c={c} />
        ))}
      </div>
      <p className={CAP}>
        {fig ? `${fig} · ` : ""}
        <WithCites text={t("al_j_cve_cap")} />
      </p>
    </div>
  );
}
