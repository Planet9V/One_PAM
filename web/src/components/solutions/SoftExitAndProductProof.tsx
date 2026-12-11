"use client";

import React, { useState } from "react";
import { AlertTriangle, Play, ShieldCheck } from "lucide-react";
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
 * captured Airlock sandbox videos and two unique sector editorial vignettes.
 */
export function SoftExitAndProductProof({
  vignettesEyebrow,
  vignettesTitle,
  vignettes,
}: {
  vignettesEyebrow: string;
  vignettesTitle: string;
  vignettes: readonly [EditorialVignetteSpec, EditorialVignetteSpec];
}) {
  const [softExitMode, setSoftExitMode] = useState<"airlock" | "blind">("airlock");
  const [selectedClipIdx, setSelectedClipIdx] = useState(0);
  const clip = DEMO_VIDEO_CLIPS[selectedClipIdx] ?? DEMO_VIDEO_CLIPS[0];

  return (
    <section
      id="soft-exit"
      className="border-b border-[#e4ddd2] bg-[#faf8f5] py-20 text-[#181614]"
    >
      <div className="mx-auto max-w-6xl space-y-20 px-6">
        {/* Part 1: Playable Blind-Kill vs. Airlock Soft-Exit */}
        <div>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[#c64405]">
                SEE IT WORK · PHYSICAL SAFETY FIRST
              </p>
              <h2 className="mt-2 font-serif text-4xl font-normal leading-[1.06] tracking-tight text-[#141210] sm:text-5xl">
                What happens when a session{" "}
                <span className="not-italic text-[#c64405]">has to end?</span>
              </h2>
              <p className="mt-3 text-base leading-relaxed text-[#524d47]">
                Controls engineers refuse PAM tools that blindly cut connections mid-flash. Airlock
                holds unsafe inputs safely while keeping equipment links healthy.
              </p>
            </div>

            <div className="inline-flex rounded-xl border border-[#e4ddd2] bg-[#f2ede4] p-1">
              <button
                type="button"
                onClick={() => setSoftExitMode("blind")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition ${
                  softExitMode === "blind"
                    ? "bg-[#b42318] text-white shadow-sm"
                    : "text-[#524d47] hover:text-[#141210]"
                }`}
              >
                <AlertTriangle className="size-3.5" />
                Run with a blind kill
              </button>
              <button
                type="button"
                onClick={() => setSoftExitMode("airlock")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition ${
                  softExitMode === "airlock"
                    ? "bg-[#c64405] text-white shadow-sm"
                    : "text-[#524d47] hover:text-[#141210]"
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
                  className={`rounded-xl border p-4 transition ${
                    isBlind
                      ? "border-[#fecdca] bg-[#fef3f2]"
                      : "border-[#f3d4c2] bg-white shadow-sm"
                  }`}
                >
                  <p
                    className={`font-mono text-[10.5px] font-bold uppercase ${
                      isBlind ? "text-[#b42318]" : "text-[#c64405]"
                    }`}
                  >
                    {item.stage}
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-[#181614]">
                    {isBlind ? item.blindKillState : item.airlockState}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Part 2: Real Captured App Demo Reel */}
        <div className="grid items-center gap-8 rounded-2xl border border-[#e4ddd2] bg-[#141210] p-6 text-white sm:p-8 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-5">
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#e5a952]">
              REAL PRODUCT FOOTAGE · NOT CONCEPT ART
            </p>
            <h3 className="font-serif text-3xl font-normal leading-tight">
              Watch Live Glass &amp; 90-Second Provisioning in action.
            </h3>
            <p className="text-sm leading-relaxed text-zinc-300">{clip.description}</p>
            <div className="flex flex-col gap-2 pt-1">
              {DEMO_VIDEO_CLIPS.map((c, idx) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedClipIdx(idx)}
                  className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-xs transition ${
                    selectedClipIdx === idx
                      ? "border-[#e05a10] bg-[#e05a10]/15 text-white"
                      : "border-white/10 bg-white/[0.04] text-zinc-300 hover:border-white/25"
                  }`}
                >
                  <span className="font-semibold">{c.title}</span>
                  <Play className="size-3.5 text-[#e5a952]" />
                </button>
              ))}
            </div>
            <div className="pt-2">
              <Button asChild size="sm">
                <a href={`${DEMO_SANDBOX_URL}/graph`} target="_blank" rel="noreferrer">
                  Try Live Interactive Demo (/graph)
                </a>
              </Button>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-white/15 bg-black lg:col-span-7">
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
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[#c64405]">
            {vignettesEyebrow}
          </p>
          <h3 className="mt-2 max-w-2xl font-serif text-3xl font-normal leading-tight text-[#141210] sm:text-4xl">
            {vignettesTitle}
          </h3>
          <div className="mt-8 grid gap-6 md:grid-cols-2">
            {vignettes.map((vig) => (
              <article
                key={vig.title}
                className="group overflow-hidden rounded-2xl border border-[#e4ddd2] bg-white shadow-[0_10px_30px_-10px_rgba(24,24,27,0.06)] transition hover:-translate-y-1"
              >
                <div className="aspect-[16/10] overflow-hidden bg-[#141210]">
                  <img
                    src={vig.imageSrc}
                    alt={vig.imageAlt}
                    className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                  />
                </div>
                <div className="p-7">
                  <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.18em] text-[#c64405]">
                    {vig.eyebrow}
                  </p>
                  <h4 className="mt-2 font-serif text-2xl font-normal text-[#141210]">
                    {vig.title}
                  </h4>
                  <p className="mt-2.5 text-sm leading-relaxed text-[#524d47]">
                    {vig.description}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
