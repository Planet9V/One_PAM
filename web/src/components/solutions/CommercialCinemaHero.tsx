"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Pause, Play, ShieldCheck } from "lucide-react";
import { AmbientHeroMedia } from "@/components/solutions/AmbientHeroMedia";
import type { CommercialStoryProfile } from "@/components/solutions/commercialStoryConfig";
import { Button } from "@/components/ui/button";

function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = String(Math.floor(clamped / 60)).padStart(2, "0");
  const secs = String(clamped % 60).padStart(2, "0");
  return `${mins}:${secs} left`;
}

interface CommercialCinemaHeroProps {
  profile: CommercialStoryProfile;
  navLinks: ReadonlyArray<{ label: string; href: string }>;
  onPrimaryCta: () => void;
  onSecondaryCta: () => void;
  onPilotCta: () => void;
  backHref?: string;
}

/**
 * Renders the unified Obsidian Nocturnal Cinema hero: full-bleed ambient media paired
 * with architectural Space Grotesk display typography and an interactive Live Glass card.
 */
export function CommercialCinemaHero({
  profile,
  navLinks,
  onPrimaryCta,
  onSecondaryCta,
  onPilotCta,
  backHref,
}: CommercialCinemaHeroProps) {
  const [secondsLeft, setSecondsLeft] = useState(profile.liveGlass.initialSeconds);
  const [isFrozen, setIsFrozen] = useState(false);

  useEffect(() => {
    setSecondsLeft(profile.liveGlass.initialSeconds);
    setIsFrozen(false);
  }, [profile.key, profile.liveGlass.initialSeconds]);

  useEffect(() => {
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => (!isFrozen && prev > 0 ? prev - 1 : prev));
    }, 1000);
    return () => window.clearInterval(id);
  }, [isFrozen]);

  return (
    <section className="relative flex min-h-[780px] flex-col justify-between overflow-hidden border-b border-white/[0.08] bg-[#07080A] text-[#F4F5F7]">
      <AmbientHeroMedia
        imageSrc={profile.heroImageSrc}
        imageAlt={profile.heroImageAlt}
        videoSrc={profile.heroVideoSrc}
      />

      {/* Minimal Floating Pill Navigation */}
      <header className="relative z-20 mx-auto mt-5 w-full max-w-7xl px-6">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.1] bg-[#07080A]/80 px-5 py-3 backdrop-blur-xl md:rounded-full">
          <div className="flex items-center gap-3">
            {backHref ? (
              <Link
                href={backHref}
                className="font-mono text-xs text-[#A1A7B3] transition-colors duration-200 hover:text-white cursor-pointer"
              >
                ← All Sectors
              </Link>
            ) : null}
            <div className="flex items-center gap-2.5">
              <span className="size-2.5 rounded-full bg-[#F06418] shadow-[0_0_12px_rgba(240,100,24,0.85)]" />
              <span className="font-display text-sm font-semibold tracking-tight text-[#F4F5F7]">
                {profile.brandTitle}
              </span>
            </div>
          </div>

          <nav className="hidden items-center gap-7 text-xs font-medium text-[#A1A7B3] md:flex">
            {navLinks.map((item) =>
              item.href.startsWith("/") ? (
                <Link
                  key={item.href}
                  href={item.href}
                  className="transition-colors duration-200 hover:text-white cursor-pointer"
                >
                  {item.label}
                </Link>
              ) : (
                <a
                  key={item.href}
                  href={item.href}
                  className="transition-colors duration-200 hover:text-white cursor-pointer"
                >
                  {item.label}
                </a>
              )
            )}
          </nav>

          <div className="flex items-center">
            <Button
              type="button"
              size="sm"
              onClick={onPilotCta}
              className="rounded-full bg-[#E05A10] px-5 text-xs font-semibold text-white hover:bg-[#F06418] cursor-pointer"
            >
              Start 30-Day Pilot
            </Button>
          </div>
        </div>
      </header>

      {/* Editorial Narrative + Floating Live Glass Card */}
      <div className="relative z-10 mx-auto grid w-full max-w-7xl items-end gap-10 px-6 pb-16 pt-20 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-[#F06418]">
            {profile.eyebrow}
          </p>
          <h1 className="font-display text-4xl font-bold leading-[1.04] tracking-[-0.03em] text-[#F4F5F7] sm:text-5xl lg:text-[3.75rem]">
            {profile.headlineLead}{" "}
            <span className="not-italic text-[#F06418]">{profile.headlineItalic}</span>
          </h1>
          <p className="max-w-xl text-base leading-relaxed text-[#A1A7B3] sm:text-lg">
            {profile.heroLede}
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button
              type="button"
              size="lg"
              onClick={onPrimaryCta}
              className="rounded-full bg-[#E05A10] px-6 font-semibold text-white hover:bg-[#F06418] cursor-pointer"
            >
              {profile.primaryCtaLabel}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="rounded-full border border-white/15 bg-white/[0.04] px-6 font-semibold text-[#F4F5F7] backdrop-blur-md hover:border-white/30 hover:bg-white/[0.08] cursor-pointer"
              onClick={onSecondaryCta}
            >
              {profile.secondaryCtaLabel}
            </Button>
          </div>
          <p className="font-mono text-[11.5px] text-[#737A87]">{profile.quietTrustNote}</p>
        </div>

        {/* Floating Live Glass Card */}
        <div className="lg:col-span-5">
          <div
            className={`rounded-2xl border p-6 backdrop-blur-2xl transition-colors duration-300 shadow-[0_30px_70px_rgba(0,0,0,0.65)] ${
              isFrozen
                ? "border-[#F06418]/70 bg-[#1A100B]/90"
                : "border-white/[0.12] bg-[#11141A]/85"
            }`}
          >
            <div className="flex items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-[0.14em]">
              <span
                className={`inline-flex items-center gap-2 ${
                  isFrozen ? "text-[#F06418]" : "text-emerald-400"
                }`}
              >
                <span className="size-2 rounded-full bg-current shadow-[0_0_10px_currentColor]" />
                {isFrozen ? "STEP-UP FREEZE · OUTPUT HELD SAFE" : "LIVE AIRLOCK SESSION"}
              </span>
              <span className="rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-xs font-semibold text-[#F4F5F7]">
                {formatCountdown(secondsLeft)}
              </span>
            </div>

            <div className="mt-4 flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-semibold tracking-[-0.02em] text-[#F4F5F7]">
                  {profile.liveGlass.assetTitle}
                </h2>
                <p className="mt-1 text-xs text-[#A1A7B3]">{profile.liveGlass.vendorLine}</p>
              </div>
              <ShieldCheck className="size-5 shrink-0 text-[#F06418]" />
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#0A0C10]/90 px-3.5 py-2.5 font-mono text-xs text-[#E5E7EB]">
              <span>
                {isFrozen ? profile.liveGlass.frozenAction : profile.liveGlass.activeAction}
              </span>
              <span className="text-emerald-400">{profile.liveGlass.standingText}</span>
            </div>

            <div className="mt-4 grid grid-cols-12 gap-2.5">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsFrozen((prev) => !prev)}
                className={`col-span-8 h-10 text-xs font-semibold cursor-pointer ${
                  isFrozen
                    ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                    : "border-[#F06418]/50 bg-[#E05A10]/15 text-[#FF9D6E] hover:bg-[#E05A10]/25"
                }`}
              >
                {isFrozen ? (
                  <>
                    <Play className="size-3.5" data-icon="inline-start" />
                    Resume Safely
                  </>
                ) : (
                  <>
                    <Pause className="size-3.5" data-icon="inline-start" />
                    Pause Safely (Soft-Freeze)
                  </>
                )}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setSecondsLeft((prev) => prev + 900)}
                className="col-span-4 h-10 border-white/15 bg-white/[0.05] text-xs font-semibold text-[#F4F5F7] hover:bg-white/[0.1] cursor-pointer"
              >
                +15 Min
              </Button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
