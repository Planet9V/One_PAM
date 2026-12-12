"use client";

import React, { useState } from "react";
import {
  Bot,
  Cloud,
  Container,
  Cpu,
  FileCode2,
  LockOpen,
  Server,
  ShieldCheck,
} from "lucide-react";
import { EigeniaCard } from "@/components/airlock/EigeniaCard";
import { EYEBROW, H2, H2_SUB } from "@/components/airlock/sectionType";
import {
  FOCUSED_INDUSTRY_PACKS,
  SECTOR_SIZING_BENCHMARKS,
  SOVEREIGN_DEPLOYMENT_OPTIONS,
} from "@/components/solutions/AirlockSovereigntyShowcase";
import type { SectorBenchmarkSummary } from "@/components/solutions/commercialStoryConfig";

function renderDeployIcon(icon: (typeof SOVEREIGN_DEPLOYMENT_OPTIONS)[number]["icon"]) {
  switch (icon) {
    case "container":
      return <Container className="size-4 text-dutchOrange" />;
    case "cpu":
      return <Cpu className="size-4 text-dutchOrange" />;
    case "server":
      return <Server className="size-4 text-dutchOrange" />;
    case "cloud":
      return <Cloud className="size-4 text-dutchOrange" />;
    case "shield":
      return <ShieldCheck className="size-4 text-dutchOrange" />;
  }
}

/**
 * Elevated Eigenia obsidian band presenting 5 sovereign deployment footprints and
 * sector-scoped open-source economics ($0 MPL-2.0 software).
 */
