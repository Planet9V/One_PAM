"use client";

import React from "react";
import Link from "next/link";
import { ScrollProgressHairline } from "@/components/shared/ScrollProgressHairline";
import { Button } from "@/components/ui/button";

export interface CommercialTopNavProps {
  activePath?: "/solutions" | "/compare" | "/whitepaper";
  pilotHref?: string;
}

/**
 * Shared floating obsidian pill navigation bar used on `/compare` and `/whitepaper`.
 * Keeps top navigation distraction-free with a single `Start 30-Day Pilot` action.
 */
export function CommercialTopNav({
  activePath,
  pilotHref = "/solutions/electric-coop#pilot-section",
}: CommercialTopNavProps) {
  const navLinks = [
    { label: "Overview", href: "/solutions", match: "/solutions" },
    { label: "Architecture", href: "/solutions#what-is-pam" },
    { label: "3D Cyber Twin", href: "/solutions#cdt-stage" },
    { label: "Compare", href: "/compare", match: "/compare" },
    { label: "Whitepaper", href: "/airlock/whitepaper", match: "/whitepaper" },
  ] as const;

  return (
    <header className="sticky top-4 z-40 mx-auto w-full max-w-7xl px-6 pt-4 print:hidden">
      <div className="al-anamorphic-streak relative flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.1] bg-[#07080A]/85 px-5 py-3 backdrop-blur-xl shadow-[0_18px_48px_-16px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.08)] md:rounded-full">
        <Link href="/solutions" className="flex items-center gap-2.5 cursor-pointer">
          <span className="al-beacon-orange size-2.5 rounded-full bg-[#F06418]" />
          <span className="font-display text-sm font-semibold tracking-tight text-[#F4F5F7]">
            Eigenia Airlock
          </span>
        </Link>

        <nav className="hidden items-center gap-7 text-xs font-medium md:flex">
          {navLinks.map((item) => {
            const isActive = "match" in item && item.match === activePath;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`transition-colors duration-200 cursor-pointer ${
                  isActive ? "text-[#F06418]" : "text-[#A1A7B3] hover:text-white"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center">
          <Button
            asChild
            size="sm"
            className="al-cta-sheen rounded-full bg-[#E05A10] px-5 text-xs font-semibold text-white hover:bg-[#F06418] cursor-pointer"
          >
            <Link href={pilotHref}>Start 30-Day Pilot</Link>
          </Button>
        </div>
        <ScrollProgressHairline placement="embedded" />
      </div>
    </header>
  );
}
