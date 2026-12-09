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
import { PamEscapeCalculator } from "@/components/solutions/PamEscapeCalculator";
import { DataState } from "@/components/shared/DataState";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useSolutionsQuery } from "@/hooks/useAirlockQueries";
import { solutionArtifactUrl } from "@/lib/api";

const DEMO_SANDBOX_URL =
  process.env.NEXT_PUBLIC_DEMO_SANDBOX_URL || "https://demo.eigenia.nl";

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
                Eigenia Airlock v2.6 — Sovereign Escape from Legacy PAM Lock-In
              </h1>
              <p className="text-xs text-muted">
                Apache-2.0 OT &amp; IT Privileged Access · Right-Click AI Provisioning · Zero ELA Rent
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <a
                href={solutionArtifactUrl("electric-coop", "product-spec.pdf")}
                target="_blank"
                rel="noreferrer"
              >
                <FileText className="size-3.5" data-icon="inline-start" />
                Spec Sheet PDF (v2.6)
              </a>
            </Button>
            <Button asChild variant="outline" size="sm">
              <a
                href={solutionArtifactUrl("electric-coop", "brochure.pdf")}
                target="_blank"
                rel="noreferrer"
              >
                <FileText className="size-3.5" data-icon="inline-start" />
                4-Page Brochure PDF
              </a>
            </Button>
            <Button asChild variant="outline" size="sm">
              <a href={DEMO_SANDBOX_URL} target="_blank" rel="noreferrer">
                <ShieldCheck className="size-3.5" data-icon="inline-start" />
                Launch Interactive Sandbox
              </a>
            </Button>
            <Button asChild size="sm">
              <Link href="/login">Control Plane Console</Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-7xl flex-col gap-6 px-6 py-8">
        <Card className="border-hairline bg-surface">
          <CardContent className="grid gap-6 pt-6 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-7">
              <Badge variant="accent">POST-CONSOLIDATION WEDGE · 2026</Badge>
              <h2 className="text-2xl font-bold tracking-tight">
                Shed $600k–$1.46M Legacy PAMs &amp; Info Asymmetry in 30 Days.
              </h2>
              <p className="text-sm text-secondary">
                Legacy PAM vendors thrived on hidden pricing, multi-tier Windows/SQL bloat, and
                6-month consulting rollouts. Eigenia Airlock publishes transparent math, runs cleanly
                on commodity Linux or Raspberry Pi 5 HA, and protects live OT substations with
                Step-Up Freeze instead of blind connection kills.
              </p>
            </div>
            <div className="space-y-2 rounded-lg border border-hairline bg-subtle p-4 text-xs lg:col-span-5">
              <p className="flex items-center gap-1.5 font-bold text-primary">
                <Sparkles className="size-4 text-dutchOrange" />
                New in v2.6: Right-Click AI Onboarding &amp; 6-Gate Test
              </p>
              <p className="text-muted">
                Right-click any asset on the Access Map (<code>/graph</code>) to model 4-eyes
                approvers, CIDR windows, Ticket Desk links, and OT Soft-Exit rules — provision
                live policies and run a real 6-Gate Verification Certificate in 90 seconds.
              </p>
              <Button asChild size="sm" variant="outline">
                <a href={DEMO_SANDBOX_URL} target="_blank" rel="noreferrer">
                  Try Right-Click Wizard Live
                </a>
              </Button>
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
                    <Badge variant="accent">v{item.version}</Badge>
                    <Badge variant="default">Pack: {item.pack_id}</Badge>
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
                      <span className="text-muted">TAM / SAM</span>
                      <p className="font-mono font-semibold text-primary">
                        {item.tam_summary.tam_usd} / {item.tam_summary.sam_usd}
                      </p>
                    </div>
                    <div className="rounded border border-hairline bg-subtle p-2.5">
                      <span className="text-muted">Pack Coverage</span>
                      <p className="font-mono font-semibold text-primary">
                        {item.asset_count} Assets · {item.zone_count} Zones
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {item.compliance_frameworks.map((fw) => (
                      <Badge key={fw} variant="info">
                        {fw}
                      </Badge>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-2 pt-2">
                    <Button asChild className="flex-1" size="sm">
                      <Link href={`/solutions/${item.slug}`}>
                        <Globe className="size-3.5" data-icon="inline-start" />
                        Open Business Site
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
                        HTML5 Slides
                      </a>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </DataState>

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
    </div>
  );
}
