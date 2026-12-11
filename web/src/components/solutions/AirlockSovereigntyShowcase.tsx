"use client";

import React from "react";
import {
  ArrowRightLeft,
  Bot,
  CheckCircle2,
  Cloud,
  Container,
  Cpu,
  FileCode2,
  LockOpen,
  Radio,
  Server,
  ShieldCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

/** Path inside Next.js public/ for the Before / Airlock / Airlock + OneWay architecture graphic. */
export const ONEWAY_ARCHITECTURE_IMAGE = "/images/chart-airlock-oneway-bundle.png";

/** Architecture comparison pillars for the Eigenia Airlock + Eigenia OneWay bundle. */
export const ONEWAY_BUNDLE_HIGHLIGHTS = [
  {
    id: "before",
    stage: "BEFORE · LEGACY RISK",
    badgeVariant: "danger" as const,
    title: "24/7 Flat VPNs & Shared Passwords",
    detail:
      "Always-on vendor tunnels expose HMIs, relays, and PLCs to lateral ransomware movement while costing $600k–$1.46M in 5-year PAM rent.",
  },
  {
    id: "airlock",
    stage: "EIGENIA AIRLOCK · EPHEMERAL PAM",
    badgeVariant: "accent" as const,
    title: "90-Second JIT Access When Work Is Needed",
    detail:
      "Zero standing credentials. Time-boxed FIDO2 + 4-eyes approval, Live Glass Soft-Freeze safety, L7 Modbus/DNP3 inspection, and signed .cast/.guac audit logs.",
  },
  {
    id: "oneway",
    stage: "AIRLOCK + EIGENIA ONEWAY · DIODE BUNDLE",
    badgeVariant: "success" as const,
    title: "24/7 Monitoring Without 24/7 Access",
    detail:
      "Eigenia OneWay hardware/software unidirectional data diode streams real-time SCADA, SIEM & historian telemetry outbound continuously with 0% inbound path back into OT.",
  },
] as const;

/** Indicative open-source service & OT/operations sizing benchmarks (software is $0 MPL-2.0). */
export const SECTOR_SIZING_BENCHMARKS = [
  {
    slug: "water-utility",
    sector: "Water & Wastewater Utility",
    sizing: "~10 employees · 5 vendors",
    installBenchmark: "~$6,000",
    supportBenchmark: "From $800 / mo",
    scopeNote: "Scoped to OT treatment SCADA, lift-station RTUs & operations-supporting apps.",
    badgeVariant: "info" as const,
  },
  {
    slug: "electric-coop",
    sector: "Electric Cooperative & Muni",
    sizing: "~20 employees · 10 vendors",
    installBenchmark: "~$10,000",
    supportBenchmark: "From $800 / mo",
    scopeNote: "Scoped to substation EWS, SEL RTACs, relay engineering & operations-supporting apps.",
    badgeVariant: "accent" as const,
  },
  {
    slug: "critical-manufacturing",
    sector: "Critical Manufacturing",
    sizing: "~30 employees · 10 vendors",
    installBenchmark: "~$12,000",
    supportBenchmark: "From $800 / mo",
    scopeNote: "Scoped to plant IDMZ, OEM machine builders, Safety SIS & operations-supporting apps.",
    badgeVariant: "warning" as const,
  },
  {
    slug: "transit-rail",
    sector: "Transit & Rail Depots",
    sizing: "Scoped to wayside & depot OT footprint",
    installBenchmark: "Custom OT scoping",
    supportBenchmark: "From $800 / mo",
    scopeNote: "Scoped to traction power, signaling SCADA, EV bus chargers & operations-supporting apps.",
    badgeVariant: "success" as const,
  },
] as const;

/** Five sovereign deployment topologies supported by Eigenia Airlock. */
export const SOVEREIGN_DEPLOYMENT_OPTIONS = [
  {
    id: "docker",
    name: "Docker Compose",
    costHint: "$0 hardware",
    summary: "Drop onto any existing Linux host or VM in under 15 minutes with reproducible containers.",
    icon: "container" as const,
  },
  {
    id: "pi5_rack_ha",
    name: "2× Raspberry Pi 5 Rack HA",
    costHint: "~$1,000 total",
    summary: "Redundant dual rack-mounted ARM64 appliance pair with <30s automatic failover.",
    icon: "cpu" as const,
  },
  {
    id: "redundant_server",
    name: "Redundant Server Hardware",
    costHint: "$7,000+",
    summary: "Dual-node rugged enterprise rack servers pre-commissioned for air-gapped or plant cores.",
    icon: "server" as const,
  },
  {
    id: "customer_cloud",
    name: "Your Own Cloud Tenant",
    costHint: "$0 hardware cost",
    summary: "Deploy via Kubernetes Helm or Terraform inside your sovereign Azure, AWS, or GCP account.",
    icon: "cloud" as const,
  },
  {
    id: "dedicated_cloud",
    name: "Dedicated Single-Tenant Cloud",
    costHint: "Never shared",
    summary: "Isolated private cloud space dedicated exclusively to your organization with zero multi-tenant sharing.",
    icon: "shield" as const,
  },
] as const;

/** Purpose-built industry packs that cut attack surface and remove unnecessary UI bloat. */
export const FOCUSED_INDUSTRY_PACKS = [
  {
    id: "utilities",
    name: "Utilities Pack",
    focus: "NERC CIP · SEL RTAC · DNP3 · IEC 61850 · Fleet Ops",
    rationale: "Strips away enterprise bloat so substation engineers see only grid-safe controls.",
  },
  {
    id: "manufacturing",
    name: "Manufacturing Pack",
    focus: "IEC 62443 · NIS2 · Purdue L1–L4 · Safety SIS Locks",
    rationale: "Exposes only OEM cell workflows and SFTP firmware CDR, shrinking the exposed surface.",
  },
  {
    id: "transit",
    name: "Transit Pack",
    focus: "Wayside Signaling · Traction Power · EV Depot Telemetry",
    rationale: "Locks remote vendor troubleshooting to active maintenance windows per depot zone.",
  },
  {
    id: "water",
    name: "Water Pack",
    focus: "AWIA §1433 · EPA CYB-4 · Chemical Dosing 4-Eyes",
    rationale: "Highlights treatment plant HMIs, cellular lift-station RTUs, and read-only LIMS SQL.",
  },
] as const;

/** Transparency, licensing, and supply-chain assurance commitments under MPL-2.0. */
export const TRANSPARENCY_PILLARS = [
  {
    id: "zero_hidden_code",
    title: "100% Open MPL-2.0 — Zero Hidden Proprietary Code",
    detail:
      "Every gateway, policy engine, and UI view ships in the public repository with full source inspection and attribution via LICENSE, NOTICE, and TRADEMARKS.md.",
  },
  {
    id: "sbom",
    title: "Published CycloneDX 1.6 SBOMs",
    detail:
      "Every release ships signed CycloneDX SBOM manifests covering Python, Node, and container layers with automated license verification.",
  },
  {
    id: "ai_updates",
    title: "Proactive AI-Assisted Dependency Updates",
    detail:
      "Continuous Dependabot-style dependency tracking paired with AI-assisted compatibility verification keeps CVEs patched rapidly without breaking OT stability.",
  },
] as const;

function renderDeploymentIcon(icon: (typeof SOVEREIGN_DEPLOYMENT_OPTIONS)[number]["icon"]) {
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
 * Renders the Eigenia Airlock + Eigenia OneWay unidirectional data diode bundle card
 * alongside the Before / Airlock / Airlock + OneWay architectural comparison graphic.
 */
export function OneWayDiodeBundleSection() {
  return (
    <Card className="border-hairline bg-surface">
      <CardHeader className="border-b border-hairline pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Badge variant="success">24/7 MONITORING WITHOUT 24/7 ACCESS</Badge>
          <Badge variant="accent">AIRLOCK + EIGENIA ONEWAY BUNDLE</Badge>
        </div>
        <CardTitle className="flex items-center gap-2 pt-1 text-lg">
          <Radio className="size-5 text-dutchOrange" />
          Eigenia Airlock + Eigenia OneWay Unidirectional Data Diode
        </CardTitle>
        <p className="text-xs text-secondary">
          Operations teams need continuous 24/7 observability—not 24/7 remote login access into live
          PLCs and HMIs. Pair ephemeral Airlock PAM sessions with{" "}
          <strong className="text-primary">Eigenia OneWay</strong> outbound telemetry feeds so SOCs,
          historians, and Fleet dashboards stream live with zero return path into OT.
        </p>
      </CardHeader>
      <CardContent className="grid items-center gap-6 pt-5 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <div className="overflow-hidden rounded-lg border border-hairline bg-canvas p-2">
            <img
              src={ONEWAY_ARCHITECTURE_IMAGE}
              alt="Before, Eigenia Airlock, and Airlock + Eigenia OneWay Unidirectional Data Diode Architecture"
              className="h-auto w-full rounded"
            />
          </div>
        </div>
        <div className="flex flex-col gap-3 lg:col-span-5">
          {ONEWAY_BUNDLE_HIGHLIGHTS.map((item) => (
            <div
              key={item.id}
              className="rounded-lg border border-hairline bg-subtle p-3.5 text-xs"
            >
              <Badge variant={item.badgeVariant}>{item.stage}</Badge>
              <p className="mt-2 font-bold text-primary">{item.title}</p>
              <p className="mt-1 text-muted">{item.detail}</p>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * Renders transparent MPL-2.0 open-source service pricing (never selling software licenses)
 * and indicative installation sizing benchmarks scoped to OT and operations-supporting apps.
 */
export function SectorSizingBenchmarksSection() {
  return (
    <Card className="border-hairline bg-surface">
      <CardHeader className="border-b border-hairline pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Badge variant="accent">OPEN-SOURCE SERVICE ECONOMICS · $0 SOFTWARE LICENSE</Badge>
          <Badge variant="info">SCOPED TO OT &amp; OPERATIONS APPS</Badge>
        </div>
        <CardTitle className="flex items-center gap-2 pt-1 text-lg">
          <LockOpen className="size-5 text-dutchOrange" />
          We Don&apos;t Sell Software Licenses — Only Commissioning, Integration &amp; Support
        </CardTitle>
        <p className="text-xs text-secondary">
          Eigenia Airlock is <strong className="text-primary">100% free MPL-2.0 open-source software</strong>.
          Every deployment is scoped to your real OT environment and applications supporting operations—never
          locked into a rigid one-size price tag. Use these indicative install &amp; ongoing support
          benchmarks (starting around <strong className="text-primary">$800/mo</strong>) to model your budget:
        </p>
      </CardHeader>
      <CardContent className="grid gap-4 pt-5 md:grid-cols-2 lg:grid-cols-4 text-xs">
        {SECTOR_SIZING_BENCHMARKS.map((item) => (
          <div
            key={item.slug}
            className="flex flex-col justify-between rounded-lg border border-hairline bg-subtle p-4"
          >
            <div className="space-y-2">
              <Badge variant={item.badgeVariant}>{item.sizing}</Badge>
              <h3 className="text-sm font-bold text-primary">{item.sector}</h3>
              <p className="font-mono text-xl font-bold text-dutchOrange">
                {item.installBenchmark}
                <span className="ml-1 text-[11px] font-normal text-muted">install &amp; config</span>
              </p>
              <p className="font-mono text-xs font-semibold text-primary">
                {item.supportBenchmark}{" "}
                <span className="font-normal text-muted">ongoing support</span>
              </p>
            </div>
            <p className="mt-3 border-t border-hairline pt-2.5 text-[11px] text-muted">
              {item.scopeNote}
            </p>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

/**
 * Renders the 5 sovereign deployment options, the 4 focused industry packs
 * (Utilities, Manufacturing, Transit, Water), and the full MPL-2.0 code transparency guarantees.
 */
export function SovereignDeploymentAndPacksSection() {
  return (
    <div className="flex flex-col gap-6">
      <Card className="border-hairline bg-surface">
        <CardHeader className="border-b border-hairline pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge variant="info">FIVE SOVEREIGN DEPLOYMENT TOPOLOGIES</Badge>
            <Badge variant="success">HARDWARE, DOCKER OR ISOLATED CLOUD</Badge>
          </div>
          <CardTitle className="flex items-center gap-2 pt-1 text-lg">
            <Server className="size-5 text-dutchOrange" />
            Deploy Where Your Security Boundary Demands — Never Multi-Tenant
          </CardTitle>
          <p className="text-xs text-secondary">
            Choose pure Docker containers, ~$1,000 rack-mounted redundant Raspberry Pi 5 HA,
            $7,000+ redundant server hardware, $0-hardware deployment inside your own cloud tenant,
            or a dedicated cloud space reserved exclusively for your organization.
          </p>
        </CardHeader>
        <CardContent className="grid gap-3 pt-5 sm:grid-cols-2 lg:grid-cols-5 text-xs">
          {SOVEREIGN_DEPLOYMENT_OPTIONS.map((opt) => (
            <div
              key={opt.id}
              className="flex flex-col gap-2 rounded-lg border border-hairline bg-subtle p-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                {renderDeploymentIcon(opt.icon)}
                <Badge variant="default">{opt.costHint}</Badge>
              </div>
              <p className="font-bold text-primary">{opt.name}</p>
              <p className="text-muted">{opt.summary}</p>
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="border-hairline bg-surface lg:col-span-7">
          <CardHeader className="border-b border-hairline pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge variant="accent">SMALLER ATTACK SURFACE · ZERO BLOAT</Badge>
            </div>
            <CardTitle className="flex items-center gap-2 pt-1 text-base">
              <ArrowRightLeft className="size-4 text-dutchOrange" />
              Focused Industry Packs: Utilities, Manufacturing, Transit &amp; Water
            </CardTitle>
            <p className="text-xs text-secondary">
              Instead of cluttering operators with unused generic enterprise knobs, each focused
              pack activates only the protocols, guardrails, and views your plant actually uses.
            </p>
          </CardHeader>
          <CardContent className="grid gap-3 pt-4 sm:grid-cols-2 text-xs">
            {FOCUSED_INDUSTRY_PACKS.map((pack) => (
              <div key={pack.id} className="rounded-lg border border-hairline bg-subtle p-3">
                <p className="font-bold text-primary">{pack.name}</p>
                <p className="mt-0.5 font-mono text-[11px] text-dutchOrange">{pack.focus}</p>
                <p className="mt-1.5 text-muted">{pack.rationale}</p>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="border-hairline bg-surface lg:col-span-5">
          <CardHeader className="border-b border-hairline pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge variant="success">MPL-2.0 · FULL CODE TRANSPARENCY</Badge>
            </div>
            <CardTitle className="flex items-center gap-2 pt-1 text-base">
              <FileCode2 className="size-4 text-dutchOrange" />
              Zero Hidden Code · SBOMs · AI Dependency Updates
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 pt-4 text-xs">
            {TRANSPARENCY_PILLARS.map((pillar, idx) => (
              <div
                key={pillar.id}
                className="flex items-start gap-2.5 rounded-lg border border-hairline bg-subtle p-3"
              >
                {idx === 2 ? (
                  <Bot className="mt-0.5 size-4 shrink-0 text-dutchOrange" />
                ) : (
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-dutchOrange" />
                )}
                <div>
                  <p className="font-bold text-primary">{pillar.title}</p>
                  <p className="mt-1 text-muted">{pillar.detail}</p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
