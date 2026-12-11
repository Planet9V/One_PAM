"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Download,
  ExternalLink,
  ShieldCheck,
} from "lucide-react";
import { AirlockCommercialFooter } from "@/components/solutions/AirlockCommercialChrome";
import { CommercialCinemaHero } from "@/components/solutions/CommercialCinemaHero";
import {
  COMMERCIAL_STORIES,
  type CommercialVerticalSlug,
} from "@/components/solutions/commercialStoryConfig";
import { EngineeringDiodePamDiagram } from "@/components/solutions/EngineeringDiodePamDiagram";
import { PamEscapeCalculator } from "@/components/solutions/PamEscapeCalculator";
import { RealCyberDigitalTwinEmbed } from "@/components/solutions/RealCyberDigitalTwinEmbed";
import { SoftExitAndProductProof } from "@/components/solutions/SoftExitAndProductProof";
import { SovereignEconomicsPaper } from "@/components/solutions/SovereignEconomicsPaper";
import { WhitepaperDownloadLibrary } from "@/components/solutions/WhitepaperDownloadLibrary";
import { DataState } from "@/components/shared/DataState";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  useSolutionDetailQuery,
  useSubmitSolutionLeadMutation,
} from "@/hooks/useAirlockQueries";
import { solutionArtifactUrl, type SolutionDetailItem } from "@/lib/api";

interface SolutionMicrositeViewProps {
  slug: string;
  initialData?: SolutionDetailItem | null;
}

/**
 * Full-story vertical microsite for Grid (`electric-coop`), Factory (`critical-manufacturing`),
 * and Water (`water-utility`): Nocturnal Cinema hero + Live Glass -> Warm Gallery Paper Swiss
 * engineering diagrams -> real CDT 3D twin -> Soft-Exit & proof -> Sovereign Economics +
 * 5-Yr Escape Calculator -> Executive PDF library -> collapsible blueprint & 30-day pilot.
 */
