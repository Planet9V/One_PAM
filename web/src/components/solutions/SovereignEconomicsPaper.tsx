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
import {
  FOCUSED_INDUSTRY_PACKS,
  SECTOR_SIZING_BENCHMARKS,
  SOVEREIGN_DEPLOYMENT_OPTIONS,
} from "@/components/solutions/AirlockSovereigntyShowcase";
import type { SectorBenchmarkSummary } from "@/components/solutions/commercialStoryConfig";

const SIGN_OFF_PERSONAS = [
  {
    role: "Controls & Operations",
    headline: "Live work finishes safely.",
    detail:
      "When a relay or PLC flash runs long, Airlock freezes new risky writes instead of dropping the wire. Existing maintenance keeps running.",
    check: "Re-verify Soft-Exit live in 90s",
  },
  {
    role: "CISO & OT Security",
    headline: "Zero standing access. Full source truth.",
    detail:
      "100% open MPL-2.0 source with zero hidden proprietary agents, published CycloneDX 1.6 SBOMs, and proactive AI-assisted dependency patching.",
    check: "Inspect GitHub + CycloneDX SBOM",
  },
  {
    role: "Finance & General Manager",
    headline: "Escape $618k–$1.46M PANW-CyberArk ELAs.",
    detail:
      "$0 software license forever. Pay strictly for commissioning scoped to your OT & operations-supporting apps plus predictable monthly support.",
    check: "Verify 5-Yr Escape math below",
  },
] as const;

function renderDeployIcon(icon: (typeof SOVEREIGN_DEPLOYMENT_OPTIONS)[number]["icon"]) {
  switch (icon) {
    case "container":
      return <Container className="size-4 text-[#F06418]" />;
    case "cpu":
      return <Cpu className="size-4 text-[#F06418]" />;
    case "server":
      return <Server className="size-4 text-[#F06418]" />;
    case "cloud":
      return <Cloud className="size-4 text-[#F06418]" />;
    case "shield":
      return <ShieldCheck className="size-4 text-[#F06418]" />;
  }
}

/**
 * Elevated obsidian band presenting the 5 sovereign deployments, sector-scoped
 * open-source economics ($0 MPL-2.0 software), and 3 persona sign-offs.
 */
