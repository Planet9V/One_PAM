"use client";

import React from "react";
import Link from "next/link";
import { Download } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import { AIRLOCK_DOWNLOADS, formatMegabytes } from "@/lib/airlock/downloads";
import { PAPER } from "@/lib/airlock/whitepaper";
import { fill } from "@/lib/airlock/format";
import { BTN_PRI, BTN_SEC, FIG_LABEL, NOTE } from "./ui";

export const WP_WITH = AIRLOCK_DOWNLOADS.find((d) => d.id === "airlock-wp")!;
export const WP_NEUTRAL = AIRLOCK_DOWNLOADS.find((d) => d.id === "airlock-wp-neutral")!;
const href = (file: string) => `/downloads/${file}`;

function Cover({ long }: { long?: boolean }) {
  const { t } = useLanguage();
  return (
    <div className="rounded-xl border border-white/[0.12] bg-gradient-to-br from-[#162034] via-[#111A2B] to-[#0C121E] p-4 text-white">
      <span className="block font-mono text-[10px] uppercase tracking-[0.18em] text-[#FF9D6E]">
        {t("al_dl_cover")}
      </span>
      <b className="mt-2 block font-display text-[17px] font-semibold leading-snug text-white">
        {long ? PAPER.title : PAPER.title.split(":")[0]}
      </b>
    </div>
  );
}

function Buttons({ book, size = "sm" }: { book?: boolean; size?: "sm" | "md" }) {
  const { t } = useLanguage();
  const s = size === "sm" ? " min-h-9 py-2 text-center text-[12.5px] leading-snug" : " py-2";
  return (
    <>
      <a className={BTN_PRI + s} href={href(WP_WITH.file)} download data-testid="al-dl-with">
        <Download className="h-4 w-4" aria-hidden /> {t("al_dl_with")}
      </a>
      <a className={BTN_SEC + s} href={href(WP_NEUTRAL.file)} download data-testid="al-dl-neutral">
        <Download className="h-4 w-4" aria-hidden /> {t("al_dl_neutral")}
      </a>
      {book && (
        <Link className={BTN_SEC + s} href="/solutions/electric-coop#pilot-section">
          {t("close_book_cta")}
        </Link>
      )}
    </>
  );
}

export function WhitepaperDownload({
  variant = "card",
  readHref = "/whitepaper",
}: {
  variant?: "card" | "panel" | "bar";
  readHref?: string;
}) {
  const { t, language } = useLanguage();
  const lang = language === "nl" ? "nl" : "en";
  const size = formatMegabytes(WP_WITH.bytes, lang);

  if (variant === "bar") {
    return (
      <div className="flex items-center justify-between gap-3 border-t border-white/[0.1] bg-[#0C0E12] px-4 py-2.5 shadow-[0_18px_44px_-12px_rgba(0,0,0,0.7)]">
        <span className="text-[13px] text-[#A1A7B3]">
          <b className="text-[#F4F5F7]">{t("al_dl_card_label")}</b> · {WP_WITH.pages}{" "}
          {t("al_dl_pages").toLowerCase()} · {size}
        </span>
        <a className={`${BTN_PRI} min-h-9 text-[13px]`} href={href(WP_WITH.file)} download>
          <Download className="h-4 w-4" aria-hidden /> PDF
        </a>
      </div>
    );
  }

  if (variant === "panel") {
    return (
      <div className="grid items-center gap-6 rounded-2xl border border-white/[0.08] bg-[#11141A] p-5 shadow-sm sm:p-7 md:grid-cols-[260px_1fr]">
        <Cover long />
        <div>
          <div className="flex flex-wrap gap-2.5">
            {readHref && (
              <Link className={BTN_PRI} href={readHref}>
                {t("al_dl_read")}
              </Link>
            )}
            <Buttons size="md" />
          </div>
          <p className={`${NOTE} mt-4`}>
            {fill(t("al_dl_note"), { pages: WP_WITH.pages, size })}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#11141A] p-5 shadow-sm"
      data-testid="al-dl-card"
    >
      <Cover />
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[13px]">
        <dt className={FIG_LABEL}>{t("al_dl_edition")}</dt>
        <dd className="text-[#F4F5F7]">{t("al_dl_edition_with")}</dd>
        <dt className={FIG_LABEL}>{t("al_dl_pages")}</dt>
        <dd className="text-[#F4F5F7]">{WP_WITH.pages}</dd>
        <dt className={FIG_LABEL}>{t("al_dl_size")}</dt>
        <dd className="text-[#F4F5F7]">{size}</dd>
        <dt className={FIG_LABEL}>{t("al_dl_date")}</dt>
        <dd className="text-[#F4F5F7]">{t("al_dl_date_v")}</dd>
      </dl>
      <div className="grid gap-2">
        <Buttons book />
      </div>
    </div>
  );
}
