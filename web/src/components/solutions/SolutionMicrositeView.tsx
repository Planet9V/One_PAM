"use client";

import React, { useRef, useState } from "react";
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Send,
  ShieldCheck,
} from "lucide-react";
import { AirlockCommercialFooter } from "@/components/solutions/AirlockCommercialChrome";
import {
  OneWayDiodeBundleSection,
  SovereignDeploymentAndPacksSection,
} from "@/components/solutions/AirlockSovereigntyShowcase";
import { BeforeAfterScrubber } from "@/components/solutions/BeforeAfterScrubber";
import { CommercialCinemaHero } from "@/components/solutions/CommercialCinemaHero";
import { CyberDigitalTwinStage3D } from "@/components/solutions/CyberDigitalTwinStage3D";
import {
  COMMERCIAL_STORIES,
  type CommercialVerticalSlug,
} from "@/components/solutions/commercialStoryConfig";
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
  CommercialVerticalSlug,
  {
    orgPlaceholder: string;
    emailPlaceholder: string;
    siteCountLabel: string;
    notesPlaceholder: string;
  }
> = {
  "electric-coop": {
    orgPlaceholder: "Valley Electric Co-op",
    emailPlaceholder: "alex@coop-utility.org",
    siteCountLabel: "Substations / Sites",
    notesPlaceholder: "SEL-3555 RTAC + DNP3 + NERC CIP-005 + CDT Twin pilot",
  },
  "critical-manufacturing": {
    orgPlaceholder: "Midwest Precision Manufacturing",
    emailPlaceholder: "ops@precision-mfg.com",
    siteCountLabel: "Plants / Production Lines",
    notesPlaceholder: "Rockwell/Siemens EWS + OpenPLC Modbus + IEC 62443 + CDT Twin pilot",
  },
  "water-utility": {
    orgPlaceholder: "Metro Water & Wastewater Authority",
    emailPlaceholder: "scada@metrowater.gov",
    siteCountLabel: "Treatment Plants / Pump Stations",
    notesPlaceholder: "VTScada / Ignition HMI + cellular RTUs + AWIA §1433 + CDT Twin pilot",
  },
};

const FRAMEWORK_LABELS: Record<string, string> = {
  NERC_CIP: "NERC CIP",
  IEC62443: "IEC 62443",
  AWIA_EPA: "AWIA / EPA",
};

function scrollToSection(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
}

/**
 * Industry-native vertical microsite view (grid.eigenia.nl, factory.eigenia.nl,
 * water.eigenia.nl) pairing Concept A cinema storytelling with live 3D Cyber Digital Twin proof.
 */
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
  const resolvedSlug: CommercialVerticalSlug =
    slug === "critical-manufacturing" || slug === "water-utility" ? slug : "electric-coop";
  const story = COMMERCIAL_STORIES[resolvedSlug];
  const verticalCopy = VERTICAL_COPY[resolvedSlug];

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
    <div className="min-h-screen bg-[#090b0e] text-[#f7f3ed]">
      <CommercialCinemaHero
        profile={story}
        backHref="/solutions"
        navLinks={[
          { label: "The Story", href: "#story" },
          { label: "3D Cyber Twin", href: "#cdt-stage" },
          { label: "Architecture", href: "#vignettes" },
          { label: "Pricing & Pilot", href: "#pilot-section" },
        ]}
        onPrimaryCta={() => scrollToSection("cdt-stage")}
        onSecondaryCta={() => scrollToSection("story")}
        topActionHref="/login"
        topActionLabel="Operator Sign In"
      />

      <BeforeAfterScrubber spec={story.beforeAfter} />

      <CyberDigitalTwinStage3D
        defaultScene={story.defaultCdtScene}
        onExploreCdtPilot={(msg) => scrollToPilot(msg)}
      />

      {/* Editorial Photography Spread */}
      <section id="vignettes" className="border-b border-hairline bg-[#090b0e] py-20">
        <div className="mx-auto max-w-7xl px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#e5a952]">
                {story.vignettesEyebrow}
              </p>
              <h2 className="mt-2 font-serif text-4xl font-normal leading-tight tracking-tight sm:text-5xl">
                {story.vignettesTitle}
              </h2>
            </div>
            <div className="flex flex-wrap gap-2">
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
            </div>
          </div>

          <div className="mt-10 grid gap-7 md:grid-cols-2">
            {story.vignettes.map((vig) => (
              <article
                key={vig.title}
                className="group overflow-hidden rounded-2xl border border-white/10 bg-[#12151b] transition hover:-translate-y-1 hover:border-[#e5a952]/45"
              >
                <div className="aspect-[16/10] overflow-hidden">
                  <img
                    src={vig.imageSrc}
                    alt={vig.imageAlt}
                    className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                  />
                </div>
                <div className="p-7">
                  <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#e5a952]">
                    {vig.eyebrow}
                  </p>
                  <h3 className="mt-2 font-serif text-3xl font-normal text-white">{vig.title}</h3>
                  <p className="mt-3 text-sm leading-relaxed text-zinc-300">{vig.description}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <main className="mx-auto flex max-w-7xl flex-col gap-8 px-6 py-16">
        <OneWayDiodeBundleSection />
        <SovereignDeploymentAndPacksSection />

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
                <CardHeader>
                  <CardTitle className="font-serif text-2xl font-normal">
                    Pre-Configured OT Targets &amp; Compliance Controls ({detail.brand_name})
                  </CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col gap-4 text-xs">
                  <div className="grid gap-2 md:grid-cols-2">
                    {detail.pack_assets.map((asset) => (
                      <div
                        key={String(asset.id)}
                        className="flex items-center justify-between gap-2 rounded border border-hairline bg-subtle p-3"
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
                          className="rounded border border-hairline bg-subtle p-3"
                        >
                          <Badge variant="info">
                            {FRAMEWORK_LABELS[rawFw] ?? rawFw} · {String(ctrl.control_id)}
                          </Badge>
                          <p className="mt-1.5 font-medium text-primary">{String(ctrl.title)}</p>
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>

              <div id="pilot-section">
                <Card className="border-dutchOrange/30 bg-subtle">
                  <CardContent className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs">
                    <div>
                      <span className="font-bold text-primary">
                        $0 MPL-2.0 Open-Source Software — Commissioning, Integration &amp; Support Only:
                      </span>{" "}
                      <span className="text-secondary">
                        100% transparent codebase (zero hidden proprietary modules), scoped to your
                        OT &amp; operations-supporting apps (Water ~$6K / 10 staff, Co-op ~$10K /
                        20 staff, Plant ~$12K / 30 staff + from $800/mo support).
                      </span>
                    </div>
                    <Badge variant="success">Zero Hidden Code · CycloneDX SBOM</Badge>
                  </CardContent>
                </Card>

                <div className="mt-4 grid gap-4 md:grid-cols-3">
                  {detail.pricing_tiers.map((tier) => (
                    <Card
                      key={tier.name}
                      className="flex flex-col justify-between border-hairline bg-surface"
                    >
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
              </div>

              <Card className="border-hairline bg-surface">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <FileSpreadsheet className="size-4 text-dutchOrange" />
                    Technical Specification, Brochure &amp; Executive Deck (v2.6)
                  </CardTitle>
                </CardHeader>
                <CardContent className="grid gap-2 text-xs md:grid-cols-2 lg:grid-cols-4">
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
                    <CardTitle className="font-serif text-2xl font-normal">
                      Request a 30-Day Shadow Pilot on {detail.brand_name}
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
                      <div className="flex justify-end md:col-span-3">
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
