"use client";

/**
 * SoftExitSim (Figure 5): one relay settings write, one expiring session, two endings. "Run with a timer kill" drops
 * the socket at the moment the session expires; "Run with Airlock" walks the five soft-exit states of the data
 * module (SOFT_EXIT) and lets the write finish. Everything on screen is derived from the mode and the write's
 * progress, so the first render is the idle state and reduced motion jumps straight to the ending.
 */
import React, { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/context/LanguageContext";
import { useReducedMotionSafe } from "@/components/airlock/useReducedMotionSafe";
import { SOFT_EXIT } from "@/lib/airlock/whitepaper";
import { fill, pct0 } from "@/lib/airlock/format";
import { WithCites } from "./Cite";
import { BTN_PRI, BTN_SEC, CAP, FIG_LABEL, PLATE, PLATE_HEAD } from "./ui";

type Mode = "kill" | "air";
/** The write's progress at which the session time runs out, and the step length in ms. */
export const SX_EXPIRE = 45;
export const SX_STEP_MS = 70;
const END: Record<Mode, number> = { kill: SX_EXPIRE, air: 100 };
type Tone = "" | "bad" | "good" | "or";
type Line = { at: number; time: string; key: string; tone: Tone };

const LOG: Record<Mode, Line[]> = {
  kill: [
    { at: 0, time: "00:20", key: "al_j_sx_l_start", tone: "" },
    { at: SX_EXPIRE, time: "00:00", key: "al_j_sx_l_ttl", tone: "bad" },
    { at: SX_EXPIRE, time: "00:00", key: "al_j_sx_l_drop", tone: "bad" },
    { at: SX_EXPIRE, time: "00:00", key: "al_j_sx_l_mid", tone: "bad" },
  ],
  air: [
    { at: 0, time: "00:20", key: "al_j_sx_l_start", tone: "" },
    { at: 12, time: "00:15", key: "al_j_sx_l_sees", tone: "or" },
    { at: 24, time: "00:09", key: "al_j_sx_l_warn", tone: "or" },
    { at: 34, time: "00:05", key: "al_j_sx_l_grace", tone: "or" },
    { at: SX_EXPIRE, time: "00:00", key: "al_j_sx_l_up", tone: "or" },
    { at: SX_EXPIRE, time: "00:00", key: "al_j_sx_l_alive", tone: "good" },
    { at: 100, time: "", key: "al_j_sx_l_verified", tone: "good" },
    { at: 100, time: "", key: "al_j_sx_l_estop", tone: "" },
  ],
};
/** Progress at which each soft-exit state lights, in order. */
const STATE_AT = [12, 24, 34, SX_EXPIRE];

const TONE: Record<Tone, string> = { "": "", bad: "text-danger", good: "text-success", or: "text-[var(--al-accent-ink)]" };

function stateClass(mode: Mode | null, pc: number, i: number): string {
  const base = "min-w-0 rounded-[10px] border p-2.5 transition-all duration-300";
  if (mode === "kill" && pc >= SX_EXPIRE) return `${base} border-hairline bg-surface opacity-30 line-through`;
  if (mode !== "air") return `${base} border-hairline bg-surface opacity-60`;
  if (i === 4) return pc >= SX_EXPIRE ? `${base} border-dashed border-dutchOrange bg-surface` : `${base} border-hairline bg-surface opacity-60`;
  const at = STATE_AT[i];
  const next = i < 3 ? STATE_AT[i + 1] : 100;
  if (pc >= next) return `${base} border-hairline bg-surface`;
  if (pc >= at) return `${base} border-dutchOrange bg-[var(--al-accent-soft)]`;
  return `${base} border-hairline bg-surface opacity-60`;
}

const NODE = "min-w-0 break-words rounded-xl border px-2 py-2.5 text-center hyphens-auto transition-all duration-300";

export function SoftExitSim({ fig }: { fig?: string }) {
  const { t, language } = useLanguage();
  const lang = language === "nl" ? "nl" : "en";
  const reduce = useReducedMotionSafe();
  const [mode, setMode] = useState<Mode | null>(null);
  const [pc, setPc] = useState(0);
  const [token, setToken] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const autoStartedRef = useRef(false);

  // Automatically trigger the Airlock Soft-Exit walkthrough once scrolled into view.
  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && !autoStartedRef.current) {
            autoStartedRef.current = true;
            setPc(0);
            setMode("air");
            setToken((x) => x + 1);
            io.disconnect();
            break;
          }
        }
      },
      { threshold: 0.25 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!mode) return;
    const end = END[mode];
    if (reduce) {
      setPc(end);
      return;
    }
    const iv = setInterval(() => {
      setPc((p) => {
        const n = Math.min(end, p + 1);
        if (n >= end) clearInterval(iv);
        return n;
      });
    }, SX_STEP_MS);
    return () => clearInterval(iv);
  }, [mode, token, reduce]);

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [pc, mode]);

  const run = (m: Mode) => {
    autoStartedRef.current = true;
    setPc(0);
    setMode(m);
    setToken((x) => x + 1);
  };

  const p = (v: number) => pct0(v / 100, lang);
  const dead = mode === "kill" && pc >= SX_EXPIRE;
  const frozen = mode === "air" && pc >= SX_EXPIRE;
  const done = mode === "air" && pc >= 100;
  const left = Math.max(0, Math.round(20 - (pc * 20) / SX_EXPIRE));
  const lines = mode ? LOG[mode].filter((l) => pc >= l.at) : [];

  const gwName = mode === "air" ? "Airlock" : mode === "kill" ? t("al_j_sx_gw_kill") : t("al_j_sx_gateway");
  const gwState = dead ? t("al_j_sx_ttl") : frozen ? t("al_j_sx_gs_freeze") : mode === "air" && pc >= 34 ? t("al_j_sx_gs_grace") : t("al_j_sx_open");
  const engState = dead ? t("al_j_sx_disconnected") : frozen ? t("al_j_sx_input_locked") : t("al_j_sx_typing");
  const relayState = !mode ? t("al_j_sx_idle") : dead ? fill(t("al_j_sx_fault"), { p: p(SX_EXPIRE) }) : done ? t("al_j_sx_complete") : t("al_j_sx_writing");

  const verdict = !mode
    ? { text: t("al_j_sx_waiting"), cls: "border-hairline bg-subtle text-primary" }
    : dead
      ? { text: fill(t("al_j_sx_v_bad"), { p: p(SX_EXPIRE) }), cls: "border-danger bg-danger-soft text-danger" }
      : done
        ? { text: fill(t("al_j_sx_v_good"), { p: p(100) }), cls: "border-success bg-success-soft text-success" }
        : { text: t("al_j_sx_running"), cls: "border-hairline bg-subtle text-primary" };

  const link = (cut: boolean, locked: boolean) =>
    `relative h-[3px] min-w-[18px] rounded-sm ${cut ? "bg-[repeating-linear-gradient(90deg,var(--danger)_0_5px,transparent_5px_10px)]" : locked ? "bg-[repeating-linear-gradient(90deg,#E05A10_0_5px,transparent_5px_10px)]" : "bg-success"}`;

  return (
    <div ref={rootRef} className={PLATE} data-testid="al-softexit" data-mode={mode ?? "idle"} data-pc={pc}>
      <div className={PLATE_HEAD}>
        <span className={FIG_LABEL}>{fig ? `${fig} · ` : ""}{t("al_j_sx_fig")}</span>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={`${BTN_SEC} min-h-9 text-[13px]`} onClick={() => run("kill")}>
            {t("al_j_sx_run_kill")}
          </button>
          <button type="button" className={`${BTN_PRI} min-h-9 text-[13px]`} onClick={() => run("air")}>
            {t("al_j_sx_run_air")}
          </button>
        </div>
      </div>

      <div className="grid gap-[18px]">
        <div className="grid grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-1.5">
          <div className={`${NODE} ${frozen ? "border-dutchOrange bg-[var(--al-accent-soft)]" : "border-[var(--al-line2)] bg-subtle"}`}>
            <b className="block text-[12.5px] leading-tight text-primary">{t("al_j_sx_engineer")}</b>
            <span className="mt-1 block font-mono text-[10px] text-muted">{engState}</span>
          </div>
          <div className={link(dead, frozen)} aria-hidden />
          <div className={`${NODE} border-[var(--al-line2)] bg-subtle`}>
            <b className="block text-[12.5px] leading-tight text-primary">{gwName}</b>
            <span className="mt-1 block font-mono text-[10px] text-muted">{gwState}</span>
          </div>
          <div className={link(dead, false)} aria-hidden />
          <div className={`${NODE} ${dead ? "border-danger bg-danger-soft" : done ? "border-success bg-success-soft" : "border-[var(--al-line2)] bg-subtle"}`}>
            <b className="block text-[12.5px] leading-tight text-primary">{t("al_j_sx_relay")}</b>
            <span className={`mt-1 block font-mono text-[10px] ${dead ? "text-danger" : done ? "text-success" : "text-muted"}`} data-testid="al-sx-relay">
              {relayState}
            </span>
          </div>
        </div>

        <div>
          <div className="flex flex-wrap justify-between gap-2.5 font-mono text-[12px] text-secondary">
            <span>{t("al_j_sx_write_label")}</span>
            <span>{fill(t("al_j_sx_left"), { time: `00:${String(left).padStart(2, "0")}` })}</span>
          </div>
          <div className="relative mt-1.5 h-[26px] overflow-hidden rounded-[7px] border border-hairline bg-[var(--bg-input)]">
            <i
              className={`block h-full ${dead ? "bg-danger-solid" : done ? "bg-success" : "bg-[var(--al-comp)]"}`}
              style={{ width: `${pc}%` }}
            />
            <span className="absolute inset-0 flex items-center justify-between px-2.5 font-mono text-[11.5px] text-primary">
              <b>{p(pc)}</b>
              <em className="not-italic">{dead ? t("al_j_sx_cut") : done ? t("al_j_sx_complete") : ""}</em>
            </span>
          </div>
        </div>

        <ol className="grid grid-cols-1 gap-1.5 sm:grid-cols-5" aria-label={t("al_j_sx_fig")}>
          {SOFT_EXIT.map((s, i) => (
            <li key={s.n} className={stateClass(mode, pc, i)} data-state={s.n}>
              <span className="font-mono text-[10.5px] text-muted">{fill(t("al_j_sx_state"), { n: s.n })}</span>
              <b className="mt-0.5 block text-[13px] leading-tight text-primary">{s.name}</b>
              <span className="mt-1 block text-[11.5px] text-muted">{s.detail}</span>
            </li>
          ))}
        </ol>

        <div
          ref={logRef}
          className="max-h-[150px] min-h-[118px] overflow-auto rounded-[10px] border border-hairline bg-subtle px-3 py-2.5 font-mono text-[11.5px] leading-[1.7] text-secondary"
          aria-live="polite"
          data-testid="al-sx-log"
        >
          {lines.length === 0 ? (
            <span className="text-muted">{t("al_j_sx_pick")}</span>
          ) : (
            lines.map((l, i) => (
              <div key={i} className={TONE[l.tone]}>
                <span className="inline-block w-12">{l.time}</span>
                {fill(t(l.key), { p: p(100) })}
              </div>
            ))
          )}
        </div>

        <div className={`flex min-h-[52px] items-center rounded-xl border px-4 py-3.5 text-[15px] font-semibold ${verdict.cls}`} data-testid="al-sx-verdict">
          {verdict.text}
        </div>
      </div>
      <p className={CAP}>
        <WithCites text={t("al_j_sx_cap")} />
      </p>
    </div>
  );
}
