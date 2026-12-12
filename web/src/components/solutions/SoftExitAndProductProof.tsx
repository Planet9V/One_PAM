"use client";

import React, { useState } from "react";
import { AlertTriangle, Play, ShieldCheck } from "lucide-react";
import { EigeniaCard } from "@/components/airlock/EigeniaCard";
import { EYEBROW, H2, H2_SUB } from "@/components/airlock/sectionType";
import { PLATE } from "@/components/airlock/ui";
import { useAutoStepInView } from "@/components/airlock/useAutoStepInView";
import {
  DEMO_VIDEO_CLIPS,
  type EditorialVignetteSpec,
} from "@/components/solutions/commercialStoryConfig";
import { Button } from "@/components/ui/button";

const DEMO_SANDBOX_URL =
  process.env.NEXT_PUBLIC_DEMO_SANDBOX_URL || "https://demo.eigenia.nl";

const SOFT_EXIT_STAGES: ReadonlyArray<{
  stage: string;
  blindKillState: string;
  airlockState: string;
}> = [
  {
    stage: "01 · Anomaly Detected",
    blindKillState: "Socket resets silently; zero operator warning.",
    airlockState: "Sentinel flags unapproved breaker/coil sequence.",
  },
  {
    stage: "02 · Dual Warning",
    blindKillState: "Field engineer loses mid-flash register upload.",
    airlockState: "Engineer & shift authorizer alerted inline simultaneously.",
  },
  {
    stage: "03 · Graceful Countdown",
    blindKillState: "PLC or SEL relay enters faulted lock state.",
    airlockState: "Timed window lets engineer close clean transaction.",
  },
  {
    stage: "04 · Step-Up Freeze",
    blindKillState: "Emergency rollback truck roll required at 2 AM.",
    airlockState: "Unsafe writes frozen cleanly; OT connection stays healthy.",
  },
  {
    stage: "05 · Sealed Proof",
    blindKillState: "Fragmented firewall drop log; no session context.",
    airlockState: "Signed .cast / .guac replay + CDT Merkle proof sealed.",
  },
];

/**
 * Interactive Blind-Kill vs. Airlock 5-stage Soft-Exit walkthrough paired with real
 * captured Airlock sandbox videos and two unique sector editorial vignettes on obsidian cards.
 */
