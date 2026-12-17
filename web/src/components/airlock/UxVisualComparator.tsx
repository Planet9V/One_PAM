"use client";

import React, { useState } from "react";
import { Download, Eye, FileText, MoveHorizontal } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface CompetitorVisual {
  id: string;
  name: string;
  score: string;
  image: string;
  tag: string;
  source: string;
  callout: string;
}

interface AirlockVisual {
  id: string;
  label: string;
  image: string;
  callout: string;
}

const COMPETITOR_VISUALS: readonly CompetitorVisual[] = [
  {
    id: "cyberark",
    name: "CyberArk PVWA",
    score: "15/40",
    image: "/compare-ux/comp-cyberark.png",
    tag: "Vault Plumbing · Dual UI",
    source: "Official CyberArk Self-Hosted PAM Docs (docs.cyberark.com)",
    callout:
      "Exposes '< Back to the old look', CPM reconciliation filter drawer, Safe/Platform ID columns, and unlabelled icons.",
  },
  {
    id: "delinea",
    name: "Delinea Secret Server",
    score: "17/40",
    image: "/compare-ux/comp-delinea.png",
    tag: "3-Tier Folders · 9 Tabs",
    source: "Official Delinea Secret Server Product Showcase (delinea.com)",
    callout:
      "3 nested left navigation layers + 9 horizontal detail tabs + 18 micro-icons centered on password checkout.",
  },
  {
    id: "beyondtrust",
    name: "BeyondTrust PRA",
    score: "20/40",
    image: "/compare-ux/comp-beyondtrust.png",
    tag: "Thick-Client · Unlabelled Icons",
    source: "Official BeyondTrust PRA Session Docs (docs.beyondtrust.com)",
    callout:
      "Legacy desktop File/Help console with dense unlabelled icon toolbars requiring memorization during incidents.",
  },
  {
    id: "claroty",
    name: "Claroty xDome (SRA)",
    score: "27/40",
    image: "/compare-ux/comp-claroty.png",
    tag: "Flat OT List · Closed SaaS",
    source: "Official Claroty Secure Access Product Page (claroty.com)",
    callout:
      "Clean OT top bar, but cryptic asset codes, raw IPs, flat request forms, no visual ITIL studio, and no OT Soft-Freeze.",
  },
  {
    id: "teleport",
    name: "Teleport",
    score: "24/40",
    image: "/compare-ux/comp-teleport.png",
    tag: "DevOps / SRE Jargon",
    source: "Official Teleport Web UI Docs (goteleport.com)",
    callout:
      "Crisp SaaS design, but pure Kubernetes/Systemd/Join-Token vocabulary with no OT Layer-7 proxy or ITIL studio.",
  },
  {
    id: "jumpserver",
    name: "JumpServer v4",
    score: "21/40",
    image: "/compare-ux/comp-jumpserver.png",
    tag: "IT Password Analytics",
    source: "Official JumpServer v4 GitHub Repository (github.com/jumpserver/jumpserver)",
    callout:
      "Dashboard prioritizes password-change charts with label truncation rather than live OT plant supervision.",
  },
];

const AIRLOCK_VISUALS: readonly AirlockVisual[] = [
  {
    id: "home",
    label: "Operations Monitor",
    image: "/compare-ux/airlock-home.png",
    callout:
      "Plain-English plant posture, live open access windows, vendor activity stream, and Recent ITIL Runs quick launch.",
  },
  {
    id: "itil",
    label: "Draw.io ITIL Studio",
    image: "/compare-ux/airlock-itil.png",
    callout:
      "8-category drag-and-drop ITIL process builder with structured Approval Group & Escalation controls (zero JSON).",
  },
  {
    id: "softfreeze",
    label: "OT Soft-Freeze Live Glass",
    image: "/compare-ux/airlock-softfreeze.png",
    callout:
      "Giant live countdown, plain-English relay activity, primary 'Pause Safely' Soft-Freeze, and isolated Emergency Stop.",
  },
];

