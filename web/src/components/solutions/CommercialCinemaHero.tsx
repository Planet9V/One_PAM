"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { BookOpen, Monitor, Pause, Play, ShieldCheck } from "lucide-react";
import { AirlockConsole } from "@/components/airlock/AirlockConsole";
import { HERO_SERIF, HERO_TYPE } from "@/components/airlock/sectionType";
import { SEG, SEG_BTN } from "@/components/airlock/ui";
import { AmbientHeroMedia } from "@/components/solutions/AmbientHeroMedia";
import type { CommercialStoryProfile } from "@/components/solutions/commercialStoryConfig";
import { Button } from "@/components/ui/button";

function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = String(Math.floor(clamped / 60)).padStart(2, "0");
  const secs = String(clamped % 60).padStart(2, "0");
  return `${mins}:${secs} left`;
}

type HeroRightMode = "console" | "live_glass";

interface CommercialCinemaHeroProps {
  profile: CommercialStoryProfile;
  navLinks: ReadonlyArray<{ label: string; href: string }>;
  onPrimaryCta: () => void;
  onSecondaryCta: () => void;
  onPilotCta: () => void;
  backHref?: string;
}

/**
 * Renders the unified Obsidian Nocturnal Cinema hero: ambient motion canvas paired with
 * Eigenia's upright Bitstream Charter hero typography, direct link to `/airlock/whitepaper`,
 * and an interactive dual-view right stage defaulting to Eigenia's 3-scene AirlockConsole
 * alongside the Operator Live Glass countdown control card.
 */
