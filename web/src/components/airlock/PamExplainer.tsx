"use client";

/**
 * PamExplainer: plain-English definition of privileged access management with interactive
 * glossary popovers and Without PAM vs. With PAM comparison cards.
 */
import React, { useEffect, useId, useRef, useState } from "react";
import { Check, X } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";

export const GLOSSARY = ["pa", "pam", "jit", "vault", "rec"] as const;
type Term = (typeof GLOSSARY)[number];

function GlossTerm({ k, text }: { k: Term; text: string }) {
  const { t } = useLanguage();
  const [hover, setHover] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [right, setRight] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);
  const id = useId();
  const open = hover || pinned;
  const close = () => {
    setHover(false);
    setPinned(false);
  };

  useEffect(() => {
    if (!open) return;
    const el = wrap.current;
    const col = el?.closest("p, div");
    if (el && col) {
      const r = el.getBoundingClientRect();
      const c = col.getBoundingClientRect();
      setRight(r.left - c.left > c.width / 2);
    }
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    const onDown = (e: PointerEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) close();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  return (
    <span ref={wrap} className="relative inline">
      <span
        role="button"
        tabIndex={0}
        className="cursor-help border-b-[1.5px] border-dotted border-[#F06418] font-semibold text-[#F4F5F7] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F06418]"
        aria-describedby={open ? id : undefined}
        aria-expanded={open}
        data-term={k}
        onClick={() => setPinned(true)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setPinned(true);
          }
        }}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        onFocus={() => setHover(true)}
        onBlur={close}
      >
        {text}
      </span>
      {open && (
        <span
          role="tooltip"
          id={id}
          className={`pointer-events-none absolute top-full z-30 mt-1.5 block w-64 max-w-[80vw] rounded-xl border border-white/[0.12] bg-[#161A22] p-3 text-left text-[13px] font-normal leading-snug text-[#D4D8E0] shadow-[0_18px_44px_-12px_rgba(0,0,0,0.75)] ${right ? "right-0" : "left-0"}`}
        >
          <b className="block font-semibold text-[#F4F5F7]">{t(`al_pam_g_${k}_t`)}</b>
          {t(`al_pam_g_${k}_d`)}
        </span>
      )}
    </span>
  );
}

function withTerms(text: string, t: (k: string) => string) {
  return text.split(/(\{\w+\})/).map((part, i) => {
    const m = part.match(/^\{(\w+)\}$/);
    if (m && (GLOSSARY as readonly string[]).includes(m[1])) {
      return <GlossTerm key={i} k={m[1] as Term} text={t(`al_pam_t_${m[1]}`)} />;
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

export type PamSides = { without: string; with: string; bad: string[]; ok: string[] };

export function PamExplainer({
  sides,
  bridge = true,
  textOnly = false,
}: {
  sides?: PamSides;
  bridge?: boolean;
  figures?: boolean;
  textOnly?: boolean;
} = {}) {
  const { t } = useLanguage();
  const lede = "max-w-[72ch] text-base leading-relaxed text-[#A1A7B3] sm:text-lg";
  const text = (
    <div className="space-y-4">
      <p className={lede}>{withTerms(t("al_pam_p1"), t)}</p>
      <p className={lede}>{withTerms(t("al_pam_p2"), t)}</p>
    </div>
  );

  if (textOnly) return <div data-testid="pam-explainer">{text}</div>;

  return (
    <div className="grid gap-7" data-testid="pam-explainer">
      {text}
      <dl
        className="m-0 grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-2.5"
        aria-label={t("al_pam_g_aria")}
      >
        {GLOSSARY.map((k) => (
          <div key={k} className="rounded-xl border border-white/[0.08] bg-[#11141A] px-3.5 py-3">
            <dt className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#F06418]">
              {t(`al_pam_g_${k}_t`)}
            </dt>
            <dd className="mt-1 text-[13px] text-[#A1A7B3]">{t(`al_pam_g_${k}_d`)}</dd>
          </div>
        ))}
      </dl>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {(["bad", "ok"] as const).map((side) => {
          const bad = side === "bad";
          const Mark = bad ? X : Check;
          return (
            <div
              key={side}
              data-testid={`pam-${side}`}
              className={`flex h-full flex-col gap-4 rounded-2xl border p-5 sm:p-6 ${
                bad
                  ? "border-red-500/30 bg-[#140B0D]"
                  : "border-[#F06418]/40 bg-[#11141A]"
              }`}
            >
              <div className="space-y-2">
                <span
                  className={`font-mono text-[11px] font-semibold uppercase tracking-[0.2em] ${
                    bad ? "text-red-400" : "text-[#F06418]"
                  }`}
                >
                  {sides
                    ? bad
                      ? sides.without
                      : sides.with
                    : t(bad ? "al_pam_without" : "al_pam_with")}
                </span>
                {!sides && (
                  <p className="text-[15px] font-semibold leading-snug text-[#F4F5F7]">
                    {t(bad ? "al_pam_noone" : "al_pam_only")}
                  </p>
                )}
              </div>
              <ul className="m-0 list-none space-y-2.5 border-t border-white/[0.08] pt-4 text-sm text-[#A1A7B3]">
                {(sides ? (bad ? sides.bad : sides.ok) : [1, 2, 3].map((n) => t(`al_pam_${side}_${n}`))).map(
                  (line) => (
                    <li key={line} className="flex items-start gap-2.5">
                      <Mark
                        aria-hidden
                        className={`mt-0.5 h-4 w-4 flex-none ${
                          bad ? "text-red-400" : "text-emerald-400"
                        }`}
                      />
                      {line}
                    </li>
                  )
                )}
              </ul>
            </div>
          );
        })}
      </div>
      {bridge && (
        <p className="max-w-[46em] border-l-[3px] border-[#F06418] pl-[18px] font-display text-lg font-semibold leading-snug text-[#F4F5F7] sm:text-xl">
          {t("al_pam_bridge")}
        </p>
      )}
    </div>
  );
}
