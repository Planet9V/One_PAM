"use client";

/**
 * ArchitectureStack (Figure 2 and Table 1): the five architectural models drawn as the servers a buyer stands up.
 * Pick one to read its hosts, tenancy, licence and air-gap fit (the paper's Table 1 text, from the data module).
 * Below, the source and licence transparency spectrum. Airlock's model opens first.
 */
import React, { useState } from "react";
import { useLanguage } from "@/context/LanguageContext";
import { AIRLOCK_CODE, ARCHITECTURES, TRANSPARENCY, platform } from "@/lib/airlock/whitepaper";
import { fill, num } from "@/lib/airlock/format";
import { Cites, WithCites } from "./Cite";
import { FIG_LABEL, PLATE, PLATE_HEAD } from "./ui";
import { ARCH_STACKS, TRANSPARENCY_FILL, type ServerKind } from "./archStacks";
import { fmtLang } from "./useInViewOnce";

const names = (ids: readonly string[]) => ids.map((id) => platform(id as Parameters<typeof platform>[0]).name).join("; ");
const isAir = (a: (typeof ARCHITECTURES)[number]) => (a.platforms as readonly string[]).includes("airlock");

function Server({ label, kind, air }: { label: string; kind: ServerKind; air: boolean }) {
  const style: React.CSSProperties = air
    ? { background: "var(--al-accent-soft)", borderColor: "var(--color-accent)" }
    : kind === "paid"
      ? { background: "repeating-linear-gradient(135deg,var(--al-comp-soft) 0 4px,transparent 4px 7px)", borderColor: "var(--al-comp)" }
      : { background: "var(--al-comp-soft)", borderColor: "var(--al-comp)" };
  return (
    <span
      className={`block min-h-[15px] break-words border px-1.5 py-px font-mono text-[8.5px] leading-[12px] text-secondary ${kind === "cloud" ? "rounded-lg border-dashed" : "rounded-[3px]"}`}
      style={style}
      data-kind={kind}
    >
      {label}
    </span>
  );
}