export function SoftExitAndProductProof({
  vignettesEyebrow,
  vignettesTitle,
  vignettes,
  embeddedInProof = false,
}: {
  vignettesEyebrow: string;
  vignettesTitle: string;
  vignettes: readonly [EditorialVignetteSpec, EditorialVignetteSpec];
  embeddedInProof?: boolean;
}) {
  const [softExitMode, setSoftExitMode] = useState<"airlock" | "blind">("airlock");
  const {
    containerRef,
    active: selectedClipIdx,
    select: selectClip,
    hoverProps,
  } = useAutoStepInView<HTMLDivElement>({
    count: DEMO_VIDEO_CLIPS.length,
    intervalMs: 8000,
    initialIndex: 0,
    enabled: true,
    loop: true,
  });
  const clip = DEMO_VIDEO_CLIPS[selectedClipIdx] ?? DEMO_VIDEO_CLIPS[0];

  const innerContent = (
    <div className={embeddedInProof ? "space-y-16" : "mx-auto max-w-7xl space-y-20 px-6"}>
      {!embeddedInProof && (
        <div>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <p className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-[#F06418]">
                SEE IT WORK · PHYSICAL SAFETY FIRST
              </p>
              <h2 className="mt-2 font-display text-3xl font-bold leading-[1.08] tracking-[-0.025em] text-[#F4F5F7] sm:text-5xl">
                What happens when a session{" "}
                <span className="not-italic text-[#F06418]">has to end?</span>
              </h2>
              <p className="mt-3 text-base leading-relaxed text-[#A1A7B3]">
                Controls engineers refuse PAM tools that blindly cut connections mid-flash. Airlock
                holds unsafe inputs safely while keeping equipment links healthy.
              </p>
            </div>

            <div className="inline-flex rounded-xl border border-white/[0.08] bg-[#07080A] p-1">
              <button
                type="button"
                onClick={() => setSoftExitMode("blind")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition-colors duration-200 cursor-pointer ${
                  softExitMode === "blind"
                    ? "bg-red-600 text-white"
                    : "text-[#A1A7B3] hover:text-white"
                }`}
              >
                <AlertTriangle className="size-3.5" />
                Run with a blind kill
              </button>
              <button
                type="button"
                onClick={() => setSoftExitMode("airlock")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition-colors duration-200 cursor-pointer ${
                  softExitMode === "airlock"
                    ? "bg-[#E05A10] text-white"
                    : "text-[#A1A7B3] hover:text-white"
                }`}
              >
                <ShieldCheck className="size-3.5" />
                Run with Airlock
              </button>
            </div>
          </div>

          <div className="mt-8 grid gap-3 sm:grid-cols-5">
            {SOFT_EXIT_STAGES.map((item) => {
              const isBlind = softExitMode === "blind";
              return (
                <div
                  key={item.stage}
                  className={`rounded-xl border p-4 transition-colors duration-200 ${
                    isBlind
                      ? "border-red-500/30 bg-red-950/20"
                      : "border-white/[0.09] bg-[#11141A]"
                  }`}
                >
                  <p
                    className={`font-mono text-[10.5px] font-bold uppercase ${
                      isBlind ? "text-red-400" : "text-[#F06418]"
                    }`}
                  >
                    {item.stage}
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-[#E5E7EB]">
                    {isBlind ? item.blindKillState : item.airlockState}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Part 2: Real Captured App Demo Reel */}
        <div
          ref={containerRef}
          {...hoverProps}
          className={`${PLATE} grid items-center gap-8 text-primary lg:grid-cols-12`}
        >
          <div className="space-y-4 lg:col-span-5">
            <p className={EYEBROW}>
              REAL PRODUCT FOOTAGE · NOT CONCEPT ART
            </p>
            <h3 className={H2_SUB}>
              Watch Live Glass &amp; 90-Second Provisioning in action.
            </h3>
            <p className="text-sm font-light leading-relaxed text-secondary">{clip.description}</p>
            <div className="flex flex-col gap-2 pt-1">
              {DEMO_VIDEO_CLIPS.map((c, idx) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => selectClip(idx)}
                  className={`flex cursor-pointer items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-xs transition-colors duration-200 ${
                    selectedClipIdx === idx
                      ? "border-dutchOrange bg-[var(--al-accent-soft)] text-white"
                      : "border-hairline bg-canvas text-secondary hover:border-dutchOrange/40 hover:text-white"
                  }`}
                >
                  <span className="font-semibold">{c.title}</span>
                  <Play className="size-3.5 text-dutchOrange" />
                </button>
              ))}
            </div>
            <div className="pt-2">
              <Button
                asChild
                size="sm"
                className="rounded-full bg-dutchOrange px-5 font-semibold text-white transition-all duration-300 ease-spring hover:bg-dutchOrange-600 cursor-pointer"
              >
                <a href={`${DEMO_SANDBOX_URL}/graph`} target="_blank" rel="noreferrer">
                  Try Live Interactive Demo (/graph)
                </a>
              </Button>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-hairline bg-black lg:col-span-7">
            <video
              key={clip.videoSrc}
              src={clip.videoSrc}
              autoPlay
              muted
              loop
              playsInline
              controls
              className="aspect-[16/10] w-full object-cover"
            />
          </div>
        </div>

        {/* Part 3: Two Unique Editorial Vignettes */}
        <div>
          <p className={EYEBROW}>{vignettesEyebrow}</p>
          <h3 className={`mt-2 max-w-2xl ${H2}`}>{vignettesTitle}</h3>
          <div className="mt-8 grid gap-6 md:grid-cols-2">
            {vignettes.map((vig) => (
              <EigeniaCard
                key={vig.title}
                as="article"
                hoverEffect
                spotlight
                innerClassName="overflow-hidden"
              >
                <div className="relative z-10 aspect-[16/10] overflow-hidden bg-canvas">
                  <img
                    src={vig.imageSrc}
                    alt={vig.imageAlt}
                    className="h-full w-full object-cover transition-transform duration-500 ease-spring group-hover/plate:scale-[1.03]"
                  />
                </div>
                <div className="relative z-10 p-6">
                  <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.18em] text-dutchOrange">
                    {vig.eyebrow}
                  </p>
                  <h4 className="mt-2 font-sans text-xl font-semibold tracking-tight text-primary">
                    {vig.title}
                  </h4>
                  <p className="mt-2 text-sm font-light leading-relaxed text-secondary">
                    {vig.description}
                  </p>
                </div>
              </EigeniaCard>
            ))}
          </div>
        </div>
      </div>
  );

  if (embeddedInProof) {
    return innerContent;
  }

  return (
    <section
      id="proof"
      className="border-b border-white/[0.08] bg-[#0C0E12] py-24 text-[#F4F5F7]"
    >
      {innerContent}
    </section>
  );
}
