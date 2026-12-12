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
import { ReferenceProvider } from "@/components/airlock/Cite";
import { DataState } from "@/components/shared/DataState";
import { AirlockCommercialFooter } from "@/components/solutions/AirlockCommercialChrome";
import {
  AirlockCompareAndValueBand,
  AirlockPamAndMapBand,
  AirlockSeeItWorkBand,
} from "@/components/solutions/AirlockProductShowcaseSections";
import { CommercialCinemaHero } from "@/components/solutions/CommercialCinemaHero";
import {
  COMMERCIAL_STORIES,
  type CommercialVerticalSlug,
} from "@/components/solutions/commercialStoryConfig";
import { EngineeringDiodePamDiagram } from "@/components/solutions/EngineeringDiodePamDiagram";
import { RealCyberDigitalTwinEmbed } from "@/components/solutions/RealCyberDigitalTwinEmbed";
import { SovereignEconomicsPaper } from "@/components/solutions/SovereignEconomicsPaper";
import { WhitepaperDownloadLibrary } from "@/components/solutions/WhitepaperDownloadLibrary";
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
 * Full-story vertical microsite for Grid, Factory, and Water in unified Obsidian Sovereign
 * Precision, combining the Nocturnal Cinema hero + Live Glass with Eigenia's interactive
 * PAM explainer, Today/Airlock map, Soft-Exit sim, Role Consoles, Data Diode diagrams, Real 3D
 * CDT, 4-Tab Platform Comparison, Sovereign Economics, Library, and 30-day Shadow Pilot.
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
        notes: notes.trim() || `Requested 30-day shadow pilot (${story.brandTitle})`,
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
    { label: "What is PAM", href: "#what-is-pam" },
    { label: "Architecture", href: "#architecture" },
    { label: "3D Cyber Twin", href: "#cdt-stage" },
    { label: "Compare", href: "/compare" },
    { label: "Whitepaper", href: "/airlock/whitepaper" },
    { label: "All Sectors", href: "/solutions" },
  ] as const;

  const detail = detailQuery.data;

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#07080A] text-[#F4F5F7]">
      <ReferenceProvider>
        {/* Act 1: Nocturnal Cinema Hero + Interactive Live Glass */}
        <CommercialCinemaHero
          profile={story}
          navLinks={navLinks}
          onPrimaryCta={() => scrollToSection("cdt-stage")}
          onSecondaryCta={() => scrollToSection("what-is-pam")}
          onPilotCta={() => scrollToPilot()}
          backHref="/solutions"
        />

        {/* Act 2: Plain-English PAM Explainer + Interactive Today vs. With Airlock Facility Map */}
        <AirlockPamAndMapBand />

        {/* Act 3: Interactive Soft-Exit Sim + Session Journey + Role Consoles + Real Product Footage */}
        <AirlockSeeItWorkBand
          vignettesEyebrow={story.vignettesEyebrow}
          vignettesTitle={story.vignettesTitle}
          vignettes={story.vignettes}
        />

        {/* Act 4: Data Diode + PAM Diagrams + Real 3D CDT */}
        <EngineeringDiodePamDiagram />
        <RealCyberDigitalTwinEmbed
          defaultModelId={story.defaultCdtModelId}
          onBundleCdtPilot={(msg) => scrollToPilot(msg)}
        />

        {/* Act 5: How Does It Compare? 4-Tab Benchmark + Escape Calculator + Value Per Person */}
        <AirlockCompareAndValueBand onAttachToPilot={(summaryText) => scrollToPilot(summaryText)} />

        {/* Act 6: Sovereign Deployments, Collapsible Blueprint Drawer, Pilot Form & Executive Library */}
        <SovereignEconomicsPaper
          benchmark={story.benchmark}
          showAllSectors={false}
          bgClass="bg-[#07080A]"
        />

        <section
          id="pilot-section"
          className="border-b border-white/[0.08] bg-[#0C0E12] py-24 text-[#F4F5F7]"
        >
          <div className="mx-auto max-w-7xl space-y-12 px-6">
            {/* Collapsible Sector Technical Blueprint Drawer (closed by default) */}
            <details className="group rounded-2xl border border-white/[0.08] bg-[#11141A] p-6">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-display text-xl font-semibold tracking-[-0.02em] text-[#F4F5F7]">
                <span>
                  Inspect Sector Technical Blueprint, OT Targets, Compliance Controls &amp; Partner
                  Tiers
                </span>
                <ChevronDown className="size-5 shrink-0 text-[#F06418] transition-transform group-open:rotate-180" />
              </summary>

              <div className="mt-6 border-t border-white/[0.08] pt-6">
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
                        <div className="rounded-xl border border-white/[0.08] bg-[#0A0C10] p-4">
                          <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#F06418]">
                            SECTOR PACK SCOPE
                          </p>
                          <p className="mt-2 font-semibold text-[#F4F5F7]">{detail.brand_name}</p>
                          <p className="mt-1 text-xs leading-relaxed text-[#A1A7B3]">
                            {detail.problem_statement}
                          </p>
                        </div>
                        <div className="rounded-xl border border-white/[0.08] bg-[#0A0C10] p-4">
                          <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#F06418]">
                            PRE-MODELED LAB TOPOLOGY
                          </p>
                          <p className="mt-2 font-mono text-2xl font-semibold text-[#F4F5F7]">
                            {detail.asset_count} assets · {detail.zone_count} zones
                          </p>
                          <p className="mt-1 text-xs text-[#A1A7B3]">{detail.headline_kpi}</p>
                        </div>
                        <div className="rounded-xl border border-white/[0.08] bg-[#0A0C10] p-4">
                          <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#F06418]">
                            COMPLIANCE FRAMEWORKS
                          </p>
                          <p className="mt-2 text-xs font-medium leading-relaxed text-[#F4F5F7]">
                            {detail.compliance_frameworks.join(" · ")}
                          </p>
                        </div>
                      </div>

                      {detail.pack_assets.length > 0 && (
                        <div>
                          <h4 className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[#F06418]">
                            PROTECTED OT &amp; OPERATIONS TARGETS ({detail.pack_assets.length})
                          </h4>
                          <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                            {detail.pack_assets.slice(0, 12).map((asset, idx) => (
                              <div
                                key={String(asset.id ?? asset.name ?? idx)}
                                className="rounded-lg border border-white/[0.08] bg-[#0A0C10] px-3.5 py-2.5 text-xs"
                              >
                                <p className="font-semibold text-[#F4F5F7]">
                                  {String(asset.name ?? asset.hostname ?? "OT Target")}
                                </p>
                                <p className="mt-0.5 font-mono text-[11px] text-[#737A87]">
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
                          <h4 className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[#F06418]">
                            AUTOMATED AUDIT CONTROLS ({detail.compliance_controls.length})
                          </h4>
                          <div className="mt-3 grid gap-2.5 md:grid-cols-2">
                            {detail.compliance_controls.slice(0, 8).map((ctrl, idx) => (
                              <div
                                key={String(ctrl.code ?? ctrl.control_id ?? idx)}
                                className="rounded-lg border border-white/[0.08] bg-[#0A0C10] px-3.5 py-2.5 text-xs"
                              >
                                <span className="font-mono font-semibold text-[#F06418]">
                                  {String(ctrl.framework ?? "Control")} ·{" "}
                                  {String(ctrl.code ?? ctrl.control_id ?? "")}
                                </span>
                                <p className="mt-1 font-medium text-[#F4F5F7]">
                                  {String(ctrl.title ?? ctrl.name ?? "Control Mapping")}
                                </p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {detail.pricing_tiers.length > 0 && (
                        <div>
                          <h4 className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[#F06418]">
                            INDICATIVE COMMISSIONING &amp; SUPPORT TIERS
                          </h4>
                          <div className="mt-3 grid gap-3 md:grid-cols-3">
                            {detail.pricing_tiers.map((tier) => (
                              <div
                                key={tier.name}
                                className="rounded-lg border border-white/[0.08] bg-[#0A0C10] p-4 text-xs"
                              >
                                <p className="font-semibold text-[#F4F5F7]">{tier.name}</p>
                                <p className="mt-1 font-mono text-sm font-semibold text-[#F06418]">
                                  {tier.setup_fee_usd} setup · {tier.monthly_fee_usd}/mo
                                </p>
                                <p className="mt-1 text-[#A1A7B3]">{tier.scope}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {detail.artifacts.length > 0 && (
                        <div>
                          <h4 className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[#F06418]">
                            SECTOR SALES DECKS &amp; EVIDENCE PACKS
                          </h4>
                          <div className="mt-3 flex flex-wrap gap-2.5">
                            {detail.artifacts.map((art) => (
                              <a
                                key={art.key}
                                href={solutionArtifactUrl(slug, art.key)}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#0A0C10] px-4 py-2 text-xs font-medium text-[#F4F5F7] transition-colors hover:border-[#F06418] hover:text-[#F06418] cursor-pointer"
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

            {/* Obsidian Closing Section & 30-Day Shadow Pilot Request Form */}
            <div
              ref={pilotFormRef}
              className="grid gap-8 rounded-2xl border border-white/[0.08] bg-[#11141A] p-8 lg:grid-cols-12 lg:p-10"
            >
              <div className="flex flex-col justify-between space-y-6 lg:col-span-5">
                <div>
                  <p className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-[#F06418]">
                    30-DAY SHADOW PILOT · ZERO CUTOVER RISK
                  </p>
                  <h2 className="mt-2 font-display text-3xl font-bold leading-[1.08] tracking-[-0.025em] text-[#F4F5F7] sm:text-4xl">
                    Start with one facility.{" "}
                    <span className="not-italic text-[#F06418]">Keep full source control.</span>
                  </h2>
                  <p className="mt-3 text-sm leading-relaxed text-[#A1A7B3]">
                    Commission Eigenia Airlock alongside your existing OT controls—plus optional{" "}
                    <strong className="font-semibold text-[#F4F5F7]">Eigenia OneWay</strong> telemetry
                    and an interactive{" "}
                    <strong className="font-semibold text-[#F4F5F7]">
                      Eigenia Cyber Digital Twin
                    </strong>{" "}
                    walkthrough of your own plant.
                  </p>
                </div>

                <div className="space-y-2.5 rounded-xl border border-white/[0.08] bg-[#0A0C10] p-5 text-xs text-[#A1A7B3]">
                  <div className="flex items-center gap-2 font-semibold text-[#F4F5F7]">
                    <ShieldCheck className="size-4 text-[#F06418]" />
                    <span>{story.benchmark.packName}</span>
                  </div>
                  <p>{story.benchmark.sizingLabel}</p>
                  <p className="font-mono text-[11px] text-[#E5E7EB]">
                    Install benchmark: {story.benchmark.installBenchmark} · Support:{" "}
                    {story.benchmark.supportBenchmark} · Software: $0 (MPL-2.0)
                  </p>
                  <div className="pt-2">
                    <Link
                      href="/solutions"
                      className="inline-flex items-center gap-1 font-medium text-[#F06418] hover:underline cursor-pointer"
                    >
                      Compare Grid, Factory &amp; Water packs
                      <ArrowRight className="size-3.5" />
                    </Link>
                  </div>
                </div>
              </div>

              <form onSubmit={handlePilotSubmit} className="grid gap-4 sm:grid-cols-2 lg:col-span-7">
                <Field>
                  <FieldLabel htmlFor="pilot-org" className="text-[#D4D8E0]">
                    Organization / Utility Name *
                  </FieldLabel>
                  <Input
                    id="pilot-org"
                    required
                    value={organization}
                    onChange={(e) => setOrganization(e.target.value)}
                    placeholder="e.g., Blue Ridge Electric Cooperative"
                    className="border-white/[0.12] bg-[#0A0C10] text-[#F4F5F7] placeholder:text-[#636A77] focus:border-[#F06418]"
                  />
                </Field>

                <Field>
                  <FieldLabel htmlFor="pilot-name" className="text-[#D4D8E0]">
                    Your Name *
                  </FieldLabel>
                  <Input
                    id="pilot-name"
                    required
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="Full name"
                    className="border-white/[0.12] bg-[#0A0C10] text-[#F4F5F7] placeholder:text-[#636A77] focus:border-[#F06418]"
                  />
                </Field>

                <Field>
                  <FieldLabel htmlFor="pilot-email" className="text-[#D4D8E0]">
                    Work Email *
                  </FieldLabel>
                  <Input
                    id="pilot-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="ops@organization.org"
                    className="border-white/[0.12] bg-[#0A0C10] text-[#F4F5F7] placeholder:text-[#636A77] focus:border-[#F06418]"
                  />
                </Field>

                <Field>
                  <FieldLabel htmlFor="pilot-role" className="text-[#D4D8E0]">
                    Role / Title
                  </FieldLabel>
                  <Input
                    id="pilot-role"
                    value={roleTitle}
                    onChange={(e) => setRoleTitle(e.target.value)}
                    placeholder="OT Director / Plant Manager / CISO"
                    className="border-white/[0.12] bg-[#0A0C10] text-[#F4F5F7] placeholder:text-[#636A77] focus:border-[#F06418]"
                  />
                </Field>

                <Field>
                  <FieldLabel htmlFor="pilot-sites" className="text-[#D4D8E0]">
                    Substations / Plants in Scope
                  </FieldLabel>
                  <Input
                    id="pilot-sites"
                    type="number"
                    min={1}
                    max={500}
                    value={siteCount}
                    onChange={(e) => setSiteCount(e.target.value)}
                    className="border-white/[0.12] bg-[#0A0C10] font-mono text-[#F4F5F7] focus:border-[#F06418]"
                  />
                </Field>

                <Field>
                  <FieldLabel htmlFor="pilot-notes" className="text-[#D4D8E0]">
                    OT Stack / Deployment Preference (Docker, Pi 5, Cloud, Diode, CDT)
                  </FieldLabel>
                  <Input
                    id="pilot-notes"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="e.g., Pi 5 HA rack + Eigenia OneWay + CDT model"
                    className="border-white/[0.12] bg-[#0A0C10] text-[#F4F5F7] placeholder:text-[#636A77] focus:border-[#F06418]"
                  />
                </Field>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 sm:col-span-2">
                  <Button
                    type="submit"
                    disabled={leadMutation.isPending}
                    className="rounded-full bg-[#E05A10] px-6 font-semibold text-white hover:bg-[#F06418] cursor-pointer"
                  >
                    {leadMutation.isPending
                      ? "Submitting Pilot Request..."
                      : "Request 30-Day Shadow Pilot"}
                    <ArrowRight className="ml-1.5 size-4" />
                  </Button>

                  {leadMutation.isSuccess && (
                    <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-400">
                      <CheckCircle2 className="size-4" />
                      Shadow pilot logged. Eigenia commissioning team will respond with your pack.
                    </p>
                  )}

                  {leadMutation.isError && (
                    <p className="text-xs text-red-400">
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

        <WhitepaperDownloadLibrary />
        <AirlockCommercialFooter />
      </ReferenceProvider>
    </div>
  );
}
