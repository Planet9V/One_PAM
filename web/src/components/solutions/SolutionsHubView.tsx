"use client";

import React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Building2,
  FileText,
  Globe,
  Layers,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import {
  AirlockCommercialFooter,
  AirlockHeroVisual,
  CommercialThemeToggle,
} from "@/components/solutions/AirlockCommercialChrome";
import {
  OneWayDiodeBundleSection,
  SectorSizingBenchmarksSection,
  SovereignDeploymentAndPacksSection,
} from "@/components/solutions/AirlockSovereigntyShowcase";
import { PamEscapeCalculator } from "@/components/solutions/PamEscapeCalculator";
import { DataState } from "@/components/shared/DataState";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useSolutionsQuery } from "@/hooks/useAirlockQueries";
import { solutionArtifactUrl } from "@/lib/api";

const DEMO_SANDBOX_URL =
  process.env.NEXT_PUBLIC_DEMO_SANDBOX_URL || "https://demo.eigenia.nl";

const FRAMEWORK_LABELS: Record<string, string> = {
  NERC_CIP: "NERC CIP",
  IEC62443: "IEC 62443",
  AWIA_EPA: "AWIA / EPA",
};

export function SolutionsHubView() {
  const solutionsQuery = useSolutionsQuery();
  const solutions = solutionsQuery.data ?? [];

  return (
    <div className="min-h-screen bg-canvas text-primary">
      <header className="border-b border-hairline bg-surface">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="size-5 text-dutchOrange" />
            <div>
              <h1 className="text-base font-bold tracking-tight">
                Eigenia Airlock v2.6 — Sovereign OT &amp; IT Privileged Access
              </h1>
              <p className="text-xs text-muted">
                MPL-2.0 Zero Standing Creds · Right-Click AI Provisioning · Zero ELA Rent
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <CommercialThemeToggle />
            <Button asChild variant="outline" size="sm">
              <a
                href={solutionArtifactUrl("electric-coop", "product-spec.pdf")}
                target="_blank"
                rel="noreferrer"
              >
                <FileText className="size-3.5" data-icon="inline-start" />
                Spec Sheet PDF
              </a>
            </Button>
            <Button asChild variant="outline" size="sm">
              <a
                href={solutionArtifactUrl("electric-coop", "brochure.pdf")}
                target="_blank"
                rel="noreferrer"
              >
                <FileText className="size-3.5" data-icon="inline-start" />
                Brochure PDF
              </a>
            </Button>
            <Button asChild size="sm">
              <a href={`${DEMO_SANDBOX_URL}/graph`} target="_blank" rel="noreferrer">
                <ShieldCheck className="size-3.5" data-icon="inline-start" />
                Launch Live Demo (/graph)
              </a>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/login">Operator Sign In</Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-7xl flex-col gap-6 px-6 py-8">
        <Card className="border-hairline bg-surface">
          <CardContent className="grid items-center gap-6 pt-6 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-6">
              <Badge variant="accent">MPL-2.0 100% OPEN-SOURCE OT/IT PAM · v2.6</Badge>
              <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
                Shed $600k–$1.46M Legacy PAM Rent &amp; Consulting Bloat in 30 Days.
              </h2>
              <p className="text-sm text-secondary">
                100% transparent MPL-2.0 software ($0 license—we only sell installation,
                configuration &amp; support). Purpose-built packs for Utilities, Manufacturing,
                Transit &amp; Water deploy in under 15 minutes across Docker, ~$1K dual Raspberry Pi 5
                rack HA, redundant hardware, or dedicated single-tenant cloud, and pair with{" "}
                <strong className="text-primary">Eigenia OneWay</strong> for 24/7 outbound telemetry
                without 24/7 inbound access.
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button asChild size="sm">
                  <a href={`${DEMO_SANDBOX_URL}/graph`} target="_blank" rel="noreferrer">
                    <Sparkles className="size-3.5" data-icon="inline-start" />
                    Try Right-Click AI Wizard Live
                  </a>
                </Button>
                <Badge variant="success">6-Gate Live Readiness Cert</Badge>
              </div>
            </div>
            <div className="lg:col-span-6">
              <AirlockHeroVisual />
            </div>
          </CardContent>
        </Card>

        <DataState
          isLoading={solutionsQuery.isLoading}
          error={solutionsQuery.error}
          isEmpty={solutions.length === 0}
          emptyLabel="No Airlock business variations returned from backend."
          onRetry={() => solutionsQuery.refetch()}
        >
          <div className="grid gap-5 md:grid-cols-3">
            {solutions.map((item) => (
              <Card key={item.slug} className="flex flex-col justify-between border-hairline bg-surface">
                <CardHeader className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="accent">v2.6 Sovereign</Badge>
                    <Badge variant="success">Zero Standing Creds</Badge>
                  </div>
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <Building2 className="size-4 text-dutchOrange" />
                    {item.brand_name}
                  </CardTitle>
                  <p className="text-xs font-semibold text-secondary">{item.vertical_title}</p>
                  <p className="text-xs text-muted">{item.tagline}</p>
                </CardHeader>
                <CardContent className="flex flex-col gap-4 text-xs">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded border border-hairline bg-subtle p-2.5">
                      <span className="text-muted">Deploy Speed</span>
                      <p className="font-mono font-semibold text-primary">&lt; 15 min · 90s AI</p>
                    </div>
                    <div className="rounded border border-hairline bg-subtle p-2.5">
                      <span className="text-muted">Pre-Wired Scope</span>
                      <p className="font-mono font-semibold text-primary">
                        {item.asset_count} Assets · {item.zone_count} Zones
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {item.compliance_frameworks.map((fw) => (
                      <Badge key={fw} variant="info">
                        {FRAMEWORK_LABELS[fw] ?? fw}
                      </Badge>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-2 pt-2">
                    <Button asChild className="flex-1" size="sm">
                      <Link href={`/solutions/${item.slug}`}>
                        <Globe className="size-3.5" data-icon="inline-start" />
                        Explore {item.brand_name.replace(/^Eigenia\s+/i, "")}
                        <ArrowRight className="size-3.5" data-icon="inline-end" />
                      </Link>
                    </Button>
                    <Button asChild variant="outline" size="sm">
                      <a
                        href={solutionArtifactUrl(item.slug, "slides.html")}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <Layers className="size-3.5" data-icon="inline-start" />
                        Deck
                      </a>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </DataState>

        <OneWayDiodeBundleSection />

        <SectorSizingBenchmarksSection />

        <SovereignDeploymentAndPacksSection />

        <PamEscapeCalculator />

        <Card className="border-hairline bg-surface">
          <CardHeader>
            <CardTitle className="text-base">
              3-Step Playbook: Shed Legacy PAM Lock-In Without Disrupting Operations
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-3 text-xs">
            <div className="rounded border border-hairline bg-subtle p-3.5">
              <Badge variant="info">DAY 1</Badge>
              <p className="mt-2 font-bold text-primary">10-Minute Passive Sync</p>
              <p className="mt-1 text-muted">
                Import your existing OT/IT inventory read-only from Claroty, Dragos, Nozomi, NetBox,
                or ServiceNow with zero active scanning.
              </p>
            </div>
            <div className="rounded border border-hairline bg-subtle p-3.5">
              <Badge variant="accent">DAYS 2–14</Badge>
              <p className="mt-2 font-bold text-primary">Right-Click Provision &amp; Shadow Pilot</p>
              <p className="mt-1 text-muted">
                Right-click critical HMIs &amp; RTACs on the Access Map to configure 4-eyes JIT,
                prove the 6 live gates, and run Airlock beside your old PAM/VPN.
              </p>
            </div>
            <div className="rounded border border-hairline bg-subtle p-3.5">
              <Badge variant="success">DAYS 15–30</Badge>
              <p className="mt-2 font-bold text-primary">Soft-Exit Drill &amp; Cancel Old ELA</p>
              <p className="mt-1 text-muted">
                Verify WAN-down break-glass &amp; zero-drop Step-Up Freeze with controls engineers,
                hand the 5-year savings sheet to your CFO, and exit legacy renewals cleanly.
              </p>
            </div>
          </CardContent>
        </Card>
      </main>
      <AirlockCommercialFooter />
    </div>
  );
}
