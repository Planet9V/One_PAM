"use client";

/**
 * RenewalCheck (Section 8): the paper's five questions to ask before a PAM renewal, as a checklist. Questions and
 * checks are the paper's text (RENEWAL_QUESTIONS); ticking gives a count and the questions still open, then the
 * session and the PDF.
 */
import React, { useState } from "react";
import Link from "next/link";
import { Download } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import { RENEWAL_QUESTIONS } from "@/lib/airlock/whitepaper";
const bookHref = () => "/solutions/electric-coop#pilot-section";
import { fill } from "@/lib/airlock/format";
import { Cites } from "./Cite";
import { WP_WITH } from "./WhitepaperDownload";
import { BTN_PRI, BTN_SEC, FIG_LABEL, NUM } from "./ui";

export function RenewalCheck() {
  const { t } = useLanguage();
  const total = RENEWAL_QUESTIONS.length;
  const [done, setDone] = useState<boolean[]>(() => RENEWAL_QUESTIONS.map(() => false));
  const n = done.filter(Boolean).length;
  const open = RENEWAL_QUESTIONS.filter((_, i) => !done[i]).map((q) => q.title);
  const msg = n === total ? t("al_j_rq_all") : n === 0 ? t("al_j_rq_none") : fill(t("al_j_rq_open"), { list: open.join("; ") });

  return (
    <div data-testid="al-renewal">
      <div className="grid gap-2.5">
        {RENEWAL_QUESTIONS.map((q, i) => (
          <label
            key={q.title}
            className={`grid cursor-pointer grid-cols-[auto_auto_1fr] items-start gap-3 rounded-[14px] border p-4 transition-colors duration-150 ${done[i] ? "border-dutchOrange bg-[var(--al-accent-soft)]" : "border-hairline bg-surface hover:border-[var(--al-comp)]"}`}
          >
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 accent-[#C64405]"
              checked={done[i]}
              onChange={(e) => setDone((d) => d.map((v, j) => (j === i ? e.target.checked : v)))}
            />
            <span className={`font-mono text-[12px] text-[var(--al-accent-ink)] ${NUM}`}>{String(i + 1).padStart(2, "0")}</span>
            <span>
              <b className="block text-[15px] text-primary">{q.title}</b>
              <span className="mt-1 block text-[14px] leading-relaxed text-secondary">
                {q.question} <Cites refs={q.refs} />
              </span>
              <span className="mt-2 block rounded-lg border border-hairline bg-subtle px-3 py-2 text-[13px] leading-relaxed text-secondary">
                <i className="mr-1.5 font-mono text-[11px] not-italic uppercase tracking-[0.1em] text-muted">{t("al_j_rq_check")}</i>
                {q.check}
              </span>
            </span>
          </label>
        ))}
      </div>
      <div className="mt-4 rounded-2xl border border-hairline bg-surface p-5 shadow-[var(--shadow-plate)]" aria-live="polite">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <span className={FIG_LABEL}>{t("al_j_rq_answered")}</span>
            <div className={`text-[2rem] leading-tight text-primary ${NUM}`} data-testid="al-rq-count">
              {fill(t("al_j_rq_count"), { n, total })}
            </div>
          </div>
          <div className="flex min-w-[160px] max-w-[320px] flex-1 gap-1.5" aria-hidden>
            {RENEWAL_QUESTIONS.map((_, i) => (
              <i key={i} className={`h-2 flex-1 rounded-full ${i < n ? "bg-dutchOrange" : "bg-[var(--al-comp-soft)]"}`} />
            ))}
          </div>
        </div>
        <p className="mt-3 text-[14.5px] text-secondary" data-testid="al-rq-msg">
          {msg}
        </p>
        <div className="mt-4 flex flex-wrap gap-2.5">
          <Link className={`${BTN_PRI} min-h-9 text-[13px]`} href={bookHref()}>
            {t("close_book_cta")}
          </Link>
          <a className={`${BTN_SEC} min-h-9 text-[13px]`} href={`/downloads/${WP_WITH.file}`} download>
            <Download className="h-4 w-4" aria-hidden /> {t("al_dl_with")}
          </a>
        </div>
      </div>
    </div>
  );
}
