"use client";

/**
 * The whitepaper's own tables and blocks for /airlock/whitepaper: the licensing meters (section 3), Table 2, Table 5,
 * Table 6, the v2.2.0 re-measure, the playbook and the best-fit summary. Every cell is read from lib/airlock/whitepaper.ts;
 * the paper's wording stays English, the headers are translated (namespace alw). Plain tables: they read without
 * JavaScript and print.
 */
import React, { useState } from "react";
import { useLanguage } from "@/context/LanguageContext";
import {
  AIRLOCK_CODE, BEST_FIT, COSTS, COST_LAYERS, DIMENSIONS, FLOOR, FLOOR_TOTAL, LEADERSHIP, MEDIAN_TOTAL, LICENSING, PAPER, PLATFORMS, PLAYBOOK, SCORES,
  multiple, platform, total, vsMedian, type PlatformId,
} from "@/lib/airlock/whitepaper";
import { fill, num, signedPct, times, usd, type Lang } from "@/lib/airlock/format";
import { Cites, WithCites } from "../Cite";
import { CAP, CHIP, FIG_LABEL } from "../ui";

const useLang = (): Lang => (useLanguage().language === "nl" ? "nl" : "en");
const TABLE_WRAP = "relative overflow-x-auto rounded-xl border border-hairline bg-surface print:overflow-visible";
/** The tables are border-separate: a sticky cell in a border-collapse table loses its border in Chrome. */
const TABLE = "w-full border-separate border-spacing-0 print:min-w-0";
// Headers wrap (short words, bottom-aligned) so a column is as wide as its numbers, not its header.
const TH = "hyphens-auto border-b border-hairline bg-subtle px-2 py-2.5 text-left align-bottom font-mono text-[11px] font-medium uppercase leading-snug tracking-[0.06em] text-muted print:text-[8.5px]";
const TD = "border-b border-hairline px-2 py-2.5 align-top text-[13.5px] text-secondary print:text-[10px]";
/** The first column stays in view while the rest scrolls sideways; its background is opaque so numbers pass under it. */
const STICKY_TH = "sticky left-0 z-[2] print:static";
const STICKY_TD = "sticky left-0 z-[1] bg-surface print:static";
/** Airlock's row tint on the sticky cell: the translucent accent layered over the opaque surface. */
const STICKY_AIR = "bg-[linear-gradient(var(--al-accent-soft),var(--al-accent-soft))]";
/** Table 2's money columns: a touch smaller so all nine columns fit the article at 1280 and wider. */
const NUM13 = "text-right font-mono text-[13px] tabular-nums";
const AIR_ROW = "bg-[var(--al-accent-soft)] [&>td]:text-primary";

/** Section 3: how each platform is metered, as the paper words it. */
export function Meters() {
  const { t } = useLanguage();
  const order: PlatformId[] = ["cyberark", "beyondtrust", "delinea", "claroty", "teleport", "diy", "airlock"];
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {order.map((id) => (
        <div key={id} className={`rounded-xl border p-4 ${id === "airlock" ? "border-dutchOrange bg-[var(--al-accent-soft)]" : "border-hairline bg-surface"}`}>
          <span className={FIG_LABEL}>{t("al_w_meter_t")}</span>
          <b className="mt-1 block text-[15px] text-primary">{platform(id).name}</b>
          <p className="mt-2 text-[13.5px] leading-relaxed text-secondary">
            {LICENSING[id].text} <Cites refs={LICENSING[id].refs} />
          </p>
        </div>
      ))}
    </div>
  );
}

