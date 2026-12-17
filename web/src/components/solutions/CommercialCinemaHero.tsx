"use client";

import React from "react";
import Link from "next/link";
import { BookOpen } from "lucide-react";
import { AirlockConsole } from "@/components/airlock/AirlockConsole";
import { HERO_SERIF, HERO_TYPE } from "@/components/airlock/sectionType";
import { ScrollProgressHairline } from "@/components/shared/ScrollProgressHairline";
import { AmbientHeroMedia } from "@/components/solutions/AmbientHeroMedia";
import type { CommercialStoryProfile } from "@/components/solutions/commercialStoryConfig";
import { Button } from "@/components/ui/button";

interface CommercialCinemaHeroProps {
  profile: CommercialStoryProfile;
  navLinks: ReadonlyArray<{ label: string; href: string }>;
  onPrimaryCta: () => void;
  onSecondaryCta?: () => void;
  onPilotCta: () => void;
  backHref?: string;
}

/**
 * Renders the pure Eigenia Nocturnal Cinema hero: floating pill navigation,
 * upright Bitstream Charter display headline, two clear pill CTAs, and the
 * 4-scene AirlockConsole glass centerpiece.
 */
export function CommercialCinemaHero({
  profile,
  navLinks,
  onPrimaryCta,
  onPilotCta,
  backHref,
}: CommercialCinemaHeroProps) {
  return (
    <section className="relative flex min-h-[740px] flex-col justify-between overflow-hidden border-b border-hairline bg-canvas text-primary">
      <ScrollProgressHairline placement="fixed" />
      <AmbientHeroMedia
        imageSrc={profile.heroImageSrc}
        imageAlt={profile.heroImageAlt}
        videoSrc={profile.heroVideoSrc}
      />

      {/* Minimal Floating Pill Navigation */}
      <header className="relative z-20 mx-auto mt-5 w-full max-w-7xl px-4 sm:px-6">
        <div className="al-anamorphic-streak flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-hairline bg-canvas/85 px-5 py-3 backdrop-blur-xl shadow-[0_18px_48px_-16px_rgba(0,0,0,0.65),inset_0_1px_0_var(--bezel-highlight)] md:rounded-full">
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
              <span className="al-beacon-orange size-2.5 rounded-full bg-dutchOrange" />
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

      {/* Editorial Narrative + Pure 4-Scene AirlockConsole Stage */}
      <div className="relative z-10 mx-auto grid w-full max-w-7xl items-center gap-10 px-4 pb-16 pt-14 sm:px-6 lg:grid-cols-12">
        <div className="al-hero-stagger min-w-0 space-y-6 lg:col-span-6">
          <p className={HERO_TYPE.eyebrow}>{profile.eyebrow}</p>
          <h1 className={HERO_TYPE.title} style={HERO_SERIF}>
            {profile.headlineLead}{" "}
            <span className="not-italic text-dutchOrange">{profile.headlineItalic}</span>
          </h1>
          <p className={HERO_TYPE.subtitle}>{profile.heroLede}</p>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Button
              type="button"
              size="lg"
              onClick={onPrimaryCta}
              className="al-cta-sheen rounded-full bg-dutchOrange px-6 text-sm font-semibold text-white transition-all duration-300 ease-spring hover:bg-dutchOrange-600 cursor-pointer"
            >
              {profile.primaryCtaLabel}
            </Button>
            <Link
              href="/airlock/whitepaper"
              className="inline-flex h-11 items-center gap-2 rounded-full border border-white/20 bg-white/[0.05] px-5 text-sm font-semibold text-primary backdrop-blur-md transition-all duration-300 ease-out-soft hover:border-dutchOrange hover:bg-white/[0.09] active:scale-[0.985] cursor-pointer"
            >
              <BookOpen className="size-4 text-dutchOrange" />
              Read the whitepaper
            </Link>
          </div>

          <p className="font-mono text-[11.5px] text-muted">{profile.quietTrustNote}</p>
        </div>

        <div className="al-stage-reveal min-w-0 lg:col-span-6">
          <AirlockConsole />
        </div>
      </div>
    </section>
  );
}
