"use client";

/**
 * Product-level interactive proofs: RoleConsoles (auto-cycling 5 operator consoles),
 * SectorPacks (double-bezel sector isolation), DeployFailover (viewport auto-drill VIP),
 * and PilotWeeks (4-week double-bezel progression).
 */
import React, { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { EigeniaCard } from "@/components/airlock/EigeniaCard";
import { useAutoStepInView } from "@/components/airlock/useAutoStepInView";
import { useReducedMotionSafe } from "@/components/airlock/useReducedMotionSafe";
import { useLanguage } from "@/context/LanguageContext";
import { AIRLOCK_CODE } from "@/lib/airlock/whitepaper";
import { fill } from "@/lib/airlock/format";
import { WithCites } from "../Cite";
import { BTN_SEC, CHIP, FIG_LABEL, NOTE, PLATE } from "../ui";

export const ROLES = [
  { id: "op", items: 4 },
  { id: "ap", items: 4 },
  { id: "gv", items: 4 },
  { id: "ad", items: 4 },
  { id: "ac", items: 3 },
] as const;

const ROLE_MS = 4000;

/** A console for each role with viewport-gated auto-cycling and click override. */
export function RoleConsoles() {
  const { t } = useLanguage();
  const {
    containerRef,
    active: cur,
    playing,
    running,
    tickKey,
    select,
    togglePlay,
    hoverProps,
  } = useAutoStepInView<HTMLDivElement>({
    count: ROLES.length,
    intervalMs: ROLE_MS,
    initialIndex: 0,
    enabled: true,
    loop: true,
  });

  const r = ROLES[cur];

  return (
    <div ref={containerRef} {...hoverProps} className="space-y-4" data-testid="al-roles">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label={t("al_pk_roles_aria")}>
          {ROLES.map((x, i) => {
            const selected = i === cur;
            return (
              <button
                key={x.id}
                type="button"
                role="tab"
                id={`al-role-tab-${x.id}`}
                aria-selected={selected}
                aria-controls="al-role-panel"
                className={`${CHIP} relative overflow-hidden`}
                onClick={() => select(i)}
              >
                <span className="relative z-10">{t(`al_pk_role_${x.id}`)}</span>
                {selected && running && (
                  <span
                    key={`${cur}-${tickKey}`}
                    aria-hidden
                    className="quiver-progress absolute bottom-0 left-0 h-[2px] bg-dutchOrange"
                    style={{ animationDuration: `${ROLE_MS}ms` }}
                  />
                )}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={togglePlay}
          aria-pressed={playing}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-hairline bg-surface px-3 py-1 font-mono text-[11px] text-secondary transition-colors hover:border-dutchOrange/60 hover:text-white"
        >
          {playing ? <Pause className="h-3 w-3 text-dutchOrange" /> : <Play className="h-3 w-3 text-dutchOrange" />}
          <span>{playing ? "Auto-walkthrough" : "Paused"}</span>
        </button>
      </div>

      <div
        key={r.id}
        id="al-role-panel"
        role="tabpanel"
        aria-labelledby={`al-role-tab-${r.id}`}
        className={`${PLATE} tr-in grid gap-4`}
      >
        <div>
          <span className={FIG_LABEL}>{t(`al_pk_role_${r.id}_who`)}</span>
          <p className="mt-1.5 font-sans text-[1.35rem] font-semibold tracking-tight leading-snug text-primary">
            {t(`al_pk_role_${r.id}_s`)}
          </p>
        </div>
        <ul className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: r.items }, (_, j) => (
            <li
              key={j}
              className="rounded-xl border border-hairline bg-subtle px-3.5 py-3 text-[13.5px] font-medium text-primary transition-colors duration-200 hover:border-dutchOrange/40"
            >
              {t(`al_pk_role_${r.id}_${j}`)}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export const PACKS = ["coop", "mfg", "water"] as const;

/** The sector packs: auto-steps on viewport entry with EigeniaCard double-bezel hover polish. */
export function SectorPacks() {
  const { t } = useLanguage();
  const { containerRef, active: cur, select, hoverProps } = useAutoStepInView<HTMLDivElement>({
    count: PACKS.length,
    intervalMs: 4400,
    initialIndex: 0,
    enabled: true,
    loop: true,
  });

  return (
    <div ref={containerRef} {...hoverProps} className="space-y-4" data-testid="al-packs">
      <div className="flex flex-wrap gap-2" role="group" aria-label={t("al_pk_pack_aria")}>
        {PACKS.map((p, i) => (
          <button
            key={p}
            type="button"
            aria-pressed={i === cur}
            className={CHIP}
            onClick={() => select(i)}
          >
            {t(`al_pk_pack_${p}`)}
          </button>
        ))}
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {PACKS.map((p, i) => {
          const on = i === cur;
          return (
            <EigeniaCard
              key={p}
              accent={on}
              spotlight={on}
              hoverEffect
              data-pack={p}
              data-on={on}
              innerClassName="p-5"
            >
              <div className="relative z-10">
                <span className={FIG_LABEL}>
                  {t(on ? "al_pk_pack_active" : "al_pk_pack_off")}
                </span>
                <b className="mt-1.5 block text-[17px] text-primary">{t(`al_pk_pack_${p}`)}</b>
                <p className={`mt-2 text-[14px] leading-relaxed ${on ? "text-secondary" : "text-muted"}`}>
                  {t(`al_pk_pack_${p}_d`)}
                </p>
                <p className="mt-2 font-mono text-[11.5px] text-muted">{`pack=${
                  p === "coop"
                    ? "electric_coop"
                    : p === "mfg"
                      ? "critical_manufacturing"
                      : "water_utility"
                }`}</p>
                <p className={`mt-2 text-[13.5px] leading-relaxed ${on ? "text-primary" : "text-muted"}`}>
                  <WithCites text={t(on ? `al_pk_pack_${p}_e` : "al_pk_pack_off_d")} />
                </p>
              </div>
            </EigeniaCard>
          );
        })}
      </div>
    </div>
  );
}

type HostState = "serving" | "failing" | "failed";

/** Two Linux hosts behind one VIP address, with viewport auto-failover drill. */
export function DeployFailover() {
  const { t } = useLanguage();
  const reduce = useReducedMotionSafe();
  const [state, setState] = useState<HostState>("serving");
  const rootRef = useRef<HTMLDivElement>(null);
  const autoRanRef = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );

  // Run one automatic failover drill when scrolled into view so visitors see VIP promotion live.
  useEffect(() => {
    const el = rootRef.current;
    if (!el || reduce || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && !autoRanRef.current) {
            autoRanRef.current = true;
            timer.current = setTimeout(() => {
              setState("failing");
              timer.current = setTimeout(() => setState("failed"), 1300);
            }, 900);
            io.disconnect();
            break;
          }
        }
      },
      { threshold: 0.28 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [reduce]);

  const fail = () => {
    autoRanRef.current = true;
    if (timer.current) clearTimeout(timer.current);
    setState("failing");
    timer.current = setTimeout(() => setState("failed"), reduce ? 0 : 1200);
  };

  const restore = () => {
    autoRanRef.current = true;
    if (timer.current) clearTimeout(timer.current);
    setState("serving");
  };

  const aRole = state === "serving" ? "al_pk_dep_active" : "al_pk_dep_down";
  const bRole = state === "failed" ? "al_pk_dep_active" : "al_pk_dep_standby";

  const host = (name: string, sub: string, role: string, tone: "on" | "down" | "idle") => (
    <div
      className={`rounded-xl border p-3.5 transition-colors duration-300 ${
        tone === "on"
          ? "border-success bg-success-soft"
          : tone === "down"
            ? "border-danger bg-danger-soft"
            : "border-hairline bg-subtle"
      }`}
    >
      <b className="block text-[14px] text-primary">{t(name)}</b>
      <span className="block text-[12.5px] text-secondary">{t(sub)}</span>
      <span
        className={`mt-2 block font-mono text-[11px] font-bold uppercase ${
          tone === "on" ? "text-success" : tone === "down" ? "text-danger" : "text-muted"
        }`}
      >
        {t(role)}
      </span>
    </div>
  );

  const kv: [string, string][] = [
    ["al_pk_kv_hosts", t("al_pk_kv_hosts_v")],
    ["al_pk_kv_size", t("al_pk_kv_size_v")],
    ["al_pk_kv_db", t("al_pk_kv_db_v")],
    ["al_pk_kv_cache", t("al_pk_kv_cache_v")],
    ["al_pk_kv_fo", t("al_pk_kv_fo_v")],
    ["al_pk_kv_trail", "1"],
    ["al_pk_kv_net", t("al_pk_kv_net_v")],
    ["al_pk_kv_ai", t("al_pk_kv_ai_v")],
    ["al_pk_kv_agents", "0"],
  ];

  return (
    <div
      ref={rootRef}
      className={`${PLATE} grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]`}
      data-testid="al-deploy"
      data-state={state}
    >
      <div>
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
          {host("al_pk_dep_a", "al_pk_dep_a_s", aRole, state === "serving" ? "on" : "down")}
          <div className="rounded-lg border border-hairline bg-subtle px-2.5 py-2 text-center text-[11.5px] leading-snug text-secondary">
            <b className="block font-mono text-primary">VIP</b>
            {t("al_pk_dep_vip")}
          </div>
          {host("al_pk_dep_b", "al_pk_dep_b_s", bRole, state === "failed" ? "on" : "idle")}
        </div>
        <div className="mt-4 flex flex-wrap gap-2.5">
          <button type="button" className={BTN_SEC} onClick={fail}>
            {t("al_pk_dep_fail")}
          </button>
          <button type="button" className={BTN_SEC} onClick={restore}>
            {t("al_pk_dep_restore")}
          </button>
        </div>
        <p
          className={`mt-3 rounded-xl border px-4 py-3 text-[14px] font-medium transition-colors duration-300 ${
            state === "failed"
              ? "border-success bg-success-soft text-success"
              : state === "failing"
                ? "border-dutchOrange bg-[var(--al-accent-soft)] text-primary"
                : "border-hairline bg-subtle text-primary"
          }`}
          aria-live="polite"
          data-testid="al-deploy-verdict"
        >
          {t(
            state === "serving"
              ? "al_pk_dep_v0"
              : state === "failing"
                ? "al_pk_dep_v1"
                : "al_pk_dep_v2"
          )}
        </p>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2.5 self-start text-[13.5px]">
        {kv.map(([k, v]) => (
          <React.Fragment key={k}>
            <dt className="text-muted">{t(k)}</dt>
            <dd className="font-medium text-primary">{v}</dd>
          </React.Fragment>
        ))}
        <dt className="text-muted">
          {fill(t("al_pk_kv_mig"), { tag: AIRLOCK_CODE.v22.tag })}
        </dt>
        <dd className="font-medium text-primary">{AIRLOCK_CODE.v22.migrations}</dd>
      </dl>
    </div>
  );
}

export const PILOT_WEEKS = 4;
const PILOT_MS = 3200;

/** The 30-day pilot: four EigeniaCard week plates with auto-stepping spotlight. */
export function PilotWeeks() {
  const { t } = useLanguage();
  const { containerRef, active, running, tickKey, select, hoverProps } =
    useAutoStepInView<HTMLDivElement>({
      count: PILOT_WEEKS,
      intervalMs: PILOT_MS,
      initialIndex: 0,
      enabled: true,
      loop: true,
    });

  return (
    <div ref={containerRef} {...hoverProps} className="space-y-4" data-testid="al-pilot">
      <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: PILOT_WEEKS }, (_, i) => {
          const isLit = active === i;
          return (
            <EigeniaCard
              key={i}
              as="li"
              accent={isLit}
              spotlight={isLit}
              hoverEffect
              onClick={() => select(i)}
              className="cursor-pointer"
              innerClassName="flex h-full flex-col gap-2 p-[16px]"
            >
              <span className="relative z-10 font-mono text-[11px] uppercase tracking-[0.12em] text-dutchOrange">
                {fill(t("al_pk_wk"), { n: i + 1 })}
              </span>
              <b className="relative z-10 text-[16px] leading-snug text-primary">
                {t(`al_pk_wk_${i}_t`)}
              </b>
              <p className="relative z-10 text-[13.5px] leading-relaxed text-secondary">
                {t(`al_pk_wk_${i}_d`)}
              </p>
              <p className="relative z-10 mt-auto rounded-lg bg-[var(--al-accent-soft)] px-3 py-2 text-[13px] leading-snug text-primary">
                <i className="mb-0.5 block font-mono text-[10.5px] not-italic uppercase tracking-[0.1em] text-dutchOrange">
                  {t("al_pk_wk_leave")}
                </i>
                {t(`al_pk_wk_${i}_x`)}
              </p>
              {isLit && running && (
                <span
                  key={`${i}-${tickKey}`}
                  aria-hidden
                  className="quiver-progress mt-1 block h-[2px] rounded-full bg-dutchOrange"
                  style={{ animationDuration: `${PILOT_MS}ms` }}
                />
              )}
            </EigeniaCard>
          );
        })}
      </ol>
      <p className={NOTE}>{t("al_pk_wk_note")}</p>
    </div>
  );
}
