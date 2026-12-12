"use client";

/**
 * PamExplainer: plain-English definition of privileged access management with interactive
 * glossary popovers, visible term cards, full React Flow PamDiagram, and Without PAM vs.
 * With PAM double-bezel cards.
 */
import React, { useEffect, useId, useRef, useState } from "react";
import { Check, X } from "lucide-react";
import { EigeniaCard } from "@/components/airlock/EigeniaCard";
import { PamDiagram, type PamItem } from "@/components/airlock/PamDiagram";
import { useLanguage } from "@/context/LanguageContext";

export const GLOSSARY = ["pa", "pam", "jit", "vault", "rec"] as const;
type Term = (typeof GLOSSARY)[number];

const EQUIPMENT: readonly PamItem[] = [
  { id: "relay", icon: "relay", labelKey: "al_pam_eq_relay" },
  { id: "rtac", icon: "controller", labelKey: "al_pam_eq_rtac" },
  { id: "hmi", icon: "monitor", labelKey: "al_pam_eq_hmi" },
  { id: "hist", icon: "database", labelKey: "al_pam_eq_hist" },
];
const PEOPLE: readonly PamItem[] = [
  { id: "eng", icon: "user", labelKey: "al_pam_u_eng" },
  { id: "ven", icon: "vendor", labelKey: "al_pam_u_ven" },
  { id: "ai", icon: "agent", labelKey: "al_pam_u_ai" },
];
const PAM_TEXT = {
  label: "al_pam_with_aria",
  assetsHead: "al_pam_equip",
  caption: "al_pam_with_aria",
} as const;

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
        className="cursor-help border-b-[1.5px] border-dotted border-dutchOrange font-semibold text-primary transition-colors hover:text-dutchOrange-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        aria-describedby={open ? id : undefined}
        aria-expanded={open}
        data-term={k}
        onClick={() => setPinned((p) => !p)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setPinned((p) => !p);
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
          className={`tr-in pointer-events-none absolute top-full z-30 mt-1.5 block w-64 max-w-[80vw] rounded-xl border border-hairline bg-surface p-3 text-left text-[13px] font-normal leading-snug text-secondary shadow-[var(--shadow-dropdown)] ${
            right ? "right-0" : "left-0"
          }`}
        >
          <b className="block font-semibold text-primary">{t(`al_pam_g_${k}_t`)}</b>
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
  figures = true,
  textOnly = false,
  showComparisonCards = true,
}: {
  sides?: PamSides;
  bridge?: boolean;
  figures?: boolean;
  textOnly?: boolean;
  showComparisonCards?: boolean;
} = {}) {
  const { t } = useLanguage();
  const lede = "max-w-[72ch] font-sans text-base font-light leading-relaxed text-secondary sm:text-lg";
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
          <div
            key={k}
            className="rounded-xl border border-hairline bg-surface px-3.5 py-3 transition-colors duration-300 ease-out-soft hover:border-dutchOrange/50"
          >
            <dt className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-dutchOrange">
              {t(`al_pam_g_${k}_t`)}
            </dt>
            <dd className="mt-1 text-[13px] text-secondary">{t(`al_pam_g_${k}_d`)}</dd>
          </div>
        ))}
      </dl>

      {figures && <PamDiagram assets={EQUIPMENT} users={PEOPLE} showAiBand={false} text={PAM_TEXT} />}

      {showComparisonCards && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {(["bad", "ok"] as const).map((side) => {
            const bad = side === "bad";
            const Mark = bad ? X : Check;
            return (
              <EigeniaCard
                key={side}
                accent={!bad}
                spotlight={!bad}
                hoverEffect
                data-testid={`pam-${side}`}
                innerClassName="flex h-full flex-col gap-4 p-[18px] sm:p-[22px]"
              >
                <div className="space-y-2">
                  <span
                    className={`font-mono text-[11px] font-semibold uppercase tracking-[0.2em] ${
                      bad ? "text-danger" : "text-dutchOrange"
                    }`}
                  >
                    {sides
                      ? bad
                        ? sides.without
                        : sides.with
                      : t(bad ? "al_pam_without" : "al_pam_with")}
                  </span>
                  {!sides && (
                    <p className="text-[15px] font-semibold leading-snug text-primary">
                      {t(bad ? "al_pam_noone" : "al_pam_only")}
                    </p>
                  )}
                </div>
                <ul className="m-0 list-none space-y-2.5 border-t border-hairline pt-4 text-sm text-secondary">
                  {(sides
                    ? bad
                      ? sides.bad
                      : sides.ok
                    : [1, 2, 3].map((n) => t(`al_pam_${side}_${n}`))
                  ).map((line) => (
                    <li key={line} className="flex items-start gap-2.5">
                      <Mark
                        aria-hidden
                        className={`mt-0.5 h-4 w-4 flex-none ${
                          bad ? "text-danger" : "text-success"
                        }`}
                      />
                      {line}
                    </li>
                  ))}
                </ul>
              </EigeniaCard>
            );
          })}
        </div>
      )}

      {bridge && (
        <p className="max-w-[46em] border-l-[3px] border-dutchOrange pl-[18px] font-serif text-[clamp(1.1rem,1rem+0.6vw,1.45rem)] font-normal not-italic leading-snug text-primary">
          {t("al_pam_bridge")}
        </p>
      )}
    </div>
  );
}
