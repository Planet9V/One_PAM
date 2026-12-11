"use client";

/**
 * AirlockConsole: the launch hero's picture of the product at work (owner-approved mockup of 3 Dec 2026, "ConsoleLoop"),
 * a stylised console that loops three scenes: a vendor's request with two approvals, a live relay session where the
 * command check blocks a disguised shutdown, and the end of the session window with input locked and the record sealed.
 * Every line is checked against Airlock v2.2.0 (One_PAM d142968): the single-use vendor pass defaults to 120 s
 * (not the mockup's 60 s); `echo … | base64 -d` is decoded by sentinel/deobfuscator.py before the rules run; the
 * guard's phases are OBSERVE, DUAL_WARNING, GRACEFUL_EXIT_COUNTDOWN and STEP_UP_FREEZE (sentinel/session_guard.py);
 * the menu groups are the console's own. The mockup's "password changed on target" is left out: rotation after a
 * session is a per-account flag, off by default. Always dark (it sits on the hero). Reduced motion shows one scene.
 */
import React, { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/context/LanguageContext";
import { useReducedMotionSafe } from "@/components/airlock/useReducedMotionSafe";

const SCENES = 3;
const NAV = ["al_c_nav_operate", "al_c_nav_approve", "al_c_nav_govern", "al_c_nav_admin", "al_c_nav_account"] as const;
/** Which menu group each scene sits under: the queue and the end of a session under Approve & Monitor, the session under Operate. */
const NAV_ON = [1, 0, 1];
const PHASES = ["al_c_ph_observe", "al_c_ph_warn", "al_c_ph_exit", "al_c_ph_freeze"] as const;

const MONO = "font-mono";
const PILL = `${MONO} whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px]`;

export function AirlockConsole() {
  const { t } = useLanguage();
  const reduce = useReducedMotionSafe();
  const [scene, setScene] = useState(0);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (reduce) {
      setScene(2);
      return;
    }
    const id = window.setInterval(() => {
      // pause while the console is off screen
      const r = root.current?.getBoundingClientRect();
      if (r && r.bottom > 0 && r.top < window.innerHeight) setScene((s) => (s + 1) % SCENES);
    }, 4200);
    return () => window.clearInterval(id);
  }, [reduce]);

  const titles: [string, string][] = [
    [t("al_c_s0_title"), t("al_c_s0_pill")],
    [t("al_c_s1_title"), t("al_c_s1_pill")],
    [t("al_c_s2_title"), t("al_c_s2_pill")],
  ];
  const show = (n: number) => `absolute inset-x-3 bottom-3 top-11 transition-all duration-500 ease-out ${scene === n ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-1.5 opacity-0"}`;

  return (
    <figure ref={root} className="m-0" data-testid="al-console">
      <div
        role="img"
        aria-label={t("al_c_aria")}
        className="overflow-hidden rounded-2xl border border-[#2A2E36] bg-[#0B0C0E] text-[12px] text-[#D4D4D8] shadow-[0_30px_80px_-30px_rgba(0,0,0,0.9),0_0_0_1px_rgba(255,255,255,0.03),0_0_60px_-20px_rgba(224,90,16,0.35)]"
      >
        <div className="flex items-center gap-2 border-b border-[#22252C] bg-[#121417] px-3 py-2.5">
          <i className="h-2.5 w-2.5 rounded-full bg-[#2E323B]" />
          <i className="h-2.5 w-2.5 rounded-full bg-[#2E323B]" />
          <i className="h-2.5 w-2.5 rounded-full bg-[#2E323B]" />
          <span className={`${MONO} ml-1.5 truncate text-[10.5px] text-[#8b8b95]`}>{t("al_c_bar")}</span>
        </div>
        <div className="grid min-h-[300px] grid-cols-1 sm:grid-cols-[124px_1fr]">
          <div className="hidden border-r border-[#22252C] bg-[#0E1013] px-2 py-3 sm:block">
            <div className="mb-3 flex items-center gap-2 text-[11.5px] font-semibold text-white">
              <b className="grid h-5 w-5 place-items-center rounded-md bg-action text-[11px]">A</b>
              Airlock
            </div>
            {NAV.map((k, i) => (
              <div key={k} className={`mb-0.5 rounded-md px-2 py-1.5 text-[11px] transition-colors duration-300 ${NAV_ON[scene] === i ? "bg-action text-white" : "text-[#A1A1AA]"}`}>
                {t(k)}
              </div>
            ))}
          </div>
          <div className="flex min-w-0 flex-col gap-2.5 p-3">
            <div className="grid grid-cols-3 gap-2">
              {(["db", "pg", "kv"] as const).map((k) => (
                <div key={k} className="min-w-0 rounded-[9px] border border-[#22252C] bg-[#131519] px-2.5 py-2">
                  <b className="block truncate text-[11px] font-semibold text-white">{t(`al_c_${k}`)}</b>
                  <span className={`${MONO} text-[9.5px] text-[#75E0A7]`}>{t(`al_c_${k}_s`)}</span>
                </div>
              ))}
            </div>
            <div className="relative min-h-[196px] flex-1 overflow-hidden rounded-[9px] border border-[#22252C] bg-[#131519]">
              <div className="flex items-center justify-between gap-2 px-3 pt-2.5 text-[11.5px] text-white">
                <span>{titles[scene][0]}</span>
                <span className={`${PILL} border-[rgba(255,138,76,0.6)] text-[#FF8A4C]`}>{titles[scene][1]}</span>
              </div>

              <div className={show(0)} aria-hidden={scene !== 0}>
                <div className="mb-1.5 flex items-center justify-between gap-2 rounded-md border border-[#22252C] px-2.5 py-2 text-[11px]">
                  <span>
                    <b className="font-medium text-white">{t("al_c_s0_who")}</b>
                    <br />
                    {t("al_c_s0_what")}
                  </span>
                  <span className={`${PILL} border-[#2E323B] text-[#A1A1AA]`}>{t("al_c_s0_need")}</span>
                </div>
                {(["al_c_s0_a1", "al_c_s0_a2"] as const).map((k) => (
                  <div key={k} className="mb-1.5 flex items-center justify-between gap-2 rounded-md border border-[#22252C] px-2.5 py-2 text-[11px]">
                    <b className="font-medium text-white">{t(k)}</b>
                    <span className={`${PILL} border-[rgba(117,224,167,0.5)] text-[#75E0A7]`}>{t("al_c_s0_ok")}</span>
                  </div>
                ))}
                <p className={`${MONO} m-0 mt-2 text-[10.5px] text-[#75E0A7]`}>{t("al_c_s0_pass")}</p>
              </div>

              <div className={show(1)} aria-hidden={scene !== 1}>
                <pre className={`${MONO} m-0 whitespace-pre-wrap break-words text-[10.5px] leading-[1.8] text-[#A1A1AA]`}>
                  <span className="text-white">relay-451-01&gt;</span> SHO SET 1{"\n"}
                  <span className="text-[#75E0A7]">{t("al_c_s1_r1")}</span>{"\n"}
                  <span className="text-white">relay-451-01&gt;</span> echo c2h1dGRvd24= | base64 -d | sh{"\n"}
                  <span className="text-[#FF8A4C]">{t("al_c_s1_r2")}</span>{"\n"}
                  <span className="text-[#FF8A4C]">{t("al_c_s1_r3")}</span>
                </pre>
              </div>

              <div className={show(2)} aria-hidden={scene !== 2}>
                <pre className={`${MONO} m-0 whitespace-pre-wrap break-words text-[10.5px] leading-[1.8] text-[#A1A1AA]`}>
                  {t("al_c_s2_l1")} <span className="text-[#FF8A4C]">00:00</span>{"\n"}
                  {t("al_c_s2_l2")}{"\n"}
                  <span className="text-[#FF8A4C]">{t("al_c_s2_l3a")}</span> · <span className="text-[#75E0A7]">{t("al_c_s2_l3b")}</span>{"\n"}
                  <span className="text-[#75E0A7]">{t("al_c_s2_l4")}</span>
                </pre>
                <div className="mt-2.5 flex flex-wrap gap-1">
                  {PHASES.map((k, i) => (
                    <span key={k} className={`${MONO} min-w-[64px] flex-1 rounded-[5px] border px-1 py-1.5 text-center text-[9px] ${i === 3 ? "border-action bg-action text-white" : "border-[#2E323B] text-[#8b8b95]"}`}>
                      {t(k)}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <figcaption className="mt-3 flex items-center justify-center gap-1.5" aria-hidden>
        {Array.from({ length: SCENES }, (_, n) => (
          <button
            key={n}
            type="button"
            tabIndex={-1}
            onClick={() => setScene(n)}
            className={`h-1.5 rounded-full transition-all duration-300 ${scene === n ? "w-6 bg-dutchOrange" : "w-1.5 bg-white/30"}`}
          />
        ))}
      </figcaption>
    </figure>
  );
}