export function UxVisualComparator() {
  const [compId, setCompId] = useState<string>("cyberark");
  const [airlockId, setAirlockId] = useState<string>("home");
  const [splitPct, setSplitPct] = useState<number>(50);

  const comp = COMPETITOR_VISUALS.find((c) => c.id === compId) ?? COMPETITOR_VISUALS[0];
  const airlock = AIRLOCK_VISUALS.find((a) => a.id === airlockId) ?? AIRLOCK_VISUALS[0];

  return (
    <div
      data-testid="ux-visual-comparator"
      className="space-y-4 rounded-2xl border border-hairline bg-surface p-5 shadow-card"
    >
      {/* Top Bar: Title + Competitor & Airlock Pickers */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.14em] text-dutchOrange">
            <Eye className="size-3.5" />
            INTERACTIVE VISUAL PROOF · DRAG TO COMPARE
          </div>
          <h3 className="mt-1 text-base font-semibold text-primary">
            Vault Plumbing ({comp.name}) vs. Eigenia Airlock ({airlock.label})
          </h3>
          <p className="mt-0.5 text-xs text-secondary">
            Slide across real 1440×900 product interfaces to compare cognitive load, jargon exposure, and live operational clarity.
          </p>
        </div>

        {/* Whitepaper Downloads */}
        <div className="flex flex-wrap items-center gap-1.5">
          <Button asChild size="sm" variant="outline" className="h-7 text-[11px]">
            <a href="/whitepapers/PAM-UX-and-Operations-Clarity-Whitepaper.pdf" target="_blank" rel="noreferrer">
              <Download className="mr-1 size-3 text-dutchOrange" />
              23-Page PDF
            </a>
          </Button>
          <Button asChild size="sm" variant="outline" className="h-7 text-[11px]">
            <a href="/whitepapers/PAM-UX-and-Operations-Clarity-Whitepaper.docx" download>
              <FileText className="mr-1 size-3 text-sky-400" />
              Word DOCX
            </a>
          </Button>
          <Button asChild size="sm" variant="outline" className="h-7 text-[11px]">
            <a href="/whitepapers/PAM-UX-and-Operations-Clarity-Whitepaper.html" target="_blank" rel="noreferrer">
              HTML Paper
            </a>
          </Button>
        </div>
      </div>

      {/* Selector Strips */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hairline bg-subtle/60 p-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
            Left (Competitor):
          </span>
          {COMPETITOR_VISUALS.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCompId(c.id)}
              className={`cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                c.id === comp.id
                  ? "border-amber-500/60 bg-amber-500/15 text-amber-500"
                  : "border-hairline bg-surface text-secondary hover:text-primary"
              }`}
            >
              {c.name} ({c.score})
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
            Right (Airlock):
          </span>
          {AIRLOCK_VISUALS.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => setAirlockId(a.id)}
              className={`cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                a.id === airlock.id
                  ? "border-dutchOrange bg-dutchOrange/15 text-dutchOrange"
                  : "border-hairline bg-surface text-secondary hover:text-primary"
              }`}
            >
              {a.label}
            </button>
          ))}
        </div>
      </div>

      {/* Interactive Split-Screen Viewport */}
      <div className="al-anamorphic-streak al-stage-reveal relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-hairline bg-black shadow-plate select-none">
        {/* Right / Base Layer: Eigenia Airlock */}
        <img
          key={`airlock-${airlock.id}`}
          src={airlock.image}
          alt={`Eigenia Airlock — ${airlock.label}`}
          className="al-media-swap absolute inset-0 h-full w-full object-cover object-top"
          draggable={false}
        />

        {/* Left / Clipped Layer: Competitor */}
        <div
          className="absolute inset-0 overflow-hidden"
          style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
        >
          <img
            key={`comp-${comp.id}`}
            src={comp.image}
            alt={`${comp.name} official interface`}
            className="al-media-swap h-full w-full object-cover object-top"
            draggable={false}
          />
        </div>

        {/* Vertical Divider Line + Handle */}
        <div
          className="pointer-events-none absolute bottom-0 top-0 z-20 w-0.5 bg-dutchOrange shadow-[0_0_12px_rgba(224,90,16,0.9)]"
          style={{ left: `${splitPct}%` }}
        >
          <div className="absolute left-1/2 top-1/2 flex size-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-dutchOrange text-white shadow-lg">
            <MoveHorizontal className="size-4" />
          </div>
        </div>

        {/* Corner Labels */}
        <div className="pointer-events-none absolute left-3 top-3 z-10 flex items-center gap-1.5 rounded-full border border-white/15 bg-black/75 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur-sm">
          <span>{comp.name}</span>
          <Badge variant="warning" className="text-[10px]">
            {comp.score}
          </Badge>
        </div>
        <div className="pointer-events-none absolute right-3 top-3 z-10 flex items-center gap-1.5 rounded-full border border-dutchOrange/50 bg-black/75 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur-sm">
          <span>Eigenia Airlock · {airlock.label}</span>
          <Badge variant="success" className="text-[10px]">
            40/40
          </Badge>
        </div>

        {/* Accessible Range Overlay */}
        <input
          type="range"
          min={0}
          max={100}
          value={splitPct}
          onChange={(e) => setSplitPct(Number(e.target.value))}
          aria-label={`Compare ${comp.name} and Eigenia Airlock split position`}
          className="absolute inset-0 z-30 h-full w-full cursor-ew-resize opacity-0"
        />
      </div>

      {/* Quick Preset Slider Controls + Captions & Source Attribution */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-1.5">
          <Button type="button" size="sm" variant="outline" className="h-6 px-2 text-[10px]" onClick={() => setSplitPct(100)}>
            100% {comp.name}
          </Button>
          <Button type="button" size="sm" variant="outline" className="h-6 px-2 text-[10px]" onClick={() => setSplitPct(50)}>
            50 / 50 Split
          </Button>
          <Button type="button" size="sm" variant="outline" className="h-6 px-2 text-[10px]" onClick={() => setSplitPct(0)}>
            100% Airlock
          </Button>
        </div>
        <span className="font-mono text-[10px] text-muted">
          Left source: {comp.source}
        </span>
      </div>

      <div className="grid gap-3 md:grid-cols-2 text-xs">
        <div className="rounded-lg border border-hairline bg-subtle/60 p-3 text-secondary">
          <strong className="text-amber-500">{comp.name} ({comp.tag}):</strong> {comp.callout}
        </div>
        <div className="rounded-lg border border-dutchOrange/35 bg-dutchOrange/8 p-3 text-primary">
          <strong className="text-dutchOrange">Eigenia Airlock ({airlock.label}):</strong>{" "}
          {airlock.callout}
        </div>
      </div>
    </div>
  );
}