export function SovereignEconomicsPaper({
  benchmark,
  showAllSectors = false,
  bgClass = "bg-subtle",
}: {
  benchmark: SectorBenchmarkSummary;
  showAllSectors?: boolean;
  bgClass?: string;
}) {
  const [selectedIdx, setSelectedIdx] = useState(1);

  const activeDeploy =
    SOVEREIGN_DEPLOYMENT_OPTIONS[selectedIdx] ?? SOVEREIGN_DEPLOYMENT_OPTIONS[1];

  return (
    <section
      id="economics"
      className={`border-b border-hairline ${bgClass} py-20 text-primary lg:py-24`}
    >
      <div className="mx-auto max-w-7xl space-y-14 px-6">
        {/* Five Sovereign Deployments */}
        <div className="grid items-start gap-8 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-6">
            <p className={EYEBROW}>WHERE DOES IT RUN? · FIVE SOVEREIGN TOPOLOGIES</p>
            <h2 className={H2}>
              Your hardware, your cloud, or your own unshared cloud space.
            </h2>
            <p className="text-sm font-light leading-relaxed text-secondary">
              Nothing crosses to a multi-tenant vendor cloud. Run on commodity Linux, dual
              rack-mounted Raspberry Pi 5 blades, enterprise hardware, your own cloud account, or
              an isolated single-tenant cloud never shared with any other organization.
            </p>

            <div className="flex flex-wrap gap-2 pt-2">
              {SOVEREIGN_DEPLOYMENT_OPTIONS.map((opt, idx) => {
                const isSelected = idx === selectedIdx;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setSelectedIdx(idx)}
                    className={`relative inline-flex cursor-pointer items-center gap-2 overflow-hidden rounded-xl border px-3.5 py-2 text-xs font-semibold transition-all duration-300 ease-out-soft ${
                      isSelected
                        ? "border-dutchOrange bg-[var(--al-accent-soft)] text-white"
                        : "border-hairline bg-surface text-secondary hover:border-dutchOrange/50 hover:text-white"
                    }`}
                  >
                    {renderDeployIcon(opt.icon)}
                    <span>{opt.name}</span>
                    <span className="font-mono text-[10.5px] opacity-80">({opt.costHint})</span>
                  </button>
                );
              })}
            </div>

            <div
              key={activeDeploy.id}
              className="tr-in rounded-2xl border border-hairline bg-surface p-5 shadow-plate"
            >
              <div className="flex items-center justify-between gap-2">
                <strong className="text-sm font-semibold text-primary">
                  {activeDeploy.name}
                </strong>
                <span className="rounded-full border border-dutchOrange/35 bg-[var(--al-accent-soft)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-dutchOrange">
                  {activeDeploy.costHint}
                </span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-secondary">
                {activeDeploy.summary}
              </p>
            </div>
          </div>

          {/* Sector-Focused Benchmark Card */}
          <EigeniaCard
            accent
            spotlight
            hoverEffect
            className="lg:col-span-6"
            innerClassName="p-6 sm:p-7"
          >
            <div className="relative z-10">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-dutchOrange">
                  <LockOpen className="size-3.5" />
                  OPEN-SOURCE SERVICE ECONOMICS · $0 SOFTWARE LICENSE
                </span>
              </div>
              <p className="mt-3 font-mono text-xs text-secondary">{benchmark.sizingLabel}</p>
              <div className="mt-2 flex flex-wrap items-baseline gap-3">
                <span className="font-sans text-display-2 tracking-tight text-primary">
                  {benchmark.installBenchmark}
                </span>
                <span className="text-sm font-medium text-secondary">
                  indicative install &amp; config ·{" "}
                  <strong className="text-dutchOrange">{benchmark.supportBenchmark}</strong> support
                </span>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-secondary">
                {benchmark.scopeSummary}
              </p>

              <div className="mt-5 grid gap-2.5 border-t border-hairline pt-4 text-xs sm:grid-cols-2">
                <div className="flex items-start gap-2">
                  <FileCode2 className="mt-0.5 size-4 shrink-0 text-dutchOrange" />
                  <div>
                    <strong className="text-primary">100% MPL-2.0 Open Code</strong>
                    <p className="text-secondary">
                      Zero hidden proprietary code · CycloneDX 1.6 SBOMs
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <Bot className="mt-0.5 size-4 shrink-0 text-dutchOrange" />
                  <div>
                    <strong className="text-primary">Proactive AI Updates</strong>
                    <p className="text-secondary">
                      Dependabot-style CVE checks verified for OT stability
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </EigeniaCard>
        </div>

        {/* All 4 Industry Packs + Sector Benchmarks shown ONLY on the Hub */}
        {showAllSectors ? (
          <div className="grid gap-6 lg:grid-cols-2">
            <EigeniaCard hoverEffect spotlight innerClassName="p-6">
              <div className="relative z-10">
                <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.18em] text-dutchOrange">
                  FOCUSED INDUSTRY PACKS · SMALLER ATTACK SURFACE
                </p>
                <h3 className={`mt-1 ${H2_SUB}`}>
                  Utilities, Manufacturing, Transit &amp; Water.
                </h3>
                <div className="mt-4 grid gap-3 text-xs sm:grid-cols-2">
                  {FOCUSED_INDUSTRY_PACKS.map((p) => (
                    <div
                      key={p.id}
                      className="rounded-xl border border-hairline bg-canvas p-3"
                    >
                      <p className="font-semibold text-primary">{p.name}</p>
                      <p className="mt-0.5 font-mono text-[10.5px] text-dutchOrange">{p.focus}</p>
                      <p className="mt-1 text-secondary">{p.rationale}</p>
                    </div>
                  ))}
                </div>
              </div>
            </EigeniaCard>

            <EigeniaCard hoverEffect spotlight innerClassName="p-6">
              <div className="relative z-10">
                <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.18em] text-dutchOrange">
                  OT &amp; OPERATIONS BENCHMARKS BY SECTOR
                </p>
                <h3 className={`mt-1 ${H2_SUB}`}>
                  Right-sized per facility. Never locked into one fixed tag.
                </h3>
                <div className="mt-4 grid gap-3 text-xs sm:grid-cols-2">
                  {SECTOR_SIZING_BENCHMARKS.map((b) => (
                    <div
                      key={b.slug}
                      className="rounded-xl border border-hairline bg-canvas p-3"
                    >
                      <p className="font-semibold text-primary">{b.sector}</p>
                      <p className="font-mono text-[11px] text-muted">{b.sizing}</p>
                      <p className="mt-1.5 font-mono text-base font-bold text-dutchOrange">
                        {b.installBenchmark}{" "}
                        <span className="text-[11px] font-normal text-secondary">
                          · {b.supportBenchmark}
                        </span>
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </EigeniaCard>
          </div>
        ) : null}

      </div>
    </section>
  );
}
