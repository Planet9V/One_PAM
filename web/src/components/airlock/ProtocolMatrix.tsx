"use client";

/**
 * ProtocolMatrix (Table 4): seven platforms by six transports. Column heads and cell text are the paper's
 * (PROTOCOL_COLUMNS, PROTOCOLS); the marks are the mockup's reading (protocolMarks.ts). Filter chips pick one
 * transport and dim the rest. The table scrolls inside its own frame on a phone, so the page never scrolls sideways;
 * the platform column stays in view, and picking a transport scrolls its column into view beside it.
 */
import React, { useEffect, useRef, useState } from "react";
import { useReducedMotionSafe } from "@/components/airlock/useReducedMotionSafe";
import { useLanguage } from "@/context/LanguageContext";
import { PROTOCOLS, PROTOCOL_COLUMNS, platform } from "@/lib/airlock/whitepaper";
import { fill } from "@/lib/airlock/format";
import { WithCites } from "./Cite";
import { PROTOCOL_ROWS, type Mark } from "./protocolMarks";
import { CAP, CHIP, FIG_LABEL, PLATE, PLATE_HEAD } from "./ui";

/** The platform column: in view while the transports scroll under it (an opaque plate background, so cells pass behind). */
// The left shadow paints over the cell spacing beside it, where scrolled cells would otherwise show through.
const STICKY = "sticky left-0 z-[1] bg-surface shadow-[-10px_0_0_0_var(--bg-surface)] print:static";

function MarkIcon({ m, air }: { m: Mark; air?: boolean }) {
  const c = air ? "#E05A10" : "var(--al-comp)";
  const bg = m === "f" ? c : m === "h" ? `linear-gradient(90deg,${c} 50%,transparent 50%)` : "transparent";
  return <i aria-hidden className="mt-px block h-3.5 w-3.5 flex-none rounded-full border-2" style={{ borderColor: c, background: bg }} data-mark={m} />;
}

export function ProtocolMatrix({ fig }: { fig?: string }) {
  const { t } = useLanguage();
  const [col, setCol] = useState(-1);
  const markLabel: Record<Mark, string> = { f: t("al_j_pm_full"), h: t("al_j_pm_half"), n: t("al_j_pm_none") };
  const dim = (i: number) => (col >= 0 && col !== i ? "opacity-25" : "");
  const reduce = useReducedMotionSafe();
  const region = useRef<HTMLDivElement>(null);

  // A picked transport's column may sit off to the right on a phone: bring its header next to the sticky platform
  // column. Only on a pick, never on mount.
  useEffect(() => {
    const box = region.current;
    if (col < 0 || !box) return;
    const head = box.querySelector<HTMLElement>(`th[data-col="${col}"]`);
    const sticky = box.querySelector<HTMLElement>("th[data-sticky]");
    if (!head) return;
    const left = head.getBoundingClientRect().left - box.getBoundingClientRect().left + box.scrollLeft - (sticky?.offsetWidth ?? 0) - 8;
    const to = Math.max(0, left);
    if (typeof box.scrollTo === "function") box.scrollTo({ left: to, behavior: reduce ? "auto" : "smooth" });
    else box.scrollLeft = to;
  }, [col, reduce]);

  return (
    <div className={PLATE} data-testid="al-protocols">
      <div className={PLATE_HEAD}>
        <span className={FIG_LABEL}>
          {fig ? `${fig} · ` : ""}
          {fill(t("al_j_pm_fig"), { p: PROTOCOL_ROWS.length, c: PROTOCOL_COLUMNS.length })}
        </span>
      </div>
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label={t("al_j_pm_filter")}>
        <button type="button" className={CHIP} aria-pressed={col === -1} onClick={() => setCol(-1)}>
          {t("al_j_pm_all")}
        </button>
        {PROTOCOL_COLUMNS.map((h, i) => (
          <button key={h} type="button" className={CHIP} aria-pressed={col === i} onClick={() => setCol(i)}>
            {h}
          </button>
        ))}
      </div>
      <div ref={region} className="relative -mx-1 overflow-x-auto px-1 pb-1 print:overflow-visible" tabIndex={0} role="region" aria-label={fill(t("al_j_pm_fig"), { p: PROTOCOL_ROWS.length, c: PROTOCOL_COLUMNS.length })}>
        <table className="w-full min-w-[880px] border-separate border-spacing-1.5 text-left print:min-w-0 print:text-[10px]">
          <thead>
            <tr>
              <th scope="col" data-sticky className={`${STICKY} w-[140px] px-1.5 align-bottom font-mono text-[10px] font-normal uppercase tracking-[0.05em] text-muted`}>
                {t("al_j_pm_platform")}
              </th>
              {PROTOCOL_COLUMNS.map((h, i) => (
                <th key={h} scope="col" data-col={i} className={`px-1.5 align-bottom font-mono text-[10px] font-normal uppercase tracking-[0.05em] text-muted transition-opacity ${dim(i)}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {PROTOCOL_ROWS.map((r) => {
              const air = r.id === "airlock";
              return (
                <tr key={r.id} data-row={r.id}>
                  <th scope="row" className={`${STICKY} px-1.5 text-[13px] font-semibold print:text-[10px] ${air ? "text-primary" : "text-secondary"}`}>
                    {platform(r.id).name}
                  </th>
                  {PROTOCOLS[r.id].map((cell, i) => (
                    <td
                      key={i}
                      data-col={i}
                      className={`rounded-[9px] border p-2 align-top text-[11.5px] leading-snug print:p-1 print:text-[9px] transition-opacity duration-200 ${air ? "border-[var(--al-accent-line)] bg-[var(--al-accent-soft)] text-primary" : "border-hairline bg-surface text-secondary"} ${dim(i)} ${col === i ? (air ? "border-dutchOrange" : "border-primary") : ""}`}
                    >
                      <span className="flex items-start gap-1.5">
                        <MarkIcon m={r.marks[i]} air={air} />
                        <span>
                          {cell}
                          <span className="sr-only"> ({markLabel[r.marks[i]]})</span>
                        </span>
                      </span>
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-[12.5px] text-secondary">
        {(["f", "h", "n"] as Mark[]).map((m) => (
          <span key={m} className="inline-flex items-center gap-2">
            <MarkIcon m={m} />
            {markLabel[m]}
          </span>
        ))}
      </div>
      <p className={CAP}>
        <WithCites text={t("al_j_pm_cap")} />
      </p>
    </div>
  );
}
