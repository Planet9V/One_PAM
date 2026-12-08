"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, Building2, FileText, Globe, Layers, ShieldCheck } from "lucide-react";
import { DataState } from "@/components/shared/DataState";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useSolutionsQuery } from "@/hooks/useAirlockQueries";
import { solutionArtifactUrl } from "@/lib/api";

const DEMO_SANDBOX_URL =
  process.env.NEXT_PUBLIC_DEMO_SANDBOX_URL || "https://airlock-demo-production.up.railway.app";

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
                Eigenia Airlock v2.4 — Vertical Business Sites &amp; Launch Kits
              </h1>
              <p className="text-xs text-muted">
                Backend-supported vertical sites, pitch decks, HTML5 slides, and TAM/SAM/SOM collateral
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
                Spec Sheet PDF (v2.4)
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
      </main>
    </div>
  );
}
