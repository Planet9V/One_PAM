"use client";

/**
 * ScenarioChooser (Table 5, Figure 7): pick an environment (the paper's scenarios A to D) and the seven platforms
 * rank by its published score; drag any of the ten weights and the ranking is recomputed live from Table 5 with
 * weighted(). The sliders start at the fitted weights, which reproduce every published score; the visitor is told so.
 */
import React, { useEffect, useMemo, useState } from "react";
import { useLanguage } from "@/context/LanguageContext";
import { DIMENSIONS, SCENARIOS, SCORES, platform, ranking, type PlatformId, type ScenarioId } from "@/lib/airlock/whitepaper";
import { fill, num, pct0 } from "@/lib/airlock/format";
import { useReducedMotionSafe } from "@/components/airlock/useReducedMotionSafe";
import { WithCites } from "./Cite";
import { CAP, FIG_LABEL, NOTE, PLATE, PLATE_HEAD } from "./ui";
import { fmtLang } from "./useInViewOnce";

const ROW_H = 46;
const IDS = Object.keys(SCORES) as PlatformId[];
const toSlider = (w: readonly number[]) => w.map((x) => Math.round(x * 100));
const leaderOf = (s: (typeof SCENARIOS)[number]) => (Object.entries(s.published) as [PlatformId, number][]).sort((a, b) => b[1] - a[1])[0];