export function ArchitectureStack({ fig }: { fig?: string }) {
  const { t, language } = useLanguage();
  const lang = fmtLang(language);
  const [open, setOpen] = useState(ARCHITECTURES.findIndex(isAir));
  const a = ARCHITECTURES[open];
  const m = AIRLOCK_CODE.v22;
  const measured = fill(t("al_c_arch_measured"), {
    tag: m.tag,
    commit: m.commit,
    loc: num(m.backendPythonLoc, 0, lang),
    sbom: m.sbomComponents,
    copyleft: m.copyleft,
  });

  return (
    <div className={PLATE} data-testid="al-arch">
      <div className={PLATE_HEAD}>
        <span className={FIG_LABEL}>
          {fig ? `${fig} · ` : ""}
          {t("al_c_arch_label")}
        </span>
        <span className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-secondary">
          <span className="inline-flex items-center gap-1.5">
            <i className="inline-block h-3 w-3 rounded-sm border border-[var(--al-comp)]" style={{ background: "repeating-linear-gradient(135deg,var(--al-comp) 0 3px,transparent 3px 6px)" }} aria-hidden />
            {t("al_c_arch_paid")}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <i className="inline-block h-3 w-3 rounded-[5px] border border-dashed border-[var(--al-comp)]" aria-hidden />
            {t("al_c_arch_cloud")}
          </span>
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
        {ARCHITECTURES.map((x, i) => {
          const air = isAir(x);
          const on = i === open;
          return (
            <button
              key={x.n}
              type="button"
              aria-pressed={on}
              onClick={() => setOpen(i)}
              data-arch={x.n}
              className={`flex min-h-[210px] flex-col gap-2.5 rounded-[14px] border bg-surface p-3 text-left transition-[border-color,box-shadow,transform] duration-300 hover:-translate-y-0.5 motion-reduce:hover:translate-y-0 ${
                on ? (air ? "border-dutchOrange shadow-[0_0_0_1px_#E05A10]" : "border-[var(--text-primary)] shadow-[0_0_0_1px_var(--text-primary)]") : "border-hairline hover:border-[var(--text-secondary)]"
              } ${air ? "last:col-span-2 sm:last:col-span-1" : ""}`}
            >
              <span className="font-mono text-[10.5px] text-muted">{fill(t("al_c_arch_model"), { n: x.n })}</span>
              <b className="text-[13.5px] leading-tight text-primary">{x.name}</b>
              <span className="text-[12px] text-muted">{names(x.platforms)}</span>
              <span className="mt-auto flex flex-col-reverse gap-[3px]" aria-hidden>
                {ARCH_STACKS[x.n].map(([label, kind], j) => (
                  <Server key={j} label={label} kind={kind} air={air} />
                ))}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-3.5 grid gap-4 rounded-[14px] border border-hairline bg-subtle p-4 sm:p-5 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1fr)_minmax(0,1fr)]" aria-live="polite" data-testid="al-arch-detail">
        <div>
          <span className={FIG_LABEL}>{fill(t("al_c_arch_model"), { n: a.n })}</span>
          <h4 className="mt-1 font-display font-semibold tracking-tight text-[1.3rem] leading-tight text-primary">{a.name}</h4>
          <p className="mt-1.5 text-[13.5px] text-secondary">
            {names(a.platforms)} <Cites refs={a.refs} />
          </p>
        </div>
        <dl className="grid gap-2.5">
          <div>
            <dt className={FIG_LABEL}>{t("al_c_arch_hosts")}</dt>
            <dd className="mt-0.5 text-[13.5px] text-secondary">{a.prereqs}</dd>
          </div>
          <div>
            <dt className={FIG_LABEL}>{t("al_c_arch_tenancy")}</dt>
            <dd className="mt-0.5 text-[13.5px] text-secondary">{a.tenancy}</dd>
          </div>
        </dl>
        <dl className="grid gap-2.5">
          <div>
            <dt className={FIG_LABEL}>{t("al_c_arch_licence")}</dt>
            <dd className="mt-0.5 text-[13.5px] text-secondary">
              {a.licence}
              {isAir(a) && <span className="mt-1 block" data-testid="al-arch-measured">{measured}</span>}
            </dd>
          </div>
          <div>
            <dt className={FIG_LABEL}>{t("al_c_arch_airgap")}</dt>
            <dd className="mt-0.5 text-[13.5px] text-secondary">{a.airGap}</dd>
          </div>
        </dl>
      </div>

      <div className={`${FIG_LABEL} mt-6`}>{t("al_c_arch_spectrum")}</div>
      <div className="mt-3 grid gap-2 md:grid-cols-3">
        {TRANSPARENCY.map((b, i) => {
          const air = (b.platforms as readonly string[]).includes("airlock");
          const note = "note" in b ? b.note : undefined;
          return (
            <div key={b.band} className={`rounded-xl border p-3.5 text-[13px] text-secondary ${air ? "border-[var(--al-accent-line)] bg-[var(--al-accent-soft)]" : "border-hairline bg-surface"}`} data-band={i}>
              <div className="mb-2.5 h-1.5 overflow-hidden rounded-sm bg-[var(--al-comp-soft)]" aria-hidden>
                <i className="block h-full" style={{ width: `${TRANSPARENCY_FILL[i] * 100}%`, background: air ? "var(--color-accent)" : "var(--al-comp)" }} />
              </div>
              <span className={`mb-2 block font-mono text-[10.5px] uppercase tracking-[0.06em] ${air ? "text-[var(--al-accent-ink)]" : "text-muted"}`}>{b.band}</span>
              <b className="mb-1 block text-[13.5px] text-primary">{names(b.platforms)}</b>
              {note ? `${note}. ` : ""}
              <WithCites text={t(`al_c_tr_${i}`)} /> <Cites refs={b.refs} />
            </div>
          );
        })}
      </div>
    </div>
  );
}
