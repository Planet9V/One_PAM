"use client";

/**
 * ArchitectureMap: who connects on the left, Airlock as the one gate in the centre, what they reach on the right and
 * where the evidence goes below (plan notes/2026-12-03/airlock §5; owner-approved mockup, j3.js C.archmap). A Today /
 * With Airlock toggle shows the tangle of direct lines against every line passing through the gate; any box opens what
 * it does and what it stops. The first render is the whole map with static connectors (server, print, no JavaScript);
 * measured lines and packets follow after hydration (ArchMapLines). Under 640 px of its own width the map stacks.
 */
import React, { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Bot, Briefcase, User } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import { useReducedMotionSafe } from "@/components/airlock/useReducedMotionSafe";
import { fill, type Lang } from "@/lib/airlock/format";
import { platform } from "@/lib/airlock/whitepaper";
import { WithCites } from "./Cite";
import { useWide } from "./useWide";
import type { FlowParts } from "./ArchFlow";
import { MapConsequences } from "./MapConsequences";
import { ASSETS, CONTROLS, EVIDENCE, FLAGS, IDS, LABEL, PROTOCOL_PILLS, USERS, WAYS, explainKeys, isTodayNode, mapValues, type MapMode } from "./archMapData";
import { FIG_LABEL, SEG, SEG_BTN } from "./ui";

// the React Flow drawing loads in its own chunk, in the browser only (as DwFitBand loads DwFitFlow)
const ArchFlow = dynamic(() => import("./ArchFlow"), { ssr: false });
/** The plate width from which the map is the React Flow drawing; below it the stacked figure shows. */
const FLOW_MIN = 760;

export type MapVariant = "plate" | "hero" | "mini";

const NODE =
  "flex w-full min-h-[46px] items-center gap-2.5 rounded-[11px] border border-[var(--al-line2)] bg-surface px-3 py-2 text-left text-[13px] font-semibold leading-tight text-primary transition-[border-color,box-shadow,opacity] duration-200 hover:border-secondary";
const NODE_MINI = "flex w-full min-h-[28px] items-center gap-1.5 rounded-lg border border-[var(--al-line2)] bg-surface px-[7px] py-[5px] text-left text-[10.5px] font-semibold leading-tight text-primary";
const SEL = "!border-dutchOrange shadow-[0_0_0_2px_var(--al-accent-line)]";
const SMALL = "mt-px block text-[11.5px] font-normal text-muted";
const LAB = "mb-0.5 font-mono text-[10.5px] uppercase tracking-[0.1em] text-muted";
const ON_BG = "data-[on=true]:border-dutchOrange-600 data-[on=true]:bg-action data-[on=true]:text-white data-[lit=true]:border-dutchOrange-600 data-[lit=true]:bg-action data-[lit=true]:text-white";
const ON_TXT = "group-data-[on=true]:text-white group-data-[lit=true]:text-white";
const GLYPH = { eng: User, ven: Briefcase, ai: Bot } as const;

export type ArchitectureMapProps = {
  /** The view the map opens on. */
  mode?: MapMode;
  /** plate (a section figure), hero (forced dark, on the hero band) or mini (the hero slide's small map: no labels, no clicks). */
  variant?: MapVariant;
  /** Show the three consequences beside the map (the problem section). */
  side?: boolean;
  /** Map node ids to light (from ControlStepper); forces the With Airlock view. */
  highlight?: string[];
  /** Called when the visitor switches the view. */
  onModeChange?: (m: MapMode) => void;
  /** Called when the visitor opens a box. */
  onSelect?: (k: string) => void;
  /** False while the map sits on a hidden hero slide: its packets stop (HeroRotator passes the slide's state). */
  active?: boolean;
};

/** A Today-box entry: a button in the full map, a plain block in the mini map (one image to assistive technology). */
function TodayPick({ k, mini, on, onPick, className, children }: { k: string; mini: boolean; on: boolean; onPick: (k: string) => void; className: string; children: React.ReactNode }) {
  return mini ? (
    <div data-k={k} className={className}>
      {children}
    </div>
  ) : (
    <button type="button" data-k={k} aria-pressed={on} onClick={() => onPick(k)} className={className}>
      {children}
    </button>
  );
}

