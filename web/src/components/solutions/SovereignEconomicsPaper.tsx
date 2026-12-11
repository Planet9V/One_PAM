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
      return <Container className="size-4 text-[#c64405]" />;
    case "cpu":
      return <Cpu className="size-4 text-[#c64405]" />;
    case "server":
      return <Server className="size-4 text-[#c64405]" />;
    case "cloud":
      return <Cloud className="size-4 text-[#c64405]" />;
    case "shield":
      return <ShieldCheck className="size-4 text-[#c64405]" />;
  }
}

/**
 * Soft sand (#F2EDE4) editorial chapter presenting the 5 sovereign deployments,
 * sector-scoped open-source economics ($0 MPL-2.0 software), and 3 persona sign-offs.
 */
export function SovereignEconomicsPaper({
  benchmark,
  showAllSectors = false,
}: {
  benchmark: SectorBenchmarkSummary;
  showAllSectors?: boolean;
}) {
  const [selectedDeployId, setSelectedDeployId] = useState<string>("pi5_rack_ha");
  const activeDeploy =
    SOVEREIGN_DEPLOYMENT_OPTIONS.find((d) => d.id === selectedDeployId) ??
    SOVEREIGN_DEPLOYMENT_OPTIONS[1];

  return (
    <section
      id="economics"
      className="border-b border-[#e4ddd2] bg-[#f2ede4] py-20 text-[#181614]"
    >
      <div className="mx-auto max-w-6xl space-y-14 px-6">
        {/* Five Sovereign Deployments */}
        <div className="grid items-start gap-8 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-6">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[#c64405]">
              WHERE DOES IT RUN? · FIVE SOVEREIGN TOPOLOGIES
            </p>
            <h2 className="font-serif text-4xl font-normal leading-[1.06] tracking-tight text-[#141210]">
              Your hardware, your cloud, or your own unshared cloud space.
            </h2>
            <p className="text-sm leading-relaxed text-[#524d47]">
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
                  className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                    selectedDeployId === opt.id
                      ? "border-[#c64405] bg-[#141210] text-white"
                      : "border-[#d8d1c6] bg-white text-[#181614] hover:border-[#141210]"
                  }`}
                >
                  {renderDeployIcon(opt.icon)}
                  <span>{opt.name}</span>
                  <span className="font-mono text-[10.5px] opacity-80">({opt.costHint})</span>
                </button>
              ))}
            </div>

            <div className="rounded-xl border border-[#e4ddd2] bg-white p-5">
              <div className="flex items-center justify-between gap-2">
                <strong className="text-sm text-[#141210]">{activeDeploy.name}</strong>
                <span className="rounded-full bg-[#fbeee6] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#c64405]">
                  {activeDeploy.costHint}
                </span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[#524d47]">
                {activeDeploy.summary}
              </p>
            </div>
          </div>

          {/* Sector-Focused Benchmark Card */}
          <div className="rounded-2xl border border-[#e4ddd2] bg-white p-7 shadow-sm lg:col-span-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-[#c64405]">
                <LockOpen className="size-3.5" />
                OPEN-SOURCE SERVICE ECONOMICS · $0 SOFTWARE LICENSE
              </span>
            </div>
            <p className="mt-3 font-mono text-xs text-[#524d47]">{benchmark.sizingLabel}</p>
            <div className="mt-2 flex flex-wrap items-baseline gap-3">
              <span className="font-serif text-5xl text-[#141210]">
                {benchmark.installBenchmark}
              </span>
              <span className="text-sm font-medium text-[#524d47]">
                indicative install &amp; config ·{" "}
                <strong className="text-[#c64405]">{benchmark.supportBenchmark}</strong> support
              </span>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-[#524d47]">
              {benchmark.scopeSummary}
            </p>

            <div className="mt-5 grid gap-2.5 border-t border-[#ece7de] pt-4 sm:grid-cols-2 text-xs">
              <div className="flex items-start gap-2">
                <FileCode2 className="mt-0.5 size-4 shrink-0 text-[#c64405]" />
                <div>
                  <strong className="text-[#141210]">100% MPL-2.0 Open Code</strong>
                  <p className="text-[#524d47]">
                    Zero hidden proprietary code · CycloneDX 1.6 SBOMs
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <Bot className="mt-0.5 size-4 shrink-0 text-[#c64405]" />
                <div>
                  <strong className="text-[#141210]">Proactive AI Updates</strong>
                  <p className="text-[#524d47]">
                    Dependabot-style CVE checks verified for OT stability
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* All 4 Industry Packs + Sector Benchmarks shown ONLY on the Hub (airlock.eigenia.nl) */}
        {showAllSectors ? (
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-[#e4ddd2] bg-white p-6">
              <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.18em] text-[#c64405]">
                FOCUSED INDUSTRY PACKS · SMALLER ATTACK SURFACE
              </p>
              <h3 className="mt-1 font-serif text-2xl text-[#141210]">
                Utilities, Manufacturing, Transit &amp; Water.
              </h3>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 text-xs">
                {FOCUSED_INDUSTRY_PACKS.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-xl border border-[#ece7de] bg-[#faf8f5] p-3"
                  >
                    <p className="font-bold text-[#141210]">{p.name}</p>
                    <p className="mt-0.5 font-mono text-[10.5px] text-[#c64405]">{p.focus}</p>
                    <p className="mt-1 text-[#524d47]">{p.rationale}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-[#e4ddd2] bg-white p-6">
              <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.18em] text-[#c64405]">
                OT &amp; OPERATIONS BENCHMARKS BY SECTOR
              </p>
              <h3 className="mt-1 font-serif text-2xl text-[#141210]">
                Right-sized per facility. Never locked into one fixed tag.
              </h3>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 text-xs">
                {SECTOR_SIZING_BENCHMARKS.map((b) => (
                  <div
                    key={b.slug}
                    className="rounded-xl border border-[#ece7de] bg-[#faf8f5] p-3"
                  >
                    <p className="font-bold text-[#141210]">{b.sector}</p>
                    <p className="font-mono text-[11px] text-[#524d47]">{b.sizing}</p>
                    <p className="mt-1.5 font-mono text-base font-bold text-[#c64405]">
                      {b.installBenchmark}{" "}
                      <span className="text-[11px] font-normal text-[#524d47]">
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
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[#c64405]">
            WHO SIGNS OFF?
          </p>
          <h3 className="mt-1.5 font-serif text-3xl text-[#141210]">
            What changes for each person who approves your PAM.
          </h3>
          <div className="mt-6 grid gap-5 md:grid-cols-3">
            {SIGN_OFF_PERSONAS.map((persona) => (
              <div
                key={persona.role}
                className="flex flex-col justify-between rounded-2xl border border-[#e4ddd2] bg-white p-6"
              >
                <div>
                  <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.16em] text-[#c64405]">
                    {persona.role}
                  </p>
                  <h4 className="mt-2 font-serif text-2xl text-[#141210]">{persona.headline}</h4>
                  <p className="mt-2 text-xs leading-relaxed text-[#524d47]">{persona.detail}</p>
                </div>
                <p className="mt-4 border-t border-[#ece7de] pt-3 font-mono text-[11px] text-[#141210]">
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