/** Table 2: the normalized five-year cost model, the floor included. */
export function CostTable() {
  const { t } = useLanguage();
  const lang = useLang();
  const rows = [
    { id: "floor", name: FLOOR.name, c: FLOOR, refs: [2, 16] as number[], air: false },
    ...PLATFORMS.map((p) => ({ id: p.id, name: p.name, c: COSTS[p.id], refs: p.refs as number[], air: p.id === "airlock" })),
  ].sort((a, b) => total(a.c) - total(b.c));
  const heads = ["al_w_t2_y1lic", "al_w_t2_y1si", "al_w_t2_ren", "al_w_t2_infra", "al_w_t2_fte"];
  return (
    <figure>
      <div className={TABLE_WRAP} tabIndex={0} role="region" aria-label={fill(t("al_w_scroll_t"), { name: t("al_w_h4_t2").replace(/\s*\[\d+\]/g, "") })}>
        <table className={`${TABLE} min-w-[680px]`} data-testid="al-t2">
          <thead lang={lang}>
            <tr>
              <th className={`${TH} ${STICKY_TH} min-w-[8.5rem]`}>{t("al_w_t2_platform")}</th>
              {heads.map((h) => <th key={h} className={`${TH} text-right`}>{t(h)}</th>)}
              <th className={`${TH} text-right`}>{t("al_w_t2_tco")}</th>
              <th className={`${TH} text-right`}>{t("al_w_t2_vsfloor")}</th>
              <th className={`${TH} text-right`}>{t("al_w_t2_vsmed")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={r.air ? AIR_ROW : ""} data-row={r.id}>
                <td className={`${TD} ${STICKY_TD} ${r.air ? STICKY_AIR : ""} text-primary`}>{r.name} <Cites refs={r.refs} /></td>
                {COST_LAYERS.map((l) => <td key={l.key} className={`${TD} ${NUM13}`}>{usd(r.c[l.key], lang)}</td>)}
                <td className={`${TD} ${NUM13} font-semibold text-primary`}>{usd(total(r.c), lang)}</td>
                <td className={`${TD} ${NUM13}`}>{r.id === "floor" ? times(1, lang) : times(multiple(r.id as PlatformId), lang)}</td>
                <td className={`${TD} ${NUM13}`}>{signedPct(r.id === "floor" ? (FLOOR_TOTAL - MEDIAN_TOTAL) / MEDIAN_TOTAL : vsMedian(r.id as PlatformId), lang)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <figcaption className={CAP}>
        {fill(t("al_w_t2_cap"), { operators: PAPER.basis.operators, assets: PAPER.basis.assets, fte: usd(PAPER.basis.fteLoadedPerYear, lang) })}
      </figcaption>
    </figure>
  );
}

const T5_ORDER: PlatformId[] = ["airlock", "diy", "teleport", "claroty", "beyondtrust", "cyberark", "delinea"];

/** Table 5: the unweighted ten-dimension matrix, the highest score in each row marked. */
export function CapabilityTable() {
  const { t } = useLanguage();
  const lang = useLang();
  const best = DIMENSIONS.map((_, d) => Math.max(...T5_ORDER.map((id) => SCORES[id][d])));
  const airLeads = DIMENSIONS.filter((_, d) => SCORES.airlock[d] === best[d]).length;
  return (
    <figure>
      <div className={TABLE_WRAP} tabIndex={0} role="region" aria-label={fill(t("al_w_scroll_t"), { name: t("al_w_h7_t5").replace(/\s*\[\d+\]/g, "") })}>
        <table className={`${TABLE} min-w-[600px]`} data-testid="al-t5">
          <thead lang={lang}>
            <tr>
              <th className={`${TH} ${STICKY_TH}`}>{t("al_w_t5_dim")}</th>
              {T5_ORDER.map((id) => <th key={id} className={`${TH} text-right`}>{platform(id).short}</th>)}
            </tr>
          </thead>
          <tbody>
            {DIMENSIONS.map((dim, d) => (
              <tr key={dim}>
                <td className={`${TD} ${STICKY_TD} text-primary`}>{dim}</td>
                {T5_ORDER.map((id) => {
                  const v = SCORES[id][d];
                  return (
                    <td key={id} className={`${TD} text-right font-mono tabular-nums ${id === "airlock" ? "bg-[var(--al-accent-soft)] font-semibold text-primary" : ""}`}>
                      {num(v, 1, lang)}
                      {v === best[d] ? " ▲" : ""}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <figcaption className={CAP}>{fill(t("al_w_t5_cap"), { air: airLeads, dims: DIMENSIONS.length })}</figcaption>
    </figure>
  );
}

/** Table 6: one leadership function at a time, picked with pressed chips; every row printed in print. */
export function LeadershipTabs() {
  const { t } = useLanguage();
  const [cur, setCur] = useState(0);
  const fields = [
    ["al_w_t6_concern", "concern"],
    ["al_w_t6_yard", "yardstick"],
    ["al_w_t6_obs", "observed"],
    ["al_w_t6_std", "standard"],
  ] as const;
  const panel = (i: number) => (
    <div className="grid gap-4 sm:grid-cols-2">
      {fields.map(([label, f]) => (
        <div key={f} className={`rounded-xl border p-4 ${f === "standard" ? "border-dutchOrange bg-[var(--al-accent-soft)]" : "border-hairline bg-surface"}`}>
          <span className={FIG_LABEL}>{t(label)}</span>
          <p className="mt-1.5 text-[14px] leading-relaxed text-primary">
            {LEADERSHIP[i][f]}
            {f === "yardstick" && <Cites refs={LEADERSHIP[i].refs} />}
          </p>
        </div>
      ))}
    </div>
  );
  return (
    <div className="space-y-4">
      <span className={FIG_LABEL}>{t("al_w_t6")}</span>
      {/* Pressed chips, like every other picker in the kit: one function's panel at a time. */}
      <div className="flex flex-wrap gap-2 print:hidden" role="group" aria-label={t("al_w_t6")}>
        {LEADERSHIP.map((r, i) => (
          <button key={r.role} type="button" aria-pressed={i === cur} aria-controls="al-t6-panel" className={CHIP} onClick={() => setCur(i)}>
            {r.role}
          </button>
        ))}
      </div>
      <div id="al-t6-panel" className="print:hidden" data-testid="al-t6-panel">
        {panel(cur)}
      </div>
      <div className="hidden space-y-6 print:block">
        {LEADERSHIP.map((r, i) => (
          <div key={r.role}>
            <b className="text-primary">{r.role}</b>
            {panel(i)}
          </div>
        ))}
      </div>
    </div>
  );
}

/** The v2.2.0 re-measure beside the paper's audit. */
export function MeasureTable() {
  const { t } = useLanguage();
  const lang = useLang();
  const { v22, paper } = AIRLOCK_CODE;
  const rows: [string, number, number][] = [
    ["al_w_ms_loc", v22.backendPythonLoc, paper.backendPythonLoc],
    ["al_w_ms_mod", v22.modules, paper.modules],
    ["al_w_ms_mig", v22.migrations, paper.migrations],
    ["al_w_ms_deps", v22.pypiDeps, paper.pypiDeps],
    ["al_w_ms_sbom", v22.sbomComponents, paper.sbomComponents],
    ["al_w_ms_copy", v22.copyleft, paper.copyleft],
  ];
  return (
    <div>
      <div className={TABLE_WRAP} tabIndex={0} role="region" aria-label={fill(t("al_w_scroll_t"), { name: t("al_w_ms_facts") })}>
        <table className={`${TABLE} min-w-[420px]`} data-testid="al-measure">
          <thead lang={lang}>
            <tr>
              <th className={`${TH} ${STICKY_TH}`}>{t("al_w_ms_facts")}</th>
              <th className={`${TH} text-right`}>{`${v22.tag} · ${v22.commit}`}</th>
              <th className={`${TH} text-right`}>{fill(t("al_w_ms_paper"), { commit: paper.commit })}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([k, a, b]) => (
              <tr key={k}>
                <td className={`${TD} ${STICKY_TD} text-primary`}>{t(k)}</td>
                <td className={`${TD} text-right font-mono font-semibold tabular-nums text-primary`}>{num(a, 0, lang)}</td>
                <td className={`${TD} text-right font-mono tabular-nums`}>{num(b, 0, lang)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={CAP}>
        <WithCites text={fill(t("al_w_ms_cap"), { loc: num(paper.totalLoc, 0, lang), commit: paper.commit })} />
      </p>
    </div>
  );
}

/** Section 9: the four playbook steps. */
export function Playbook() {
  return (
    <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {PLAYBOOK.map((s, i) => (
        <li key={s} className="rounded-xl border border-hairline bg-surface p-4 text-[14px] font-medium leading-snug text-primary">
          <span className="mb-2 block font-mono text-[12px] text-[var(--al-accent-ink)]">{String(i + 1).padStart(2, "0")}</span>
          {s}
        </li>
      ))}
    </ol>
  );
}

/** Section 8: the best-fit summary, one line per architecture family. */
export function BestFit() {
  return (
    <ul className="space-y-3">
      {BEST_FIT.map((b) => (
        <li key={b.text} className={`rounded-xl border p-4 text-[15px] leading-relaxed ${(b.platforms as readonly string[]).includes("airlock") ? "border-dutchOrange bg-[var(--al-accent-soft)] text-primary" : "border-hairline bg-surface text-secondary"}`}>
          <b className="text-primary">{b.platforms.map((id) => platform(id).name).join(" and ")}.</b> {b.text} <Cites refs={b.refs} />
        </li>
      ))}
    </ul>
  );
}
