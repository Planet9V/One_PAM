"use client";

/**
 * AirlockConsole: interactive 3-scene product preview showing vendor two-person approval,
 * inline L7 command inspection (base64 decode guard), and graceful Soft-Exit termination.
 * Auto-steps while visible in viewport with animated progress indicator and hover/manual pause.
 */
import React, { useState } from "react";
import { Pause, Play } from "lucide-react";
import { useAutoStepInView } from "@/components/airlock/useAutoStepInView";
import { useLanguage } from "@/context/LanguageContext";

const SCENES = 3;
const SCENE_MS = 4200;
const NAV = [
  "al_c_nav_operate",
  "al_c_nav_approve",
  "al_c_nav_govern",
  "al_c_nav_admin",
  "al_c_nav_account",
] as const;
const NAV_ON = [1, 0, 1];
const PHASES = ["al_c_ph_observe", "al_c_ph_warn", "al_c_ph_exit", "al_c_ph_freeze"] as const;

const MONO = "font-mono";
const PILL = `${MONO} whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px]`;

export function AirlockConsole() {
  const { t } = useLanguage();
  const [holdNav, setHoldNav] = useState(false);
  const {
    containerRef,
    active: scene,
    playing,
    running,
    tickKey,
    select,
    togglePlay,
    hoverProps,
  } = useAutoStepInView<HTMLElement>({
    count: SCENES,
    intervalMs: SCENE_MS,
    initialIndex: 0,
    enabled: true,
    loop: true,
  });

  const titles: [string, string][] = [
    [t("al_c_s0_title"), t("al_c_s0_pill")],
    [t("al_c_s1_title"), t("al_c_s1_pill")],
    [t("al_c_s2_title"), t("al_c_s2_pill")],
  ];

  const show = (n: number) =>
    `absolute inset-x-3 bottom-3 top-11 transition-all duration-500 ease-spring ${
      scene === n
        ? "translate-y-0 opacity-100"
        : "pointer-events-none translate-y-1.5 opacity-0"
    }`;

  const isRunning = running && !holdNav;

  return (
    <figure
      ref={containerRef}
      {...hoverProps}
      className="m-0 min-w-0 max-w-full"
      data-testid="al-console"
      data-scene={scene}
    >
      <div
        role="region"
        aria-label={t("al_c_aria")}
        className="w-full overflow-hidden rounded-[1.5rem] border border-[#2A2E36] bg-[#0B0C0E] text-[12px] text-[#D4D4D8] shadow-[0_30px_80px_-30px_rgba(0,0,0,0.9),0_0_0_1px_rgba(255,255,255,0.04),0_0_70px_-20px_rgba(224,90,16,0.38)]"
      >
        {/* Top macOS bar */}
        <div className="flex items-center justify-between gap-2 border-b border-[#22252C] bg-[#121417] px-3.5 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#2E323B]" />
            <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#2E323B]" />
            <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#2E323B]" />
            <span className={`${MONO} ml-1.5 truncate text-[10.5px] text-[#A1A1AA]`}>
              {t("al_c_bar")}
            </span>
          </div>
          <button
            type="button"
            onClick={togglePlay}
            aria-label={playing ? "Pause console loop" : "Play console loop"}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#2E323B] bg-[#0B0C0E] px-2.5 py-0.5 font-mono text-[10px] text-[#A1A1AA] transition-colors hover:border-dutchOrange/60 hover:text-white"
          >
            {playing ? <Pause className="h-2.5 w-2.5" /> : <Play className="h-2.5 w-2.5" />}
            <span>{playing ? "Auto" : "Paused"}</span>
          </button>
        </div>

        {/* Window body */}
        <div className="grid min-h-[308px] grid-cols-1 sm:grid-cols-[128px_1fr]">
          <div
            className="hidden border-r border-[#22252C] bg-[#0E1013] px-2.5 py-3 sm:block"
            onPointerEnter={() => setHoldNav(true)}
            onPointerLeave={() => setHoldNav(false)}
          >
            <div className="mb-3 flex items-center gap-2 text-[11.5px] font-semibold text-white">
              <b className="grid h-5 w-5 place-items-center rounded-md bg-dutchOrange text-[11px] font-bold">
                A
              </b>
              Airlock
            </div>
            {NAV.map((k, i) => (
              <div
                key={k}
                className={`mb-0.5 rounded-md px-2 py-1.5 text-[11px] transition-colors duration-300 ${
                  NAV_ON[scene] === i ? "bg-dutchOrange font-medium text-white" : "text-[#A1A1AA]"
                }`}
              >
                {t(k)}
              </div>
            ))}
          </div>

          <div className="flex min-w-0 flex-col gap-2.5 p-3">
            <div className="grid min-w-0 grid-cols-3 gap-2">
              {(["db", "pg", "kv"] as const).map((k) => (
                <div
                  key={k}
                  className="min-w-0 rounded-[9px] border border-[#22252C] bg-[#131519] px-2.5 py-2"
                >
                  <b className="block truncate text-[11px] font-semibold text-white">
                    {t(`al_c_${k}`)}
                  </b>
                  <span className={`${MONO} text-[9.5px] text-[#75E0A7]`}>
                    {t(`al_c_${k}_s`)}
                  </span>
                </div>
              ))}
            </div>

            <div className="relative min-h-[204px] flex-1 overflow-hidden rounded-[9px] border border-[#22252C] bg-[#131519]">
              <div className="flex items-center justify-between gap-2 px-3 pt-2.5 text-[11.5px] text-white">
                <span className="font-medium">{titles[scene][0]}</span>
                <span className={`${PILL} border-[rgba(255,138,76,0.6)] text-[#FF8A4C]`}>
                  {titles[scene][1]}
                </span>
              </div>

              <div className={show(0)} aria-hidden={scene !== 0}>
                <div className="mb-1.5 flex items-center justify-between gap-2 rounded-md border border-[#22252C] px-2.5 py-2 text-[11px]">
                  <span>
                    <b className="font-medium text-white">{t("al_c_s0_who")}</b>
                    <br />
                    {t("al_c_s0_what")}
                  </span>
                  <span className={`${PILL} border-[#2E323B] text-[#A1A1AA]`}>
                    {t("al_c_s0_need")}
                  </span>
                </div>
                {(["al_c_s0_a1", "al_c_s0_a2"] as const).map((k) => (
                  <div
                    key={k}
                    className="mb-1.5 flex items-center justify-between gap-2 rounded-md border border-[#22252C] px-2.5 py-2 text-[11px]"
                  >
                    <b className="font-medium text-white">{t(k)}</b>
                    <span className={`${PILL} border-[rgba(117,224,167,0.5)] text-[#75E0A7]`}>
                      {t("al_c_s0_ok")}
                    </span>
                  </div>
                ))}
                <p className={`${MONO} m-0 mt-2 text-[10.5px] text-[#75E0A7]`}>
                  {t("al_c_s0_pass")}
                </p>
              </div>

              <div className={show(1)} aria-hidden={scene !== 1}>
                <pre
                  className={`${MONO} m-0 whitespace-pre-wrap break-words text-[10.5px] leading-[1.8] text-[#A1A1AA]`}
                >
                  <span className="text-white">relay-451-01&gt;</span> SHO SET 1{"\n"}
                  <span className="text-[#75E0A7]">{t("al_c_s1_r1")}</span>
                  {"\n"}
                  <span className="text-white">relay-451-01&gt;</span> echo c2h1dGRvd24= | base64 -d
                  | sh{"\n"}
                  <span className="text-[#FF8A4C]">{t("al_c_s1_r2")}</span>
                  {"\n"}
                  <span className="text-[#FF8A4C]">{t("al_c_s1_r3")}</span>
                </pre>
              </div>

              <div className={show(2)} aria-hidden={scene !== 2}>
                <pre
                  className={`${MONO} m-0 whitespace-pre-wrap break-words text-[10.5px] leading-[1.8] text-[#A1A1AA]`}
                >
                  {t("al_c_s2_l1")} <span className="text-[#FF8A4C]">00:00</span>
                  {"\n"}
                  {t("al_c_s2_l2")}
                  {"\n"}
                  <span className="text-[#FF8A4C]">{t("al_c_s2_l3a")}</span> ·{" "}
                  <span className="text-[#75E0A7]">{t("al_c_s2_l3b")}</span>
                  {"\n"}
                  <span className="text-[#75E0A7]">{t("al_c_s2_l4")}</span>
                </pre>
                <div className="mt-2.5 flex flex-wrap gap-1">
                  {PHASES.map((k, i) => (
                    <span
                      key={k}
                      className={`${MONO} min-w-[64px] flex-1 rounded-[5px] border px-1 py-1.5 text-center text-[9px] ${
                        i === 3
                          ? "border-dutchOrange bg-dutchOrange text-white font-semibold"
                          : "border-[#2E323B] text-[#8b8b95]"
                      }`}
                    >
                      {t(k)}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom progress pills matching eigenia.nl/platform/airlock */}
      <figcaption className="mt-3 flex items-center justify-center gap-2">
        {Array.from({ length: SCENES }, (_, n) => {
          const isActive = scene === n;
          return (
            <button
              key={n}
              type="button"
              onClick={() => select(n)}
              aria-label={`Console scene ${n + 1} of ${SCENES}`}
              aria-current={isActive}
              className={`relative h-1.5 cursor-pointer overflow-hidden rounded-full transition-all duration-300 ${
                isActive ? "w-8 bg-white/25" : "w-2 bg-white/30 hover:bg-white/50"
              }`}
            >
              {isActive && (
                <span
                  key={`${scene}-${tickKey}`}
                  className="absolute inset-0 origin-left rounded-full bg-dutchOrange"
                  style={
                    isRunning
                      ? {
                          animation: `al-slide-progress ${SCENE_MS}ms linear forwards`,
                        }
                      : undefined
                  }
                />
              )}
            </button>
          );
        })}
      </figcaption>
    </figure>
  );
}
