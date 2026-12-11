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
import {
  AirlockCommercialFooter,
  AirlockHeroVisual,
  CommercialThemeToggle,
} from "@/components/solutions/AirlockCommercialChrome";
import {
  OneWayDiodeBundleSection,
  SovereignDeploymentAndPacksSection,
} from "@/components/solutions/AirlockSovereigntyShowcase";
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

const VERTICAL_COPY: Record<
  string,
  {
    wizardExample: string;
    orgPlaceholder: string;
    emailPlaceholder: string;
    siteCountLabel: string;
    notesPlaceholder: string;
    complianceBadge: string;
  }
> = {
  "electric-coop": {
    wizardExample: "Substation HMI, SEL-3555 RTAC, or Meter DB",
    orgPlaceholder: "Valley Electric Co-op",
    emailPlaceholder: "alex@coop-utility.org",
    siteCountLabel: "Substations / Sites",
    notesPlaceholder: "SEL-3555 RTAC + DNP3 + NERC CIP-005 pilot",
    complianceBadge: "NERC CIP-005 / 010",
  },
  "critical-manufacturing": {
    wizardExample: "Factory HMI, GuardLogix PLC, or Safety SIS",
    orgPlaceholder: "Midwest Precision Manufacturing",
    emailPlaceholder: "ops@precision-mfg.com",
    siteCountLabel: "Plants / Production Lines",
    notesPlaceholder: "Rockwell/Siemens EWS + OpenPLC Modbus + IEC 62443 pilot",
    complianceBadge: "ISA/IEC 62443 SL-3",
  },
  "water-utility": {
    wizardExample: "Treatment Plant SCADA, Lift-Station RTU, or Historian",
    orgPlaceholder: "Metro Water & Wastewater Authority",
    emailPlaceholder: "scada@metrowater.gov",
    siteCountLabel: "Treatment Plants / Pump Stations",
    notesPlaceholder: "VTScada / Ignition HMI + cellular RTUs + AWIA §1433 pilot",
    complianceBadge: "AWIA §1433 / EPA CYB-4",
  },
};