export function ArchitectureMap({ mode: initial = "airlock", variant = "plate", side = false, highlight, onModeChange, onSelect, active = true }: ArchitectureMapProps) {
  const { t, language } = useLanguage();
  const lang: Lang = language === "nl" ? "nl" : "en";
  const reduce = useReducedMotionSafe();
  const mini = variant === "mini";
  const [mode, setModeState] = useState<MapMode>(initial);
  const [sel, setSel] = useState<string | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  // the drawing follows the plate's own width (false on the server and until measured, so the first render is the figure)
  const wideStage = useWide(stageRef, FLOW_MIN);
  const miniStage = useWide(stageRef, 1);
  const flow = mini ? miniStage : wideStage;
  const vals = mapValues(lang);
  const lit = highlight && highlight.length ? highlight : null;
  const view: MapMode = lit ? "airlock" : mode;

  // a lit control step belongs to the With Airlock view, so the toggle follows it and stays there afterwards
  useEffect(() => {
    if (lit) setModeState("airlock");
  }, [lit]);
  const setMode = (m: MapMode) => {
    setModeState(m);
    setSel(null);
    onModeChange?.(m);
  };
  const pick = (k: string) => {
    if (mini) return;
    setSel(k);
    onSelect?.(k);
  };
  const isOn = (k: string) => (lit ? lit.includes(k) : sel === k);
  // the figure (server, print, phones, narrow plates) is stacked; the mini map's figure keeps its three columns
  const stacked = !mini;

  /** One box on the map: a button in the full map, a plain block in the mini map. A render function, not a component, so a
   * re-render keeps the same elements (focus, and the controls the packets light). */
  const node = (k: string, children: React.ReactNode, className = "", data: Record<string, string> = {}) => {
    const cls = `${mini ? NODE_MINI : NODE} ${isOn(k) ? SEL : ""} ${className}`;
    if (mini) return <div key={k} className={cls} {...data}>{children}</div>;
    return (
      <button key={k} type="button" className={cls} aria-pressed={isOn(k)} onClick={() => pick(k)} data-k={k} {...data}>
        {children}
      </button>
    );
  };
  const small = (k: string) => (mini ? null : <small className={SMALL}>{t(k)}</small>);

  // the figure's static connectors between its stacked blocks; the drawing has its own lines
  const stubs = (color: string) => (flow || mini ? null : <><span aria-hidden className={`pointer-events-none absolute bottom-full left-1/2 h-[46px] border-l-2 ${color}`} /><span aria-hidden className={`pointer-events-none absolute left-1/2 top-full h-[46px] border-l-2 ${color}`} /></>);
  const gridCols = mini ? "grid-cols-[minmax(0,1fr)_minmax(0,1.28fr)_minmax(0,1fr)] gap-x-[34px]" : "grid-cols-1 gap-y-[46px]";
  const assetsCols = stacked ? "grid-cols-2 pl-6" : "";
  const spanAll = stacked ? "col-span-2" : "";

  const gate = (
    <div
      data-gate
      className={`relative flex min-w-0 flex-col justify-center self-stretch ${flow ? "h-full" : ""} border-[1.5px] border-dutchOrange shadow-[0_0_0_5px_var(--al-accent-soft),0_24px_60px_-30px_rgba(224,90,16,.55)] ${mini ? "gap-[5px] rounded-[14px] p-[9px]" : "gap-2 rounded-[20px] p-3.5"}`}
      style={{ background: "linear-gradient(180deg,var(--al-accent-soft),transparent 70%),var(--bg-surface)" }}
    >
      {stubs("border-dutchOrange")}
      <div className="mb-0.5 flex flex-wrap items-center justify-between gap-2">
        <div>
          {!mini && <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--al-accent-ink)]">{t("al_m_gate_lab")}</span>}
          <b className={`block font-display font-semibold tracking-tight leading-none text-primary ${mini ? "text-[0.95rem]" : "mt-1 text-[1.3rem]"}`}>{platform("airlock").short}</b>
        </div>
        {mini ? null : (
          <button type="button" data-k="ha" aria-pressed={isOn("ha")} onClick={() => pick("ha")} className={`flex min-h-8 items-center gap-1.5 rounded-full border border-[var(--al-accent-line)] bg-surface py-1 pl-1.5 pr-2.5 text-[11.5px] text-secondary ${isOn("ha") ? SEL : ""}`}>
            <i aria-hidden className="block h-4 w-4 rounded bg-dutchOrange" />
            <i aria-hidden className="block h-4 w-4 rounded border-[1.5px] border-dutchOrange" />
            <span>{t("al_m_ha")}</span>
          </button>
        )}
      </div>
      {CONTROLS.map((c, i) => {
        const on = isOn(c);
        const inner = (
          <>
            <span className={`grid place-items-center rounded-full border-[1.5px] border-dutchOrange font-mono text-[var(--al-accent-ink)] group-data-[on=true]:border-white group-data-[lit=true]:border-white ${ON_TXT} ${mini ? "h-[15px] w-[15px] text-[8.5px]" : "h-[22px] w-[22px] text-[10.5px]"}`}>{i + 1}</span>
            <span>
              {t(LABEL[c])}
              {!mini && <small className={`mt-0.5 block text-[11.5px] font-normal text-secondary ${ON_TXT}`}>{t(`al_m_c_${c}_s`)}</small>}
              {!mini && c === "broker" && (
                <span className="mt-1.5 flex flex-wrap gap-1">
                  {PROTOCOL_PILLS.map((p) => (
                    <i key={p} className="rounded-[5px] border border-[var(--al-line2)] bg-subtle px-[5px] py-px font-mono text-[9.5px] not-italic text-secondary group-data-[on=true]:border-white/40 group-data-[on=true]:bg-white/15 group-data-[on=true]:text-white group-data-[lit=true]:border-white/40 group-data-[lit=true]:bg-white/15 group-data-[lit=true]:text-white">
                      {t(`al_m_pr_${p}`)}
                    </i>
                  ))}
                </span>
              )}
            </span>
          </>
        );
        const cls = `group grid w-full items-start border border-[var(--al-accent-line)] bg-surface text-left font-semibold leading-tight text-primary transition-all duration-300 ${ON_BG} ${mini ? "min-h-[28px] grid-cols-[16px_1fr] gap-1.5 rounded-lg px-[7px] py-[5px] text-[10.5px]" : "min-h-[46px] grid-cols-[24px_1fr] gap-2.5 rounded-xl px-3 py-2 text-[13px]"}`;
        return mini ? (
          <div key={c} className={cls} data-ctl data-on={on}>{inner}</div>
        ) : (
          <button key={c} type="button" className={cls} data-ctl data-k={c} data-on={on} aria-pressed={on} onClick={() => pick(c)}>
            {inner}
          </button>
        );
      })}
    </div>
  );

  const today = (
    <div className={`relative grid content-center gap-2 justify-self-center rounded-[18px] border-[1.5px] border-dashed border-danger bg-surface p-3.5 ${flow ? "w-full" : "w-[74%]"}`}>
      {stubs("border-danger border-dashed")}
      <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-danger">{t("al_m_today_lab")}</span>
      <div className="flex flex-wrap gap-1.5">
        {WAYS.map((w) => (
          <TodayPick key={w} k={w} mini={mini} on={sel === w} onPick={pick} className={`min-h-9 rounded-[9px] border border-[var(--al-line2)] bg-surface px-2.5 py-1.5 text-left text-[12.5px] font-semibold text-primary ${sel === w ? "!border-danger shadow-[0_0_0_2px_var(--danger-soft)]" : ""}`}>
            {t(LABEL[w])}
          </TodayPick>
        ))}
      </div>
      {FLAGS.map((f) => (
        <TodayPick key={f} k={f} mini={mini} on={sel === f} onPick={pick} className={`flex min-h-9 w-full items-start gap-2 rounded-[9px] border border-transparent bg-danger-soft px-2.5 py-1.5 text-left text-[12.5px] font-medium text-primary ${sel === f ? "!border-danger" : ""}`}>
          <span aria-hidden className="flex-none font-bold text-danger">✕</span>
          {t(LABEL[f])}
        </TodayPick>
      ))}
    </div>
  );

  const explain = () => {
    if (mini) return null;
    const k = sel;
    if (!k || lit) {
      return <p className="text-[13.5px] text-secondary">{t(view === "today" ? "al_m_hint_today" : "al_m_hint_air")}</p>;
    }
    const [a, b] = explainKeys(k);
    const td = isTodayNode(k);
    const lab = "mb-0.5 block font-mono text-[10px] not-italic uppercase tracking-[0.08em] text-muted";
    return (
      <div className="grid gap-2.5 md:grid-cols-[minmax(0,.8fr)_minmax(0,1fr)_minmax(0,1fr)] md:items-start md:gap-5" data-testid="am-explain">
        <h4 className="font-display font-semibold tracking-tight text-[1.15rem] leading-tight text-primary">{t(LABEL[k])}</h4>
        <p className="text-[13.5px] text-secondary">
          <i className={lab}>{t(td ? "al_m_wrong" : "al_m_does")}</i>
          <WithCites text={fill(t(a), vals)} />
        </p>
        <p className="text-[13.5px] text-secondary">
          <i className={lab}>{t(td ? "al_m_with" : "al_m_stops")}</i>
          <WithCites text={fill(t(b), vals)} />
        </p>
      </div>
    );
  };

  const userBox = (u: (typeof USERS)[number]) => {
    const G = GLYPH[u];
    return node(
      u,
      <>
        {!mini && (
          <span aria-hidden className="grid h-[22px] w-[22px] flex-none place-items-center rounded-[7px] border border-[var(--al-comp)] bg-[var(--al-comp-soft)] text-secondary">
            <G className="h-3 w-3" />
          </span>
        )}
        <span>
          {t(LABEL[u])}
          {small(`al_m_u_${u}_s`)}
        </span>
      </>,
      "",
      { "data-u": "" },
    );
  };
  const idBox = (k: (typeof IDS)[number]) => node(k, <span>{t(LABEL[k])}{small(`al_m_id_${k}_s`)}</span>, mini ? "" : `!min-h-10 !bg-subtle !text-[12.5px] !font-medium ${flow && view === "today" ? "opacity-35" : ""}`);
  const assetBox = (a: (typeof ASSETS)[number], cls = "") => node(a, t(LABEL[a]), cls, { "data-a": "" });
  const evBox = (e: (typeof EVIDENCE)[number]) => node(e, <span>{t(LABEL[e])}{small(`al_m_e_${e}_s`)}</span>, `${mini ? "" : "!items-start !bg-subtle"} ${flow && view === "today" ? "opacity-30" : ""}`, { "data-e": "" });
  const none = <p className="text-[13px] font-semibold text-danger">{t("al_m_none")}</p>;

  // the drawing takes the same boxes, by id
  const parts: FlowParts = {
    box: (k) =>
      (USERS as readonly string[]).includes(k) ? userBox(k as (typeof USERS)[number])
      : (IDS as readonly string[]).includes(k) ? idBox(k as (typeof IDS)[number])
      : (ASSETS as readonly string[]).includes(k) ? assetBox(k as (typeof ASSETS)[number])
      : evBox(k as (typeof EVIDENCE)[number]),
    label: (k) => <span className={LAB}>{t(k === "users" ? "al_m_col_users" : k === "assets" ? "al_m_col_assets" : "al_m_ev_lab")}</span>,
    gate,
    today,
    none,
  };

  const figure = (
    <>
        <div className={`relative z-[1] grid items-center ${gridCols}`}>
          <div className={`grid min-w-0 ${mini ? "gap-[5px]" : "gap-2"}`} data-col="users">
            {!mini && <span className={LAB}>{t("al_m_col_users")}</span>}
            {USERS.map(userBox)}
            <div data-idbox className={`grid rounded-[13px] border border-dashed border-[var(--al-line2)] transition-opacity ${view === "today" ? "opacity-35" : ""} ${mini ? "mt-[5px] gap-1 p-[5px]" : "mt-2.5 gap-1.5 p-2"}`}>
              {IDS.map(idBox)}
            </div>
          </div>
          {view === "airlock" ? gate : today}
          <div className={`grid min-w-0 ${mini ? "gap-[5px]" : "gap-2"} ${assetsCols}`} data-col="assets">
            {!mini && <span className={`${LAB} ${spanAll}`}>{t("al_m_col_assets")}</span>}
            {ASSETS.map((a, i) => assetBox(a, i === ASSETS.length - 1 ? spanAll : ""))}
          </div>
        </div>
        <div className={`relative z-[1] ${mini ? "mt-[26px]" : "mt-[clamp(34px,5vw,56px)]"}`}>
          {!mini && <span className={`${LAB} block`}>{t("al_m_ev_lab")}</span>}
          <div data-evrow className={`grid transition-opacity ${view === "today" ? "opacity-30" : ""} ${mini ? "grid-cols-4 gap-[5px]" : "grid-cols-2 gap-2"}`}>
            {EVIDENCE.map(evBox)}
          </div>
          {!mini && view === "today" && <div className="mt-2">{none}</div>}
        </div>
    </>
  );

  const map = (
    <div className="relative" data-m={view} role={mini ? "img" : "group"} aria-label={t("al_m_aria")}>
      {!mini && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <span className={FIG_LABEL}>{t("al_m_head")}</span>
          <div className={SEG} role="group" aria-label={t("al_m_show")}>
            <button type="button" className={SEG_BTN} aria-pressed={view === "today"} onClick={() => setMode("today")}>{t("al_m_today")}</button>
            <button type="button" className={SEG_BTN} aria-pressed={view === "airlock"} onClick={() => setMode("airlock")}>{t("al_m_with")}</button>
          </div>
        </div>
      )}
      <div ref={stageRef} className="relative">
        {flow ? (
          <ArchFlow mode={view} mini={mini} animate={!reduce && active} parts={parts} label={t("al_m_aria")} />
        ) : (
          figure
        )}
      </div>
      {!mini && (
        <div className="mt-4 grid min-h-[76px] gap-2.5 rounded-[14px] border border-hairline bg-subtle px-4 py-3.5" aria-live="polite">
          {explain()}
        </div>
      )}
    </div>
  );

  const body = side ? (
    <div className="grid grid-cols-1 gap-5">
      <div className="min-w-0">{map}</div>
      <MapConsequences values={vals} />
    </div>
  ) : (
    map
  );

  if (variant === "hero") {
    return <div className="dark rounded-[22px] border border-[#22252C] bg-[#0E1013] p-4 text-primary md:p-[26px]">{body}</div>;
  }
  return body;
}