export function SolutionMicrositeView({
  slug,
  initialData,
}: SolutionMicrositeViewProps) {
  const story =
    slug in COMMERCIAL_STORIES
      ? COMMERCIAL_STORIES[slug as CommercialVerticalSlug]
      : COMMERCIAL_STORIES.hub;

  const detailQuery = useSolutionDetailQuery(slug, initialData);
  const leadMutation = useSubmitSolutionLeadMutation(slug);
  const pilotFormRef = useRef<HTMLDivElement | null>(null);

  const [organization, setOrganization] = useState("");
  const [contactName, setContactName] = useState("");
  const [email, setEmail] = useState("");
  const [roleTitle, setRoleTitle] = useState("");
  const [siteCount, setSiteCount] = useState("1");
  const [notes, setNotes] = useState("");

  function scrollToSection(sectionId: string) {
    if (typeof document === "undefined") return;
    document
      .getElementById(sectionId)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function scrollToPilot(noteOverride?: string) {
    if (noteOverride) {
      setNotes((prev) =>
        prev.trim() ? `${prev.trim()}\n${noteOverride}` : noteOverride
      );
    }
    pilotFormRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function handlePilotSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!organization.trim() || !contactName.trim() || !email.trim()) return;
    leadMutation.mutate(
      {
        organization: organization.trim(),
        contact_name: contactName.trim(),
        email: email.trim(),
        role_title: roleTitle.trim() || story.benchmark.packName,
        site_count: Math.max(1, Number.parseInt(siteCount, 10) || 1),
        notes: notes.trim() || `Requested 30-day shadow pilot via ${story.domainHost}`,
      },
      {
        onSuccess: () => {
          setOrganization("");
          setContactName("");
          setEmail("");
          setRoleTitle("");
          setSiteCount("1");
        },
      }
    );
  }

  const navLinks = [
    { label: "Architecture", href: "#architecture" },
    { label: "3D Cyber Twin", href: "#cdt-stage" },
    { label: "Soft-Exit & Proof", href: "#proof" },
    { label: "Economics", href: "#economics" },
    { label: "Whitepapers", href: "#downloads" },
    { label: "All Sectors", href: "/solutions" },
  ] as const;

  const detail = detailQuery.data;

  return (
    <div className="min-h-screen bg-[#faf8f5] text-[#181614]">
      {/* Act 1: Nocturnal Cinema Hero + Interactive Live Glass */}
      <CommercialCinemaHero
        profile={story}
        navLinks={navLinks}
        onPrimaryCta={() => scrollToSection("cdt-stage")}
        onSecondaryCta={() => scrollToSection("architecture")}
        onPilotCta={() => scrollToPilot()}
        backHref="/solutions"
      />

      {/* Act 2: Swiss Engineering Diagrams — PAM + Eigenia OneWay Data Diode */}
      <EngineeringDiodePamDiagram />

      {/* Act 3: Real Full-Facility Eigenia Cyber Digital Twin (CDT) 3D Embed */}
      <RealCyberDigitalTwinEmbed
        defaultModelId={story.defaultCdtModelId}
        onBundleCdtPilot={(msg) => scrollToPilot(msg)}
      />

      {/* Act 4: Soft-Exit vs Blind Kill + Real Video Clips + Unique Sector Stills */}
      <SoftExitAndProductProof
        vignettesEyebrow={story.vignettesEyebrow}
        vignettesTitle={story.vignettesTitle}
        vignettes={story.vignettes}
      />

      {/* Act 5: Sovereign Deployments, Sector Sizing & Escape Legacy PAM Calculator */}
      <SovereignEconomicsPaper benchmark={story.benchmark} showAllSectors={false} />
      <section className="border-b border-[#e4ddd2] bg-[#f2ede4] pb-20">
        <div className="mx-auto max-w-6xl px-6">
          <PamEscapeCalculator
            surface="paper"
            onAttachToPilot={(summaryText) => scrollToPilot(summaryText)}
          />
        </div>
      </section>

      {/* Act 6: Executive Library, FAQ, Collapsible Blueprint Drawer & Pilot Form */}
      <WhitepaperDownloadLibrary />

      <section
        id="pilot-section"
        className="border-b border-[#e4ddd2] bg-[#faf8f5] py-20 text-[#181614]"
      >
        <div className="mx-auto max-w-6xl space-y-12 px-6">
          {/* Collapsible Sector Technical Blueprint Drawer (closed by default) */}
          <details className="group rounded-2xl border border-[#e4ddd2] bg-white p-6 shadow-sm">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-serif text-2xl font-normal text-[#141210]">
              <span>
                Inspect Sector Technical Blueprint, OT Targets, Compliance Controls &amp; Partner Tiers
              </span>
              <ChevronDown className="size-5 shrink-0 text-[#c64405] transition-transform group-open:rotate-180" />
            </summary>

            <div className="mt-6 border-t border-[#e4ddd2] pt-6">
              <DataState
                isLoading={detailQuery.isLoading && !detail}
                error={detail ? undefined : detailQuery.error}
                isEmpty={!detail}
                emptyLabel="Sector pack blueprint loads when connected to the Airlock API."
                onRetry={() => void detailQuery.refetch()}
              >
                {detail && (
                  <div className="space-y-8 text-sm">
                    <div className="grid gap-4 md:grid-cols-3">
                      <div className="rounded-xl border border-[#e4ddd2] bg-[#faf8f5] p-4">
                        <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#c64405]">
                          SECTOR PACK SCOPE
                        </p>
                        <p className="mt-2 font-semibold text-[#141210]">{detail.brand_name}</p>
                        <p className="mt-1 text-xs leading-relaxed text-[#524d47]">
                          {detail.problem_statement}
                        </p>
                      </div>
                      <div className="rounded-xl border border-[#e4ddd2] bg-[#faf8f5] p-4">
                        <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#c64405]">
                          PRE-MODELED LAB TOPOLOGY
                        </p>
                        <p className="mt-2 font-mono text-2xl font-semibold text-[#141210]">
                          {detail.asset_count} assets · {detail.zone_count} zones
                        </p>
                        <p className="mt-1 text-xs text-[#524d47]">{detail.headline_kpi}</p>
                      </div>
                      <div className="rounded-xl border border-[#e4ddd2] bg-[#faf8f5] p-4">
                        <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#c64405]">
                          COMPLIANCE FRAMEWORKS
                        </p>
                        <p className="mt-2 text-xs font-medium leading-relaxed text-[#141210]">
                          {detail.compliance_frameworks.join(" · ")}
                        </p>
                      </div>
                    </div>

                    {detail.pack_assets.length > 0 && (
                      <div>
                        <h4 className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[#c64405]">
                          PROTECTED OT &amp; OPERATIONS TARGETS ({detail.pack_assets.length})
                        </h4>
                        <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                          {detail.pack_assets.slice(0, 12).map((asset, idx) => (
                            <div
                              key={String(asset.id ?? asset.name ?? idx)}
                              className="rounded-lg border border-[#e4ddd2] bg-[#faf8f5] px-3.5 py-2.5 text-xs"
                            >
                              <p className="font-semibold text-[#141210]">
                                {String(asset.name ?? asset.hostname ?? "OT Target")}
                              </p>
                              <p className="mt-0.5 font-mono text-[11px] text-[#524d47]">
                                {String(asset.protocol ?? "SSH/RDP")} ·{" "}
                                {String(asset.zone ?? "Protected Zone")}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {detail.compliance_controls.length > 0 && (
                      <div>
                        <h4 className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[#c64405]">
                          AUTOMATED AUDIT CONTROLS ({detail.compliance_controls.length})
                        </h4>
                        <div className="mt-3 grid gap-2.5 md:grid-cols-2">
                          {detail.compliance_controls.slice(0, 8).map((ctrl, idx) => (
                            <div
                              key={String(ctrl.code ?? ctrl.control_id ?? idx)}
                              className="rounded-lg border border-[#e4ddd2] bg-[#faf8f5] px-3.5 py-2.5 text-xs"
                            >
                              <span className="font-mono font-semibold text-[#c64405]">
                                {String(ctrl.framework ?? "Control")} ·{" "}
                                {String(ctrl.code ?? ctrl.control_id ?? "")}
                              </span>
                              <p className="mt-1 font-medium text-[#141210]">
                                {String(ctrl.title ?? ctrl.name ?? "Control Mapping")}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {detail.pricing_tiers.length > 0 && (
                      <div>
                        <h4 className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[#c64405]">
                          INDICATIVE COMMISSIONING &amp; SUPPORT TIERS
                        </h4>
                        <div className="mt-3 grid gap-3 md:grid-cols-3">
                          {detail.pricing_tiers.map((tier) => (
                            <div
                              key={tier.name}
                              className="rounded-lg border border-[#e4ddd2] bg-[#faf8f5] p-4 text-xs"
                            >
                              <p className="font-semibold text-[#141210]">{tier.name}</p>
                              <p className="mt-1 font-mono text-sm font-semibold text-[#c64405]">
                                {tier.setup_fee_usd} setup · {tier.monthly_fee_usd}/mo
                              </p>
                              <p className="mt-1 text-[#524d47]">{tier.scope}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {detail.artifacts.length > 0 && (
                      <div>
                        <h4 className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[#c64405]">
                          SECTOR SALES DECKS &amp; EVIDENCE PACKS
                        </h4>
                        <div className="mt-3 flex flex-wrap gap-2.5">
                          {detail.artifacts.map((art) => (
                            <a
                              key={art.key}
                              href={solutionArtifactUrl(slug, art.key)}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-full border border-[#d8d1c6] bg-[#faf8f5] px-4 py-2 text-xs font-medium text-[#141210] transition hover:border-[#c64405] hover:text-[#c64405]"
                            >
                              <Download className="size-3.5" />
                              {art.title} ({art.format.toUpperCase()})
                              <ExternalLink className="size-3 opacity-60" />
                            </a>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </DataState>
            </div>
          </details>

          {/* Clean Light-Paper Closing Section & 30-Day Shadow Pilot Request Form */}
          <div
            ref={pilotFormRef}
            className="grid gap-8 rounded-2xl border border-[#e4ddd2] bg-white p-8 shadow-sm lg:grid-cols-12 lg:p-10"
          >
            <div className="flex flex-col justify-between space-y-6 lg:col-span-5">
              <div>
                <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[#c64405]">
                  30-DAY SHADOW PILOT · ZERO CUTOVER RISK
                </p>
                <h2 className="mt-2 font-serif text-4xl font-normal leading-[1.08] tracking-tight text-[#141210]">
                  Start with one facility.{" "}
                  <span className="not-italic text-[#c64405]">Keep full source control.</span>
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-[#524d47]">
                  Commission Eigenia Airlock alongside your existing OT controls—plus optional{" "}
                  <strong className="font-semibold text-[#141210]">Eigenia OneWay</strong> telemetry
                  and an interactive{" "}
                  <strong className="font-semibold text-[#141210]">
                    Eigenia Cyber Digital Twin
                  </strong>{" "}
                  walkthrough of your own plant.
                </p>
              </div>

              <div className="space-y-2.5 rounded-xl border border-[#e4ddd2] bg-[#faf8f5] p-5 text-xs text-[#524d47]">
                <div className="flex items-center gap-2 font-semibold text-[#141210]">
                  <ShieldCheck className="size-4 text-[#c64405]" />
                  <span>{story.benchmark.packName}</span>
                </div>
                <p>{story.benchmark.sizingLabel}</p>
                <p className="font-mono text-[11px] text-[#141210]">
                  Install benchmark: {story.benchmark.installBenchmark} · Support:{" "}
                  {story.benchmark.supportBenchmark} · Software: $0 (MPL-2.0)
                </p>
                <div className="pt-2">
                  <Link
                    href="/solutions"
                    className="inline-flex items-center gap-1 font-medium text-[#c64405] hover:underline"
                  >
                    Compare Grid, Factory &amp; Water packs
                    <ArrowRight className="size-3.5" />
                  </Link>
                </div>
              </div>
            </div>

            <form
              onSubmit={handlePilotSubmit}
              className="grid gap-4 sm:grid-cols-2 lg:col-span-7"
            >
              <Field>
                <FieldLabel htmlFor="pilot-org" className="text-[#141210]">
                  Organization / Utility Name *
                </FieldLabel>
                <Input
                  id="pilot-org"
                  required
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                  placeholder="e.g., Blue Ridge Electric Cooperative"
                  className="border-[#d8d1c6] bg-[#faf8f5] text-[#141210]"
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="pilot-name" className="text-[#141210]">
                  Your Name *
                </FieldLabel>
                <Input
                  id="pilot-name"
                  required
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  placeholder="Full name"
                  className="border-[#d8d1c6] bg-[#faf8f5] text-[#141210]"
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="pilot-email" className="text-[#141210]">
                  Work Email *
                </FieldLabel>
                <Input
                  id="pilot-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ops@organization.org"
                  className="border-[#d8d1c6] bg-[#faf8f5] text-[#141210]"
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="pilot-role" className="text-[#141210]">
                  Role / Title
                </FieldLabel>
                <Input
                  id="pilot-role"
                  value={roleTitle}
                  onChange={(e) => setRoleTitle(e.target.value)}
                  placeholder="OT Director / Plant Manager / CISO"
                  className="border-[#d8d1c6] bg-[#faf8f5] text-[#141210]"
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="pilot-sites" className="text-[#141210]">
                  Substations / Plants in Scope
                </FieldLabel>
                <Input
                  id="pilot-sites"
                  type="number"
                  min={1}
                  max={500}
                  value={siteCount}
                  onChange={(e) => setSiteCount(e.target.value)}
                  className="border-[#d8d1c6] bg-[#faf8f5] font-mono text-[#141210]"
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="pilot-notes" className="text-[#141210]">
                  OT Stack / Deployment Preference (Docker, Pi 5, Cloud, Diode, CDT)
                </FieldLabel>
                <Input
                  id="pilot-notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g., Pi 5 HA rack + Eigenia OneWay + CDT model"
                  className="border-[#d8d1c6] bg-[#faf8f5] text-[#141210]"
                />
              </Field>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 sm:col-span-2">
                <Button
                  type="submit"
                  disabled={leadMutation.isPending}
                  className="rounded-full bg-[#e05a10] px-6 text-white hover:bg-[#c64405]"
                >
                  {leadMutation.isPending
                    ? "Submitting Pilot Request..."
                    : "Request 30-Day Shadow Pilot"}
                  <ArrowRight className="ml-1.5 size-4" />
                </Button>

                {leadMutation.isSuccess && (
                  <p className="flex items-center gap-1.5 text-xs font-medium text-[#177245]">
                    <CheckCircle2 className="size-4" />
                    Shadow pilot logged. Eigenia commissioning team will respond with your pack.
                  </p>
                )}

                {leadMutation.isError && (
                  <p className="text-xs text-[#b91c1c]">
                    {leadMutation.error instanceof Error
                      ? leadMutation.error.message
                      : "Could not submit request right now — email security@eigenia.nl."}
                  </p>
                )}
              </div>
            </form>
          </div>
        </div>
      </section>

      <AirlockCommercialFooter />
    </div>
  );
}
