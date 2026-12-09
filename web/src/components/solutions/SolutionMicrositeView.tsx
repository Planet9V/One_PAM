"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Layers,
  Send,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { PamEscapeCalculator } from "@/components/solutions/PamEscapeCalculator";
import { DataState } from "@/components/shared/DataState";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  useSolutionDetailQuery,
  useSubmitSolutionLeadMutation,
} from "@/hooks/useAirlockQueries";
import { solutionArtifactUrl, type SolutionDetailItem } from "@/lib/api";

const DEMO_SANDBOX_URL =
  process.env.NEXT_PUBLIC_DEMO_SANDBOX_URL || "https://demo.eigenia.nl";

export function SolutionMicrositeView({
  slug,
  initialData = null,
}: {
  slug: string;
  initialData?: SolutionDetailItem | null;
}) {
  const detailQuery = useSolutionDetailQuery(slug, initialData);
  const submitLead = useSubmitSolutionLeadMutation(slug);
  const pilotFormRef = useRef<HTMLDivElement | null>(null);

  const [organization, setOrganization] = useState("");
  const [contactName, setContactName] = useState("");
  const [email, setEmail] = useState("");
  const [roleTitle, setRoleTitle] = useState("");
  const [siteCount, setSiteCount] = useState("1");
  const [notes, setNotes] = useState("");
  const [leadNotice, setLeadNotice] = useState("");
  const [leadError, setLeadError] = useState("");

  const detail = detailQuery.data;

  async function handleSubmitLead(e: React.FormEvent) {
    e.preventDefault();
    setLeadNotice("");
    setLeadError("");
    try {
      const created = await submitLead.mutateAsync({
        organization: organization.trim(),
        contact_name: contactName.trim(),
        email: email.trim(),
        role_title: roleTitle.trim() || detail?.buyer_persona || "OT Security Lead",
        site_count: Math.max(1, Number(siteCount) || 1),
        notes: notes.trim(),
      });
      setLeadNotice(
        `Pilot evaluation registered (ID: ${created.id}) for ${created.organization}.`
      );
      setOrganization("");
      setContactName("");
      setEmail("");
      setNotes("");
    } catch (err) {
      setLeadError(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <div className="min-h-screen bg-canvas text-primary">
      <header className="border-b border-hairline bg-surface">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-6 py-4">
          <div className="flex items-center gap-3">
            <Button asChild variant="outline" size="sm">
              <Link href="/solutions">
                <ArrowLeft className="size-3.5" data-icon="inline-start" />
                All Business Sites
              </Link>
            </Button>
            <div>
              <h1 className="text-base font-bold">{detail?.brand_name ?? slug}</h1>
              <p className="text-xs text-muted">{detail?.vertical_title ?? "Loading vertical..."}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <a href={DEMO_SANDBOX_URL} target="_blank" rel="noreferrer">
                <ShieldCheck className="size-3.5" data-icon="inline-start" />
                Launch Interactive Sandbox
              </a>
            </Button>
            <Button asChild variant="outline" size="sm">
              <a href={solutionArtifactUrl(slug, "slides.html")} target="_blank" rel="noreferrer">
                <Layers className="size-3.5" data-icon="inline-start" />
                Interactive Slides
              </a>
            </Button>
            <Button asChild size="sm">
              <a href={solutionArtifactUrl(slug, "pitch-deck.pptx")}>
                <Download className="size-3.5" data-icon="inline-start" />
                Download PPTX Pitch
              </a>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-7xl flex-col gap-6 px-6 py-8">
        <DataState
          isLoading={detailQuery.isLoading}
          error={detailQuery.error}
          isEmpty={!detail}
          emptyLabel={`Solution variation '${slug}' unavailable.`}
          onRetry={() => detailQuery.refetch()}
        >
          {detail && (
            <>
              <Card className="border-hairline bg-surface">
                <CardContent className="flex flex-col gap-4 pt-6">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="accent">Eigenia Airlock v{detail.version}</Badge>
                    <Badge variant="info">Pack: {detail.pack_id}</Badge>
                    <Badge variant="default">Buyer: {detail.buyer_persona}</Badge>
                    <Badge variant="danger">No PANW / CyberArk ELA Lock-In</Badge>
                  </div>
                  <h2 className="text-2xl font-bold tracking-tight">{detail.tagline}</h2>
                  <p className="max-w-4xl text-sm text-secondary">{detail.problem_statement}</p>
                  <div className="flex items-start gap-2.5 rounded-md border border-dutchOrange/30 bg-subtle p-3 text-xs">
                    <Sparkles className="mt-0.5 size-4 shrink-0 text-dutchOrange" />
                    <div>
                      <span className="font-bold text-primary">
                        90-Second Onboarding vs. 6-Month Consulting Rollouts:
                      </span>{" "}
                      <span className="text-secondary">
                        Right-click any Substation HMI, PLC, or Historian on Airlock&apos;s Access Map
                        to model 4-eyes approvers, OT Soft-Exit rules, and prove all 6 live gates
                        before cutover.
                      </span>
                    </div>
                  </div>
                  <div className="grid gap-3 pt-2 md:grid-cols-4 text-xs">
                    <div className="rounded border border-hairline bg-subtle p-3">
                      <span className="text-muted">Bottom-Up TAM</span>
                      <p className="mt-1 font-mono text-base font-bold text-primary">
                        {detail.tam_summary.tam_usd}
                      </p>
                    </div>
                    <div className="rounded border border-hairline bg-subtle p-3">
                      <span className="text-muted">Serviceable SAM</span>
                      <p className="mt-1 font-mono text-base font-bold text-primary">
                        {detail.tam_summary.sam_usd}
                      </p>
                    </div>
                    <div className="rounded border border-hairline bg-subtle p-3">
                      <span className="text-muted">SOM (Year 3 → Year 5)</span>
                      <p className="mt-1 font-mono text-base font-bold text-primary">
                        {detail.tam_summary.som_y3_usd} → {detail.tam_summary.som_y5_usd}
                      </p>
                    </div>
                    <div className="rounded border border-hairline bg-subtle p-3">
                      <span className="text-muted">Live Pack Scope</span>
                      <p className="mt-1 font-mono text-base font-bold text-primary">
                        {detail.asset_count} Assets / {detail.zone_count} Zones
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <div className="grid gap-4 md:grid-cols-2">
                {detail.solution_pillars.map((p) => (
                  <Card key={p.title} className="border-hairline bg-surface">
                    <CardHeader className="pb-2">
                      <CardTitle className="flex items-center gap-2 text-sm">
                        <ShieldCheck className="size-4 text-dutchOrange" />
                        {p.title}
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="text-xs text-muted">{p.detail}</CardContent>
                  </Card>
                ))}
              </div>

              <Card className="border-hairline bg-surface">
                <CardHeader>
                  <CardTitle className="text-sm">
                    Backend-Synced Sector Pack Targets &amp; Compliance Controls
                  </CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col gap-4 text-xs">
                  <div className="grid gap-2 md:grid-cols-2">
                    {detail.pack_assets.map((asset) => (
                      <div
                        key={String(asset.id)}
                        className="flex items-center justify-between gap-2 rounded border border-hairline bg-subtle p-2.5"
                      >
                        <div>
                          <p className="font-semibold text-primary">{String(asset.name)}</p>
                          <p className="font-mono text-[11px] text-muted">
                            {String(asset.zone)} · {String(asset.platform)}
                          </p>
                        </div>
                        <Badge variant={asset.read_only ? "warning" : "success"}>
                          {asset.read_only ? "SIS Read-Only" : `Crit ${String(asset.criticality)}`}
                        </Badge>
                      </div>
                    ))}
                  </div>
                  <div className="grid gap-2 md:grid-cols-3">
                    {detail.compliance_controls.map((ctrl) => (
                      <div
                        key={String(ctrl.control_id)}
                        className="rounded border border-hairline bg-subtle p-2.5"
                      >
                        <Badge variant="info">
                          {String(ctrl.framework)} · {String(ctrl.control_id)}
                        </Badge>
                        <p className="mt-1 font-medium text-primary">{String(ctrl.title)}</p>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>

              <div className="grid gap-4 md:grid-cols-3">
                {detail.pricing_tiers.map((tier) => (
                  <Card key={tier.name} className="border-hairline bg-surface">
                    <CardHeader className="pb-2">
                      <Badge variant="accent" className="w-fit">
                        {tier.setup_fee_usd}
                      </Badge>
                      <CardTitle className="pt-1 text-base">{tier.name}</CardTitle>
                      <p className="font-mono text-lg font-bold text-dutchOrange">
                        {tier.monthly_fee_usd}
                      </p>
                      <p className="text-xs text-muted">{tier.scope}</p>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-1.5 text-xs">
                      {tier.highlights.map((h) => (
                        <div key={h} className="flex items-start gap-1.5">
                          <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-dutchOrange" />
                          <span>{h}</span>
                        </div>
                      ))}
                    </CardContent>
                  </Card>
                ))}
              </div>

              <Card className="border-hairline bg-surface">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <FileSpreadsheet className="size-4 text-dutchOrange" />
                    Supporting Launch Artifacts Served by Control Plane
                  </CardTitle>
                </CardHeader>
                <CardContent className="grid gap-2 md:grid-cols-3 text-xs">
                  {detail.artifacts.map((art) => (
                    <a
                      key={art.key}
                      href={solutionArtifactUrl(detail.slug, art.key)}
                      target={art.format === "pptx" ? undefined : "_blank"}
                      rel="noreferrer"
                      className="flex items-center justify-between gap-2 rounded border border-hairline bg-subtle p-3 hover:border-dutchOrange"
                    >
                      <div>
                        <p className="font-semibold text-primary">{art.title}</p>
                        <p className="font-mono text-[11px] text-muted">
                          {art.format.toUpperCase()} · {Math.round(art.size_bytes / 1024)} KB
                        </p>
                      </div>
                      <ExternalLink className="size-3.5 shrink-0 text-dutchOrange" />
                    </a>
                  ))}
                </CardContent>
              </Card>

              <PamEscapeCalculator
                onAttachToPilot={(summaryText, calc) => {
                  setSiteCount(String(Math.max(1, Math.round(calc.assets / 50))));
                  setNotes(summaryText);
                  pilotFormRef.current?.scrollIntoView({ behavior: "smooth" });
                }}
              />

              <div ref={pilotFormRef}>
              <Card className="border-hairline bg-surface">
                <CardHeader>
                  <CardTitle className="text-sm">
                    Request a 30-Day Shadow Pilot on {detail.brand_name} (Shed Legacy PAM Before Renewal)
                  </CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col gap-3">
                  {leadError && (
                    <Alert variant="destructive">
                      <AlertDescription>{leadError}</AlertDescription>
                    </Alert>
                  )}
                  {leadNotice && (
                    <Alert>
                      <AlertDescription>{leadNotice}</AlertDescription>
                    </Alert>
                  )}
                  <form
                    onSubmit={(e) => void handleSubmitLead(e)}
                    className="grid gap-3 md:grid-cols-3"
                  >
                    <Field>
                      <FieldLabel>Organization / Facility</FieldLabel>
                      <Input
                        required
                        value={organization}
                        onChange={(e) => setOrganization(e.target.value)}
                        placeholder="Valley Electric Co-op"
                      />
                    </Field>
                    <Field>
                      <FieldLabel>Contact Name</FieldLabel>
                      <Input
                        required
                        value={contactName}
                        onChange={(e) => setContactName(e.target.value)}
                        placeholder="Alex Morgan"
                      />
                    </Field>
                    <Field>
                      <FieldLabel>Work Email</FieldLabel>
                      <Input
                        required
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="alex@utility.org"
                      />
                    </Field>
                    <Field>
                      <FieldLabel>Role / Title</FieldLabel>
                      <Input
                        value={roleTitle}
                        onChange={(e) => setRoleTitle(e.target.value)}
                        placeholder={detail.buyer_persona}
                      />
                    </Field>
                    <Field>
                      <FieldLabel>Facilities / Substations Count</FieldLabel>
                      <Input
                        type="number"
                        min={1}
                        value={siteCount}
                        onChange={(e) => setSiteCount(e.target.value)}
                      />
                    </Field>
                    <Field>
                      <FieldLabel>Target Protocols / Timeline</FieldLabel>
                      <Textarea
                        rows={1}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="SEL RTAC + Claroty sync + Helm FIPS trial"
                      />
                    </Field>
                    <div className="md:col-span-3 flex justify-end">
                      <Button type="submit" disabled={submitLead.isPending}>
                        <Send className="size-3.5" data-icon="inline-start" />
                        {submitLead.isPending ? "Submitting..." : "Submit Pilot Request"}
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
              </div>
            </>
          )}
        </DataState>
      </main>
    </div>
  );
}
