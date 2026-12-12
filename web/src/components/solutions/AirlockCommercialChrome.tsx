"use client";

import React from "react";
import Link from "next/link";
import { Moon, ShieldCheck, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTheme } from "@/context/ThemeContext";

const DEMO_SANDBOX_URL =
  process.env.NEXT_PUBLIC_DEMO_SANDBOX_URL || "https://demo.eigenia.nl";

export function CommercialThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={toggleTheme}
      aria-label="Toggle color theme"
      title={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
    >
      {theme === "dark" ? <Sun className="size-3.5" /> : <Moon className="size-3.5" />}
    </Button>
  );
}

export function AirlockHeroVisual({ verticalLabel }: { verticalLabel?: string }) {
  const label = verticalLabel || "Eigenia Airlock Sovereign Choke Point";
  return (
    <div
      role="img"
      aria-label={`${label} — Access Map Choke Point Architecture`}
      className="overflow-hidden rounded-lg border border-hairline bg-canvas p-3"
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-muted">
        <span className="truncate">{label} · Live Control Architecture</span>
        <span className="shrink-0 text-emerald-500">0 Standing OT Creds</span>
      </div>
      <svg viewBox="0 0 680 180" className="h-auto w-full">
        <defs>
          <linearGradient id="airlockGlow" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#e05a10" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#10b981" stopOpacity="0.12" />
          </linearGradient>
        </defs>
        <rect
          x="8"
          y="16"
          width="172"
          height="148"
          rx="10"
          fill="#0f172a"
          stroke="#334155"
          strokeWidth="1.5"
        />
        <text x="22" y="42" fill="#f8fafc" fontSize="12" fontWeight="700">
          Identity &amp; Vendor Edge
        </text>
        <text x="22" y="64" fill="#cbd5e1" fontSize="10.5">
          • FIDO2 Passkey + TOTP
        </text>
        <text x="22" y="84" fill="#cbd5e1" fontSize="10.5">
          • 4-Eyes / Ticket Approval
        </text>
        <text x="22" y="104" fill="#cbd5e1" fontSize="10.5">
          • Single-Use Vendor /share
        </text>
        <text x="22" y="138" fill="#34d399" fontSize="10.5" fontWeight="600">
          Zero VPN / Direct Target IP
        </text>

        <line
          x1="180"
          y1="90"
          x2="218"
          y2="90"
          stroke="#e05a10"
          strokeWidth="2.5"
          strokeDasharray="5 3"
        />
        <polygon points="218,85 227,90 218,95" fill="#e05a10" />

        <rect
          x="228"
          y="12"
          width="224"
          height="156"
          rx="12"
          fill="#0f172a"
          stroke="#e05a10"
          strokeWidth="2"
        />
        <rect
          x="228"
          y="12"
          width="224"
          height="156"
          rx="12"
          fill="url(#airlockGlow)"
        />
        <text x="244" y="40" fill="#f8fafc" fontSize="12.5" fontWeight="700">
          Eigenia Airlock DMZ
        </text>
        <text x="244" y="62" fill="#f1f5f9" fontSize="10.5">
          • Right-Click AI Wizard (90s)
        </text>
        <text x="244" y="82" fill="#f1f5f9" fontSize="10.5">
          • 6-Gate Live Readiness Test
        </text>
        <text x="244" y="102" fill="#f1f5f9" fontSize="10.5">
          • L7 Modbus/DNP3 + SFTP CDR
        </text>
        <text x="244" y="122" fill="#f1f5f9" fontSize="10.5">
          • SHA-256 Chain + Malcolm SOC
        </text>
        <text x="244" y="148" fill="#fb923c" fontSize="10.5" fontWeight="700">
          OT Soft-Exit Freeze (No Kill)
        </text>

        <line
          x1="452"
          y1="90"
          x2="490"
          y2="90"
          stroke="#10b981"
          strokeWidth="2.5"
        />
        <polygon points="490,85 499,90 490,95" fill="#10b981" />

        <rect
          x="500"
          y="16"
          width="172"
          height="148"
          rx="10"
          fill="#0f172a"
          stroke="#10b981"
          strokeWidth="1.5"
        />
        <text x="514" y="42" fill="#f8fafc" fontSize="12" fontWeight="700">
          OT &amp; Critical Assets
        </text>
        <text x="514" y="64" fill="#cbd5e1" fontSize="10.5">
          • PLCs / RTACs / Safety SIS
        </text>
        <text x="514" y="84" fill="#cbd5e1" fontSize="10.5">
          • SCADA HMIs &amp; EWS RDP
        </text>
        <text x="514" y="104" fill="#cbd5e1" fontSize="10.5">
          • Postgres 18 / Historian SQL
        </text>
        <text x="514" y="138" fill="#34d399" fontSize="10.5" fontWeight="600">
          Auto-Rotate After Close
        </text>
      </svg>
    </div>
  );
}

export function AirlockCommercialFooter() {
  return (
    <footer className="mt-0 border-t border-white/[0.08] bg-[#07080A] text-[#A1A7B3]">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-10 text-xs">
        <div className="flex items-center gap-2">
          <ShieldCheck className="size-4 text-[#F06418]" />
          <span className="font-semibold text-[#F4F5F7]">Eigenia B.V. — Eigenia Airlock v2.6</span>
          <span>
            · MPL-2.0 100% Open Source · Airlock + Eigenia OneWay + Cyber Digital Twin (CDT)
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <Link href="/compare" className="transition-colors hover:text-[#F4F5F7]">
            Compare Platforms
          </Link>
          <Link href="/airlock/whitepaper" className="transition-colors hover:text-[#F4F5F7]">
            Interactive Whitepaper
          </Link>
          <Link href="/solutions/electric-coop" className="transition-colors hover:text-[#F4F5F7]">
            Grid
          </Link>
          <Link
            href="/solutions/critical-manufacturing"
            className="transition-colors hover:text-[#F4F5F7]"
          >
            Factory
          </Link>
          <Link href="/solutions/water-utility" className="transition-colors hover:text-[#F4F5F7]">
            Water
          </Link>
          <a
            href={`${DEMO_SANDBOX_URL}/audits`}
            target="_blank"
            rel="noreferrer"
            className="transition-colors hover:text-[#F4F5F7]"
          >
            Cyber Digital Twin (CDT)
          </a>
          <a
            href={`${DEMO_SANDBOX_URL}/graph`}
            target="_blank"
            rel="noreferrer"
            className="transition-colors hover:text-[#F4F5F7]"
          >
            Live /graph Sandbox
          </a>
          <a
            href="https://github.com/Planet9V/One_PAM"
            target="_blank"
            rel="noreferrer"
            className="transition-colors hover:text-[#F4F5F7]"
          >
            GitHub (MPL-2.0)
          </a>
          <a
            href="mailto:security@eigenia.nl"
            className="transition-colors hover:text-[#F4F5F7]"
          >
            security@eigenia.nl
          </a>
        </div>
      </div>
    </footer>
  );
}
