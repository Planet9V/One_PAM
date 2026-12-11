"use client";

/**
 * The whitepaper's contents with reading progress: a sticky column on wide screens, a sticky strip that scrolls
 * sideways on a phone. The links are plain anchors (they work without JavaScript); the progress and the current
 * section follow the scroll position of the article. Hidden in print.
 */
import React, { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/context/LanguageContext";
import { FIG_LABEL } from "../ui";

export const WP_SECTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

export function readingState(articleTop: number, articleHeight: number, viewport: number, sectionTops: number[]) {
  const span = Math.max(1, articleHeight - viewport * 0.6);
  const done = Math.min(1, Math.max(0, (-articleTop + 120) / span));
  let active = 0;
  sectionTops.forEach((top, i) => {
    if (top < viewport * 0.35) active = i;
  });
  return { done, active };
}

export function WhitepaperToc({ articleId, variant }: { articleId: string; variant: "column" | "strip" }) {
  const { t } = useLanguage();
  const [state, setState] = useState({ done: 0, active: 0 });
  const strip = useRef<HTMLElement>(null);

  useEffect(() => {
    const art = document.getElementById(articleId);
    if (!art) return;
    let raf = 0;
    const read = () => {
      raf = 0;
      const r = art.getBoundingClientRect();
      const tops = WP_SECTIONS.map((n) => document.getElementById(`s${n}`)?.getBoundingClientRect().top ?? Infinity);
      setState(readingState(r.top, r.height, window.innerHeight, tops));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(read);
    };
    read();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [articleId]);

  useEffect(() => {
    if (variant !== "strip" || !strip.current) return;
    const a = strip.current.querySelector<HTMLElement>(`[data-n="${state.active + 1}"]`);
    if (a) strip.current.scrollLeft = a.offsetLeft - 48;
  }, [state.active, variant]);

  const pct = Math.round(state.done * 100);
  const bar = (
    <div
      className="h-1 overflow-hidden rounded-full bg-[var(--al-comp-soft)]"
      role="progressbar"
      aria-label={t("al_w_progress")}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
    >
      <i className="block h-full bg-dutchOrange transition-[width] duration-150" style={{ width: `${pct}%` }} />
    </div>
  );
  const links = WP_SECTIONS.map((n, i) => (
    <a
      key={n}
      href={`#s${n}`}
      data-n={n}
      aria-current={i === state.active ? "location" : undefined}
      className={
        variant === "column"
          ? "flex items-baseline gap-2.5 rounded-md px-2 py-1.5 text-[13px] leading-snug text-secondary no-underline transition-colors hover:text-primary aria-[current=location]:bg-[var(--al-accent-soft)] aria-[current=location]:text-primary"
          : "inline-flex shrink-0 items-baseline gap-1.5 whitespace-nowrap rounded-full border border-hairline px-3 py-1.5 text-[12.5px] text-secondary no-underline aria-[current=location]:border-dutchOrange aria-[current=location]:text-primary"
      }
    >
      <span className="font-mono text-[11px] text-[var(--al-accent-ink)]">{n}</span>
      {t(`al_w_toc_${n}`)}
    </a>
  ));

  if (variant === "strip") {
    return (
      <div className="sticky top-16 z-30 -mx-4 border-b border-white/[0.08] bg-[#0C0E12]/95 px-4 py-2 backdrop-blur-md sm:-mx-6 sm:px-6 lg:hidden print:hidden">
        <nav ref={strip} aria-label={t("al_w_contents")} className="flex gap-2 overflow-x-auto pb-2">
          {links}
        </nav>
        {bar}
      </div>
    );
  }
  return (
    <aside className="sticky top-24 hidden self-start lg:block print:hidden" aria-label={t("al_w_contents")}>
      <div className="mb-2 flex items-center justify-between">
        <span className={FIG_LABEL}>{t("al_w_contents")}</span>
        <span className="font-mono text-[11px] text-muted">{pct}%</span>
      </div>
      {bar}
      <nav className="mt-4 grid gap-0.5">{links}</nav>
    </aside>
  );
}