export function ScenarioChooser({ open = "D", fig }: { open?: ScenarioId; fig?: string }) {
  const { t, language } = useLanguage();
  const lang = fmtLang(language);
  const reduce = useReducedMotionSafe();
  const [preset, setPreset] = useState<ScenarioId | null>(open);
  const [w, setW] = useState<number[]>(() => toSlider(SCENARIOS.find((s) => s.id === open)!.fittedWeights));
  const [details, setDetails] = useState(false);
  const id = React.useId();

  useEffect(() => {
    if (typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(min-width: 960px)").matches) setDetails(true);
  }, []);

  const sc = preset ? SCENARIOS.find((s) => s.id === preset)! : null;
  const ranked = useMemo(
    () => (sc ? IDS.map((p) => ({ id: p, score: sc.published[p] })).sort((a, b) => b.score - a.score) : ranking(w)),
    [sc, w],
  );
  const sum = w.reduce((a, b) => a + b, 0) || 1;
  const lead = ranked[0];
  const airAt = ranked.findIndex((r) => r.id === "airlock");
  const f2 = (v: number) => num(v, 2, lang);

  const pick = (s: (typeof SCENARIOS)[number]) => {
    setPreset(s.id);
    setW(toSlider(s.fittedWeights));
  };

  const capVals: Record<string, string> = {};
  for (const s of SCENARIOS) {
    const [pid, score] = leaderOf(s);
    capVals[`l${s.id}`] = platform(pid).short;
    capVals[`s${s.id}`] = f2(score);
  }

  return (
    <div className={PLATE} data-testid="al-scenario">
      <div className={PLATE_HEAD}>
        <span className={FIG_LABEL}>
          {fig ? `${fig} · ` : ""}
          {t("al_c_sc_label")}
        </span>
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div>
          <div className="grid grid-cols-2 gap-2" role="group" aria-label={t("al_c_sc_env")}>
            {SCENARIOS.map((s) => (
              <button
                key={s.id}
                type="button"
                aria-pressed={preset === s.id}
                onClick={() => pick(s)}
                data-s={s.id}
                className="min-h-16 rounded-xl border border-[var(--al-line2)] bg-surface px-3 py-2.5 text-left text-primary transition-colors duration-150 aria-pressed:border-[var(--text-primary)] aria-pressed:bg-[var(--text-primary)] aria-pressed:text-[var(--bg-canvas)]"
              >
                <span className="block font-mono text-[10.5px] opacity-70">{fill(t("al_c_sc_scenario"), { id: s.id })}</span>
                <b className="mt-0.5 block text-[13px] leading-tight">{s.name}</b>
              </button>
            ))}
          </div>
          <details className="mt-3.5" open={details} onToggle={(e) => setDetails((e.target as HTMLDetailsElement).open)}>
            <summary className="flex min-h-9 cursor-pointer list-none items-center text-[13.5px] font-semibold text-primary">
              {t("al_c_sc_drag")}
              <span className="ml-2 font-mono text-[var(--al-accent-ink)]" aria-hidden>{details ? "−" : "+"}</span>
            </summary>
            <p className={`${NOTE} mt-2`} data-testid="al-sc-fitted">{t("al_c_sc_fitted")}</p>
            <div className="mt-3 grid gap-1">
              {DIMENSIONS.map((d, i) => (
                <div key={d} className="grid grid-cols-[1fr_46px] items-center gap-x-2 gap-y-0.5">
                  <label htmlFor={`${id}-${i}`} className="text-[12.5px] leading-snug text-secondary">
                    {fill(t("al_c_sc_dim"), { n: i + 1, d })}
                  </label>
                  <output htmlFor={`${id}-${i}`} className="text-right font-mono text-[12px] text-primary">
                    {pct0(w[i] / sum, lang)}
                  </output>
                  <input
                    id={`${id}-${i}`}
                    type="range"
                    min={0}
                    max={40}
                    step={1}
                    value={w[i]}
                    data-i={i}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setW((cur) => cur.map((x, j) => (j === i ? v : x)));
                      setPreset(null);
                    }}
                    className="col-span-2 m-0 h-[26px] w-full accent-dutchOrange"
                  />
                </div>
              ))}
            </div>
          </details>
        </div>

        <div>
          <div
            className={`mb-4 rounded-xl border p-3.5 text-[14.5px] text-secondary ${lead.id === "airlock" ? "border-dutchOrange bg-[var(--al-accent-soft)]" : "border-hairline bg-subtle"}`}
            aria-live="polite"
            data-testid="al-sc-winner"
          >
            <span className={FIG_LABEL}>{sc ? `${fill(t("al_c_sc_scenario"), { id: sc.id })} · ${sc.name}` : t("al_c_sc_own")}</span>
            <b className="block font-display font-semibold tracking-tight text-[1.25rem] font-normal leading-tight text-primary">
              {fill(t("al_c_sc_leads"), { name: platform(lead.id).name, score: f2(lead.score) })}
            </b>
            {sc ? sc.note : fill(t("al_c_sc_air_place"), { score: f2(ranked[airAt].score), place: airAt + 1, count: ranked.length })}
          </div>
          <ol className="relative" style={{ height: IDS.length * ROW_H }} data-testid="al-sc-rank">
            {IDS.map((pid) => {
              const i = ranked.findIndex((r) => r.id === pid);
              const r = ranked[i];
              const air = pid === "airlock";
              return (
                <li
                  key={pid}
                  data-id={pid}
                  data-place={i + 1}
                  className={`absolute inset-x-0 grid h-[46px] grid-cols-[22px_96px_1fr_48px] items-center gap-2 text-[13px] sm:grid-cols-[22px_118px_1fr_56px] ${air ? "font-bold text-primary" : "text-secondary"}`}
                  style={{ transform: `translateY(${i * ROW_H}px)`, transition: reduce ? "none" : "transform .6s cubic-bezier(.32,.72,0,1)" }}
                >
                  <span className="font-mono text-[11.5px] text-muted">{i + 1}</span>
                  <span className="truncate">{platform(pid).short}</span>
                  <span className="h-[22px] overflow-hidden rounded-r bg-[var(--bg-input)]">
                    <span className="block h-full rounded-r" style={{ width: `${r.score * 10}%`, background: air ? "var(--color-accent)" : "var(--al-comp)", transition: reduce ? "none" : "width .6s" }} />
                  </span>
                  <span className="text-right font-mono" data-score={pid}>
                    {f2(r.score)}
                    {i === 0 && <span className="text-[var(--al-accent-ink)]"> ★</span>}
                  </span>
                </li>
              );
            })}
          </ol>
          <p className={`${NOTE} mt-2`}>{sc ? fill(t("al_c_sc_focus"), { f: sc.focus }) : t("al_c_sc_norm")}</p>
        </div>
      </div>
      <p className={CAP}>
        <WithCites text={fill(t("al_c_sc_cap"), capVals)} />
      </p>
    </div>
  );
}