export function SovereignEconomicsPaper({
  benchmark,
  showAllSectors = false,
  bgClass = "bg-[#0C0E12]",
}: {
  benchmark: SectorBenchmarkSummary;
  showAllSectors?: boolean;
  bgClass?: string;
}) {
  const [selectedDeployId, setSelectedDeployId] = useState<string>("pi5_rack_ha");
  const activeDeploy =
    SOVEREIGN_DEPLOYMENT_OPTIONS.find((d) => d.id === selectedDeployId) ??
    SOVEREIGN_DEPLOYMENT_OPTIONS[1];

  return (
    <section
      id="economics"
      className={`border-b border-white/[0.08] ${bgClass} py-24 text-[#F4F5F7]`}
    >
      <div className="mx-auto max-w-7xl space-y-14 px-6">
        {/* Five Sovereign Deployments */}
        <div className="grid items-start gap-8 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-6">
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-[#F06418]">
              WHERE DOES IT RUN? · FIVE SOVEREIGN TOPOLOGIES
            </p>
            <h2 className="font-display text-3xl font-bold leading-[1.08] tracking-[-0.025em] text-[#F4F5F7] sm:text-4xl">
              Your hardware, your cloud, or your own unshared cloud space.
            </h2>
            <p className="text-sm leading-relaxed text-[#A1A7B3]">
              Nothing crosses to a multi-tenant vendor cloud. Run on commodity Linux, dual
              rack-mounted Raspberry Pi 5 blades, enterprise hardware, your own cloud account, or
              an isolated single-tenant cloud never shared with any other organization.
            </p>

            <div className="flex flex-wrap gap-2 pt-2">
              {SOVEREIGN_DEPLOYMENT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSelectedDeployId(opt.id)}
                  className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors duration-200 cursor-pointer ${
                    selectedDeployId === opt.id
                      ? "border-[#F06418] bg-[#E05A10]/15 text-white"
                      : "border-white/[0.1] bg-[#11141A] text-[#A1A7B3] hover:border-white/25 hover:text-white"
                  }`}
                >
                  {renderDeployIcon(opt.icon)}
                  <span>{opt.name}</span>
                  <span className="font-mono text-[10.5px] opacity-80">({opt.costHint})</span>
                </button>
              ))}
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#11141A] p-5">
              <div className="flex items-center justify-between gap-2">
                <strong className="text-sm font-semibold text-[#F4F5F7]">{activeDeploy.name}</strong>
                <span className="rounded-full border border-[#F06418]/35 bg-[#E05A10]/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#F06418]">
                  {activeDeploy.costHint}
                </span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[#A1A7B3]">
                {activeDeploy.summary}
              </p>
            </div>
          </div>

          {/* Sector-Focused Benchmark Card */}
          <div className="rounded-2xl border border-white/[0.08] bg-[#11141A] p-7 lg:col-span-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-[#F06418]">
                <LockOpen className="size-3.5" />
                OPEN-SOURCE SERVICE ECONOMICS · $0 SOFTWARE LICENSE
              </span>
            </div>
            <p className="mt-3 font-mono text-xs text-[#A1A7B3]">{benchmark.sizingLabel}</p>
            <div className="mt-2 flex flex-wrap items-baseline gap-3">
              <span className="font-display text-5xl font-bold tracking-tight text-[#F4F5F7]">
                {benchmark.installBenchmark}
              </span>
              <span className="text-sm font-medium text-[#A1A7B3]">
                indicative install &amp; config ·{" "}
                <strong className="text-[#F06418]">{benchmark.supportBenchmark}</strong> support
              </span>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-[#A1A7B3]">
              {benchmark.scopeSummary}
            </p>

            <div className="mt-5 grid gap-2.5 border-t border-white/[0.08] pt-4 text-xs sm:grid-cols-2">
              <div className="flex items-start gap-2">
                <FileCode2 className="mt-0.5 size-4 shrink-0 text-[#F06418]" />
                <div>
                  <strong className="text-[#F4F5F7]">100% MPL-2.0 Open Code</strong>
                  <p className="text-[#A1A7B3]">
                    Zero hidden proprietary code · CycloneDX 1.6 SBOMs
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <Bot className="mt-0.5 size-4 shrink-0 text-[#F06418]" />
                <div>
                  <strong className="text-[#F4F5F7]">Proactive AI Updates</strong>
                  <p className="text-[#A1A7B3]">
                    Dependabot-style CVE checks verified for OT stability
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* All 4 Industry Packs + Sector Benchmarks shown ONLY on the Hub */}
        {showAllSectors ? (
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-white/[0.08] bg-[#11141A] p-6">
              <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.18em] text-[#F06418]">
                FOCUSED INDUSTRY PACKS · SMALLER ATTACK SURFACE
              </p>
              <h3 className="mt-1 font-display text-2xl font-bold tracking-[-0.02em] text-[#F4F5F7]">
                Utilities, Manufacturing, Transit &amp; Water.
              </h3>
              <div className="mt-4 grid gap-3 text-xs sm:grid-cols-2">
                {FOCUSED_INDUSTRY_PACKS.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-xl border border-white/[0.08] bg-[#0A0C10] p-3"
                  >
                    <p className="font-semibold text-[#F4F5F7]">{p.name}</p>
                    <p className="mt-0.5 font-mono text-[10.5px] text-[#F06418]">{p.focus}</p>
                    <p className="mt-1 text-[#A1A7B3]">{p.rationale}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-white/[0.08] bg-[#11141A] p-6">
              <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.18em] text-[#F06418]">
                OT &amp; OPERATIONS BENCHMARKS BY SECTOR
              </p>
              <h3 className="mt-1 font-display text-2xl font-bold tracking-[-0.02em] text-[#F4F5F7]">
                Right-sized per facility. Never locked into one fixed tag.
              </h3>
              <div className="mt-4 grid gap-3 text-xs sm:grid-cols-2">
                {SECTOR_SIZING_BENCHMARKS.map((b) => (
                  <div
                    key={b.slug}
                    className="rounded-xl border border-white/[0.08] bg-[#0A0C10] p-3"
                  >
                    <p className="font-semibold text-[#F4F5F7]">{b.sector}</p>
                    <p className="font-mono text-[11px] text-[#737A87]">{b.sizing}</p>
                    <p className="mt-1.5 font-mono text-base font-bold text-[#F06418]">
                      {b.installBenchmark}{" "}
                      <span className="text-[11px] font-normal text-[#A1A7B3]">
                        · {b.supportBenchmark}
                      </span>
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}

        {/* Three Persona Sign-Offs */}
        <div>
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-[#F06418]">
            WHO SIGNS OFF?
          </p>
          <h3 className="mt-1.5 font-display text-3xl font-bold tracking-[-0.02em] text-[#F4F5F7]">
            What changes for each person who approves your PAM.
          </h3>
          <div className="mt-6 grid gap-5 md:grid-cols-3">
            {SIGN_OFF_PERSONAS.map((persona) => (
              <div
                key={persona.role}
                className="flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#11141A] p-6"
              >
                <div>
                  <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.16em] text-[#F06418]">
                    {persona.role}
                  </p>
                  <h4 className="mt-2 font-display text-xl font-bold tracking-[-0.02em] text-[#F4F5F7]">
                    {persona.headline}
                  </h4>
                  <p className="mt-2 text-xs leading-relaxed text-[#A1A7B3]">{persona.detail}</p>
                </div>
                <p className="mt-4 border-t border-white/[0.08] pt-3 font-mono text-[11px] text-emerald-400">
                  ✓ {persona.check}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