export function CommercialCinemaHero({
  profile,
  navLinks,
  onPrimaryCta,
  onSecondaryCta,
  onPilotCta,
  backHref,
}: CommercialCinemaHeroProps) {
  const [rightMode, setRightMode] = useState<HeroRightMode>("console");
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
    <section className="relative flex min-h-[760px] flex-col justify-between overflow-hidden border-b border-hairline bg-canvas text-primary">
      <AmbientHeroMedia
        imageSrc={profile.heroImageSrc}
        imageAlt={profile.heroImageAlt}
        videoSrc={profile.heroVideoSrc}
      />

      {/* Minimal Floating Pill Navigation */}
      <header className="relative z-20 mx-auto mt-5 w-full max-w-7xl px-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-hairline bg-canvas/85 px-5 py-3 backdrop-blur-xl shadow-plate md:rounded-full">
          <div className="flex items-center gap-3">
            {backHref ? (
              <Link
                href={backHref}
                className="font-mono text-xs text-secondary transition-colors duration-200 hover:text-white cursor-pointer"
              >
                ← All Sectors
              </Link>
            ) : null}
            <div className="flex items-center gap-2.5">
              <span className="size-2.5 rounded-full bg-dutchOrange shadow-[0_0_12px_rgba(240,100,24,0.85)]" />
              <span className="font-sans text-sm font-semibold tracking-tight text-primary">
                {profile.brandTitle}
              </span>
            </div>
          </div>

          <nav className="hidden items-center gap-7 text-xs font-medium text-secondary md:flex">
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
              className="rounded-full bg-dutchOrange px-5 text-xs font-semibold text-white transition-all duration-300 ease-spring hover:bg-dutchOrange-600 cursor-pointer"
            >
              Start 30-Day Pilot
            </Button>
          </div>
        </div>
      </header>

      {/* Editorial Narrative + Active Auto-Stepping AirlockConsole / Live Glass */}
      <div className="relative z-10 mx-auto grid w-full max-w-7xl items-center gap-10 px-4 pb-16 pt-14 sm:px-6 lg:grid-cols-12">
        <div className="min-w-0 space-y-6 lg:col-span-6">
          <p className={HERO_TYPE.eyebrow}>{profile.eyebrow}</p>
          <h1 className={HERO_TYPE.title} style={HERO_SERIF}>
            {profile.headlineLead}{" "}
            <span className="not-italic text-dutchOrange">{profile.headlineItalic}</span>
          </h1>
          <p className={HERO_TYPE.subtitle}>{profile.heroLede}</p>

          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            <Button
              type="button"
              size="lg"
              onClick={onPrimaryCta}
              className="rounded-full bg-dutchOrange px-5 text-sm font-semibold text-white transition-all duration-300 ease-spring hover:bg-dutchOrange-600 cursor-pointer"
            >
              {profile.primaryCtaLabel}
            </Button>
            <Link
              href="/airlock/whitepaper"
              className="inline-flex h-11 items-center gap-2 rounded-full border border-white/20 bg-white/[0.05] px-5 text-sm font-semibold text-primary backdrop-blur-md transition-all duration-300 ease-out-soft hover:border-dutchOrange hover:bg-white/[0.09] cursor-pointer"
            >
              <BookOpen className="size-4 text-dutchOrange" />
              Read the whitepaper
            </Link>
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="rounded-full border border-hairline bg-surface/75 px-4 text-sm font-semibold text-secondary backdrop-blur-md hover:border-white/30 hover:text-white cursor-pointer"
              onClick={onSecondaryCta}
            >
              {profile.secondaryCtaLabel}
            </Button>
          </div>
          <p className="font-mono text-[11.5px] text-muted">{profile.quietTrustNote}</p>
        </div>

        {/* Interactive Dual-Mode Right Stage: AirlockConsole (Default) + Live Glass Switch */}
        <div className="min-w-0 space-y-3 lg:col-span-6">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <div className={`${SEG} max-w-full flex-wrap`} role="tablist" aria-label="Hero product view switcher">
              <button
                type="button"
                role="tab"
                aria-selected={rightMode === "console"}
                aria-pressed={rightMode === "console"}
                onClick={() => setRightMode("console")}
                className={`${SEG_BTN} inline-flex items-center gap-1.5 text-xs`}
              >
                <Monitor className="size-3.5 text-dutchOrange" />
                Live Product Console
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={rightMode === "live_glass"}
                aria-pressed={rightMode === "live_glass"}
                onClick={() => setRightMode("live_glass")}
                className={`${SEG_BTN} inline-flex items-center gap-1.5 text-xs`}
              >
                <ShieldCheck className="size-3.5 text-dutchOrange" />
                Live Glass Card
              </button>
            </div>
            <span className="hidden font-mono text-[10.5px] text-muted sm:inline">
              {rightMode === "console" ? "Auto-stepping 3 live scenes" : "Operator override active"}
            </span>
          </div>

          {rightMode === "console" ? (
            <div className="tr-in">
              <AirlockConsole />
            </div>
          ) : (
            <div
              className={`tr-in rounded-[1.5rem] border p-6 backdrop-blur-2xl transition-colors duration-300 shadow-plate ${
                isFrozen
                  ? "border-dutchOrange/70 bg-[#1A100B]/95"
                  : "border-hairline bg-surface/95"
              }`}
            >
              <div className="flex items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-[0.14em]">
                <span
                  className={`inline-flex items-center gap-2 ${
                    isFrozen ? "text-dutchOrange" : "text-success"
                  }`}
                >
                  <span className="size-2 rounded-full bg-current shadow-[0_0_10px_currentColor]" />
                  {isFrozen ? "STEP-UP FREEZE · OUTPUT HELD SAFE" : "LIVE AIRLOCK SESSION"}
                </span>
                <span className="rounded-full border border-hairline bg-subtle px-2.5 py-1 text-xs font-semibold text-primary">
                  {formatCountdown(secondsLeft)}
                </span>
              </div>

              <div className="mt-4 flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-sans text-xl font-semibold tracking-tight text-primary">
                    {profile.liveGlass.assetTitle}
                  </h2>
                  <p className="mt-1 text-xs text-secondary">{profile.liveGlass.vendorLine}</p>
                </div>
                <ShieldCheck className="size-5 shrink-0 text-dutchOrange" />
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hairline bg-canvas/90 px-3.5 py-2.5 font-mono text-xs text-primary">
                <span>
                  {isFrozen ? profile.liveGlass.frozenAction : profile.liveGlass.activeAction}
                </span>
                <span className="text-success">{profile.liveGlass.standingText}</span>
              </div>

              <div className="mt-4 grid grid-cols-12 gap-2.5">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsFrozen((prev) => !prev)}
                  className={`col-span-8 h-10 text-xs font-semibold cursor-pointer ${
                    isFrozen
                      ? "border-success/50 bg-success-soft text-success hover:bg-success/20"
                      : "border-dutchOrange/50 bg-[var(--al-accent-soft)] text-dutchOrange-300 hover:bg-dutchOrange/25"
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
                  className="col-span-4 h-10 border-hairline bg-subtle text-xs font-semibold text-primary hover:border-dutchOrange/50 cursor-pointer"
                >
                  +15 Min
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
