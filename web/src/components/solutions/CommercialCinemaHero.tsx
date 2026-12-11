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
  signInHref?: string;
  backHref?: string;
}

/**
 * Renders Concept A ("Nocturnal Cinema"): full-bleed ambient hero media with a warm
 * editorial serif headline and an interactive Live Glass session safety card.
 */
export function CommercialCinemaHero({
  profile,
  navLinks,
  onPrimaryCta,
  onSecondaryCta,
  onPilotCta,
  signInHref = "/login",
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
    <section className="relative flex min-h-[780px] flex-col justify-between overflow-hidden border-b border-hairline bg-[#090b0e] text-[#f7f3ed]">
      <AmbientHeroMedia
        imageSrc={profile.heroImageSrc}
        imageAlt={profile.heroImageAlt}
        videoSrc={profile.heroVideoSrc}
      />

      {/* Minimal Floating Pill Navigation */}
      <header className="relative z-20 mx-auto mt-5 w-full max-w-7xl px-6">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-full border border-white/10 bg-[#090b0e]/75 px-5 py-3 backdrop-blur-xl">
          <div className="flex items-center gap-3">
            {backHref ? (
              <Link
                href={backHref}
                className="font-mono text-xs text-zinc-400 transition hover:text-white"
              >
                ← All Sectors
              </Link>
            ) : null}
            <div className="flex items-center gap-2.5">
              <span className="size-2.5 rounded-full bg-dutchOrange shadow-[0_0_12px_rgba(224,90,16,0.9)]" />
              <span className="text-sm font-semibold tracking-tight text-white">
                {profile.brandTitle}
              </span>
              <span className="hidden font-mono text-[11px] text-zinc-400 sm:inline">
                {profile.domainHost}
              </span>
            </div>
          </div>

          <nav className="hidden items-center gap-7 text-xs font-medium text-zinc-300 md:flex">
            {navLinks.map((item) => (
              <a key={item.href} href={item.href} className="transition hover:text-white">
                {item.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-4">
            <Link
              href={signInHref}
              className="text-xs font-medium text-zinc-400 transition hover:text-white"
            >
              Sign In
            </Link>
            <Button type="button" size="sm" onClick={onPilotCta}>
              Start 30-Day Pilot
            </Button>
          </div>
        </div>
      </header>

      {/* Editorial Narrative + Floating Live Glass Card */}
      <div className="relative z-10 mx-auto grid w-full max-w-7xl items-end gap-10 px-6 pb-16 pt-20 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-[#e5a952]">
            {profile.eyebrow}
          </p>
          <h1 className="font-serif text-5xl font-normal leading-[0.98] tracking-tight text-[#f7f3ed] sm:text-6xl lg:text-[4.5rem]">
            {profile.headlineLead}{" "}
            <span className="not-italic text-[#e5a952]">{profile.headlineItalic}</span>
          </h1>
          <p className="max-w-xl text-base font-light leading-relaxed text-[#c8c0b4] sm:text-lg">
            {profile.heroLede}
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button type="button" size="lg" onClick={onPrimaryCta}>
              {profile.primaryCtaLabel}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="border-white/15 bg-white/5 text-white backdrop-blur-md hover:border-[#e5a952]/50 hover:bg-white/10"
              onClick={onSecondaryCta}
            >
              {profile.secondaryCtaLabel}
            </Button>
          </div>
          <p className="font-mono text-[11.5px] text-zinc-400">{profile.quietTrustNote}</p>
        </div>

        {/* Floating Live Glass Card */}
        <div className="lg:col-span-5">
          <div
            className={`rounded-2xl border p-6 backdrop-blur-2xl transition-colors duration-300 shadow-[0_30px_70px_rgba(0,0,0,0.65)] ${
              isFrozen
                ? "border-[#e5a952]/80 bg-[#1c160e]/85"
                : "border-[#e5a952]/30 bg-[#101319]/80"
            }`}
          >
            <div className="flex items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-[0.14em]">
              <span
                className={`inline-flex items-center gap-2 ${
                  isFrozen ? "text-[#e5a952]" : "text-emerald-400"
                }`}
              >
                <span className="size-2 rounded-full bg-current shadow-[0_0_10px_currentColor]" />
                {isFrozen ? "STEP-UP FREEZE · OUTPUT HELD SAFE" : "LIVE AIRLOCK SESSION"}
              </span>
              <span className="rounded-full bg-white/10 px-2.5 py-1 text-xs font-semibold text-white">
                {formatCountdown(secondsLeft)}
              </span>
            </div>

            <div className="mt-4 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-semibold tracking-tight text-white">
                  {profile.liveGlass.assetTitle}
                </h2>
                <p className="mt-1 text-xs text-zinc-300">{profile.liveGlass.vendorLine}</p>
              </div>
              <ShieldCheck
                className={`size-5 shrink-0 ${
                  isFrozen ? "text-[#e5a952]" : "text-dutchOrange"
                }`}
              />
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 font-mono text-xs text-zinc-200">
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
                className={`col-span-8 h-10 text-xs font-semibold ${
                  isFrozen
                    ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                    : "border-dutchOrange/60 bg-dutchOrange/15 text-[#ffbe99] hover:bg-dutchOrange/25"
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
                className="col-span-4 h-10 border-white/15 bg-white/5 text-xs font-semibold text-white hover:bg-white/10"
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