const FRAMEWORK_LABELS: Record<string, string> = {
  NERC_CIP: "NERC CIP",
  IEC62443: "IEC 62443",
  AWIA_EPA: "AWIA / EPA",
};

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
  const verticalCopy = VERTICAL_COPY[slug] ?? VERTICAL_COPY["electric-coop"];

  function scrollToPilot(preNote?: string) {
    if (preNote) {
      setNotes((prev) => (prev.trim() ? prev : preNote));
    }
    pilotFormRef.current?.scrollIntoView({ behavior: "smooth" });
  }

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
          <div className="flex flex-wrap items-center gap-2">
            <CommercialThemeToggle />
            <Button asChild variant="outline" size="sm">
              <a href={`${DEMO_SANDBOX_URL}/graph`} target="_blank" rel="noreferrer">
                <ShieldCheck className="size-3.5" data-icon="inline-start" />
                Live Sandbox (/graph)
              </a>
            </Button>
            <Button asChild variant="outline" size="sm">
              <a href={solutionArtifactUrl(slug, "pitch-deck.pptx")}>
                <Download className="size-3.5" data-icon="inline-start" />
                PPTX Pitch
              </a>
            </Button>
            <Button type="button" size="sm" onClick={() => scrollToPilot()}>
              <Send className="size-3.5" data-icon="inline-start" />
              Request Shadow Pilot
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
                <CardContent className="grid items-center gap-6 pt-6 lg:grid-cols-12">
                  <div className="flex flex-col gap-4 lg:col-span-6">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="accent">Eigenia Airlock v2.6</Badge>
                      <Badge variant="info">{verticalCopy.complianceBadge}</Badge>
                      <Badge variant="success">MPL-2.0 Zero ELA Lock-In</Badge>
                    </div>
                    <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
                      {detail.tagline}
                    </h2>
                    <p className="text-sm text-secondary">{detail.problem_statement}</p>
                    <div className="flex items-start gap-2.5 rounded-md border border-dutchOrange/30 bg-subtle p-3 text-xs">
                      <Sparkles className="mt-0.5 size-4 shrink-0 text-dutchOrange" />
                      <div>
                        <span className="font-bold text-primary">
                          90-Second AI Onboarding vs. 6-Month Consulting Rollouts:
                        </span>{" "}
                        <span className="text-secondary">
                          Right-click any {verticalCopy.wizardExample} on Airlock&apos;s Access Map
                          to configure 4-eyes approvers, OT Soft-Exit rules, and generate a
                          6-Gate Readiness Certificate before cutover.
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button asChild size="sm">
                        <a href={`${DEMO_SANDBOX_URL}/graph`} target="_blank" rel="noreferrer">
                          <Sparkles className="size-3.5" data-icon="inline-start" />
                          Try Right-Click Wizard Live
                        </a>
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => scrollToPilot()}
                      >
                        Request 30-Day Shadow Pilot
                      </Button>
                      <Button asChild variant="outline" size="sm">
                        <a
                          href={solutionArtifactUrl(slug, "slides.html")}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <Layers className="size-3.5" data-icon="inline-start" />
                          Interactive Slides
                        </a>
                      </Button>
                    </div>
                  </div>
                  <div className="flex flex-col gap-3 lg:col-span-6">
                    <AirlockHeroVisual verticalLabel={detail.brand_name} />
                    <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                      <div className="rounded border border-hairline bg-subtle p-3">
                        <span className="text-muted">Onboarding</span>
                        <p className="mt-1 font-mono text-base font-bold text-primary">90 sec</p>
                      </div>
                      <div className="rounded border border-hairline bg-subtle p-3">
                        <span className="text-muted">5-Yr Savings</span>
                        <p className="mt-1 font-mono text-base font-bold text-dutchOrange">
                          70–85%
                        </p>
                      </div>
                      <div className="rounded border border-hairline bg-subtle p-3">
                        <span className="text-muted">Standing OT</span>
                        <p className="mt-1 font-mono text-base font-bold text-emerald-500">
                          0 Creds
                        </p>
                      </div>
                      <div className="rounded border border-hairline bg-subtle p-3">
                        <span className="text-muted">Pre-Wired Scope</span>
                        <p className="mt-1 font-mono text-base font-bold text-primary">
                          {detail.asset_count} / {detail.zone_count} Zones
                        </p>
                      </div>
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
                    Pre-Configured OT Targets &amp; Compliance Controls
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
                          {asset.read_only
                            ? "SIS Read-Only"
                            : Number(asset.criticality) >= 95
                              ? "Tier-0 Critical"
                              : `Criticality ${String(asset.criticality)}`}
                        </Badge>
                      </div>
                    ))}
                  </div>
                  <div className="grid gap-2 md:grid-cols-3">
                    {detail.compliance_controls.map((ctrl) => {
                      const rawFw = String(ctrl.framework);
                      return (
                        <div
                          key={String(ctrl.control_id)}
                          className="rounded border border-hairline bg-subtle p-2.5"
                        >
                          <Badge variant="info">
                            {FRAMEWORK_LABELS[rawFw] ?? rawFw} · {String(ctrl.control_id)}
                          </Badge>
                          <p className="mt-1 font-medium text-primary">{String(ctrl.title)}</p>
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>

              <Card className="border-dutchOrange/30 bg-subtle">
                <CardContent className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs">
                  <div>
                    <span className="font-bold text-primary">
                      $0 MPL-2.0 Open-Source Software — Commissioning, Integration &amp; Support Only:
                    </span>{" "}
                    <span className="text-secondary">
                      100% transparent codebase (zero hidden proprietary modules), scoped to your
                      OT &amp; operations-supporting apps. Indicative benchmarks (Water ~$6K /
                      10 staff, Co-op ~$10K / 20 staff, Plant ~$12K / 30 staff + from $800/mo
                      support)—never locked into one fixed price.
                    </span>
                  </div>
                  <Badge variant="success">Zero Hidden Code · CycloneDX SBOM</Badge>
                </CardContent>
              </Card>

              <div className="grid gap-4 md:grid-cols-3">
                {detail.pricing_tiers.map((tier) => (
                  <Card key={tier.name} className="flex flex-col justify-between border-hairline bg-surface">
                    <div>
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
                    </div>
                    <div className="p-4 pt-0">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="w-full"
                        onClick={() =>
                          scrollToPilot(
                            `Interested in ${tier.name} (${tier.monthly_fee_usd}) for 30-day Shadow Pilot.`
                          )
                        }
                      >
                        Select {tier.name}
                      </Button>
                    </div>
                  </Card>
                ))}
              </div>

              <Card className="border-hairline bg-surface">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <FileSpreadsheet className="size-4 text-dutchOrange" />
                    Technical Specification, Brochure &amp; Executive Deck (v2.6)
                  </CardTitle>
                </CardHeader>
                <CardContent className="grid gap-2 md:grid-cols-2 lg:grid-cols-4 text-xs">
                  {detail.artifacts
                    .filter((art) => art.key !== "market-opportunity.md" && art.key !== "site.html")
                    .map((art) => (
                      <a
                        key={art.key}
                        href={solutionArtifactUrl(detail.slug, art.key)}
                        target={art.format === "pptx" ? undefined : "_blank"}
                        rel="noreferrer"
                        className="flex items-center justify-between gap-2 rounded border border-hairline bg-subtle p-3 hover:border-dutchOrange"
                      >
                        <div>
                          <p className="font-semibold text-primary">
                            {art.title.replace(/v2\.4/g, "v2.6")}
                          </p>
                          <p className="font-mono text-[11px] text-muted">
                            {art.format.toUpperCase()} · {Math.round(art.size_bytes / 1024)} KB
                          </p>
                        </div>
                        <ExternalLink className="size-3.5 shrink-0 text-dutchOrange" />
                      </a>
                    ))}
                </CardContent>
              </Card>

              <OneWayDiodeBundleSection />

              <SovereignDeploymentAndPacksSection />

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
                      <FieldLabel htmlFor="pilot-org">Organization / Facility</FieldLabel>
                      <Input
                        id="pilot-org"
                        required
                        value={organization}
                        onChange={(e) => setOrganization(e.target.value)}
                        placeholder={verticalCopy.orgPlaceholder}
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="pilot-contact">Contact Name</FieldLabel>
                      <Input
                        id="pilot-contact"
                        required
                        value={contactName}
                        onChange={(e) => setContactName(e.target.value)}
                        placeholder="Alex Morgan"
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="pilot-email">Work Email</FieldLabel>
                      <Input
                        id="pilot-email"
                        required
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder={verticalCopy.emailPlaceholder}
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="pilot-role">Role / Title</FieldLabel>
                      <Input
                        id="pilot-role"
                        value={roleTitle}
                        onChange={(e) => setRoleTitle(e.target.value)}
                        placeholder={detail.buyer_persona}
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="pilot-sites">{verticalCopy.siteCountLabel}</FieldLabel>
                      <Input
                        id="pilot-sites"
                        type="number"
                        min={1}
                        value={siteCount}
                        onChange={(e) => setSiteCount(e.target.value)}
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="pilot-notes">Target Protocols / Timeline</FieldLabel>
                      <Textarea
                        id="pilot-notes"
                        rows={1}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder={verticalCopy.notesPlaceholder}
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
      <AirlockCommercialFooter />
    </div>
  );
}
