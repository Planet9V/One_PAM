"use client";

/**
 * Citations for the Airlock kit: every [n] in the paper's text becomes a chip that opens reference n in a drawer.
 * The drawer sits behind ReferenceProvider; without one (a component rendered alone, a test, the no-JavaScript
 * view) a chip is a plain link to #ref-n, which ReferenceList renders on the whitepaper page. With one, the same link
 * opens the drawer on click, so it still prints and still works without JavaScript.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useLanguage } from "@/context/LanguageContext";
import { REFERENCES, type RefId } from "@/lib/airlock/whitepaper";
import { fill } from "@/lib/airlock/format";

type Ctx = { open: (n: number) => void };
const CiteContext = createContext<Ctx | null>(null);

const CHIP_CLS =
  "mx-0.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-[5px] border border-[var(--al-accent-line)] bg-[var(--al-accent-soft)] px-1 align-[0.12em] font-mono text-[10.5px] font-semibold leading-none text-[var(--al-accent-ink)] no-underline transition-colors duration-150 hover:border-dutchOrange print:mx-0 print:min-w-0 print:border-0 print:bg-transparent print:px-0 print:text-[#9C3204]";

const isRef = (n: number): n is RefId => Number.isInteger(n) && n >= 1 && n <= 18;

/** One reference chip. */
export function CitationChip({ n }: { n: number }) {
  const ctx = useContext(CiteContext);
  const { t } = useLanguage();
  const label = fill(t("al_cite_aria"), { n });
  // Always an anchor: it works without JavaScript and survives print (the site's print sheet hides every button).
  // With the drawer, a click opens reference n there instead of following the link.
  return (
    <a
      href={`#ref-${n}`}
      className={CHIP_CLS}
      aria-label={label}
      data-cite={n}
      onClick={
        ctx
          ? (e) => {
              e.preventDefault();
              ctx.open(n);
            }
          : undefined
      }
    >
      {n}
    </a>
  );
}

/** Splits text on [n] markers (1 to 18) and renders each as a chip; any other bracket stays text. */
export function splitCites(text: string): (string | number)[] {
  const out: (string | number)[] = [];
  let last = 0;
  for (const m of text.matchAll(/\[(\d{1,2})\]/g)) {
    const n = Number(m[1]);
    if (!isRef(n)) continue;
    const i = m.index ?? 0;
    if (i > last) out.push(text.slice(last, i));
    out.push(n);
    last = i + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** Text with its [n] markers as chips. */
export function WithCites({ text }: { text: string }) {
  return (
    <>
      {splitCites(text).map((p, i) => (typeof p === "number" ? <CitationChip key={i} n={p} /> : <React.Fragment key={i}>{p}</React.Fragment>))}
    </>
  );
}

/** Chips for a list of reference ids, as the data module records them. */
export function Cites({ refs }: { refs: readonly number[] }) {
  return (
    <>
      {refs.map((n) => (
        <CitationChip key={n} n={n} />
      ))}
    </>
  );
}

/** References 1 to 18 as an ordered list, each with an id the plain chips link to. */
export function ReferenceList({ highlight }: { highlight?: number }) {
  return (
    <ol className="space-y-3">
      {(Object.keys(REFERENCES) as unknown as RefId[]).map((k) => {
        const n = Number(k) as RefId;
        return (
          <li
            key={n}
            id={`ref-${n}`}
            data-n={n}
            className={`grid scroll-mt-28 grid-cols-[2rem_1fr] gap-2 rounded-lg p-2 text-[13.5px] leading-relaxed text-secondary ${highlight === n ? "bg-[var(--al-accent-soft)] ring-1 ring-dutchOrange" : ""}`}
          >
            <b className="font-mono text-[12px] text-[var(--al-accent-ink)]">{n}</b>
            <span>{REFERENCES[n]}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** Provides the drawer to every chip inside it. */
export function ReferenceProvider({ children }: { children: React.ReactNode }) {
  const [openRef, setOpenRef] = useState<number | null>(null);
  const lastFocus = useRef<HTMLElement | null>(null);
  const open = useCallback((n: number) => {
    lastFocus.current = (document.activeElement as HTMLElement) ?? null;
    setOpenRef(n);
  }, []);
  const close = useCallback(() => {
    setOpenRef(null);
    lastFocus.current?.focus?.();
  }, []);
  const value = useMemo(() => ({ open }), [open]);
  return (
    <CiteContext.Provider value={value}>
      {children}
      <ReferenceDrawer openRef={openRef} onClose={close} />
    </CiteContext.Provider>
  );
}

/** Opens the drawer on no particular reference (the "References 1 to 18" button). */
export function useReferenceDrawer(): Ctx | null {
  return useContext(CiteContext);
}

function ReferenceDrawer({ openRef, onClose }: { openRef: number | null; onClose: () => void }) {
  const { t } = useLanguage();
  const closeBtn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const on = openRef !== null;

  useEffect(() => {
    if (!on) return;
    closeBtn.current?.focus();
    const hit = panel.current?.querySelector<HTMLElement>(`[data-n="${openRef}"]`);
    hit?.scrollIntoView?.({ block: "center" });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab" && panel.current) {
        const f = panel.current.querySelectorAll<HTMLElement>("button, a[href]");
        if (!f.length) return;
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [on, openRef, onClose]);

  if (!on) return null;
  return (
    <div className="fixed inset-0 z-[70] print:hidden">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} aria-hidden />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={t("al_refs_title")}
        className="absolute inset-y-0 right-0 flex w-full max-w-md flex-col border-l border-hairline bg-surface shadow-2xl"
      >
        <header className="flex items-center justify-between border-b border-hairline px-5 py-4">
          <b className="text-primary">{t("al_refs_title")}</b>
          <button
            ref={closeBtn}
            type="button"
            onClick={onClose}
            className="inline-flex min-h-9 items-center rounded-full border border-hairline px-3 text-[13px] text-secondary hover:border-dutchOrange"
          >
            {t("al_refs_close")}
          </button>
        </header>
        <div className="flex-1 overflow-y-auto px-3 py-4">
          <p className="mb-3 px-2 text-[12.5px] text-muted">{t("al_refs_note")}</p>
          <ReferenceList highlight={openRef ?? undefined} />
        </div>
      </div>
    </div>
  );
}
