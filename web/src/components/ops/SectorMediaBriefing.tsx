"use client";

import React, { useRef, useState } from "react";
import {
  Factory,
  Film,
  Pause,
  Play,
  ShieldCheck,
  TrainFront,
  Volume2,
  VolumeX,
  Waves,
  Zap,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export type SectorMediaId = "energy" | "water" | "manufacturing" | "transit";

export interface SectorMediaProfile {
  id: SectorMediaId;
  shortLabel: string;
  title: string;
  facility: string;
  videoSrc: string;
  posterSrc: string;
  protocols: readonly string[];
  guardrailSummary: string;
  demoScenario: string;
}

export const SECTOR_MEDIA_PROFILES: Record<SectorMediaId, SectorMediaProfile> = {
  energy: {
    id: "energy",
    shortLabel: "Energy & Grid",
    title: "Substation North & Utility BESS",
    facility: "138 kV Switchyard · Zone-5 Airlock Broker",
    videoSrc: "/demo-videos/energy.mp4",
    posterSrc: "/images/solutions/grid-control-room.jpg",
    protocols: ["HTTPS SCADA HMI", "IEC 61850 / Modbus"],
    guardrailSummary:
      "4-eyes approval required for OEM relay tuning; Soft-Freeze holds breaker setpoints safely.",
    demoScenario: "45m ticket-matched vendor window · Auto-sealed audit trail",
  },
  water: {
    id: "water",
    shortLabel: "Water Utility",
    title: "Clearwell & Membrane Filtration Plant",
    facility: "Municipal Water Treatment · Zone-4 OT",
    videoSrc: "/demo-videos/water.mp4",
    posterSrc: "/images/solutions/water-control-room.jpg",
    protocols: ["HTTPS HMI Proxy", "PLC Telemetry"],
    guardrailSummary:
      "Zero standing vendor credentials; live operator glass pauses dosing changes without dropping PLC loops.",
    demoScenario: "30m chemical dosing calibration · Merkle-sealed recording",
  },
  manufacturing: {
    id: "manufacturing",
    shortLabel: "Manufacturing",
    title: "Automated Packaging & Robotics Line 04",
    facility: "Discrete Assembly Floor · OEM Cell",
    videoSrc: "/demo-videos/manufacturing.mp4",
    posterSrc: "/images/solutions/factory-control-room.jpg",
    protocols: ["RDP Engineering", "OPC-UA / SSH"],
    guardrailSummary:
      "Protocol-scoped ephemeral passes isolate OEM robotics technicians to a single production cell.",
    demoScenario: "60m servo firmware verification · Read-only default guard",
  },
  transit: {
    id: "transit",
    shortLabel: "Rail & Transit",
    title: "Metro Rail Interlocking & Signaling Center",
    facility: "Subterranean Line Interlock · Safety Critical",
    videoSrc: "/demo-videos/transit.mp4",
    posterSrc: "/images/solutions/sovereign-rack-appliance.jpg",
    protocols: ["Signaling HMI", "Bastion SSH"],
    guardrailSummary:
      "Dual-operator dispatch sign-off with instant one-click session closure and verified evidence export.",
    demoScenario: "20m turnout diagnostics · Strict change-ticket match",
  },
};

const SECTOR_ORDER: readonly SectorMediaId[] = [
  "energy",
  "water",
  "manufacturing",
  "transit",
];

function SectorIcon({ sector }: { sector: SectorMediaId }) {
  switch (sector) {
    case "energy":
      return <Zap className="size-3.5" />;
    case "water":
      return <Waves className="size-3.5" />;
    case "manufacturing":
      return <Factory className="size-3.5" />;
    case "transit":
      return <TrainFront className="size-3.5" />;
  }
}

export interface SectorMediaBriefingProps {
  /** Initial sector displayed in the briefing player. */
  initialSector?: SectorMediaId;
  /** Compact padding and shorter aspect framing for sidebars or drawers. */
  compact?: boolean;
  /** Optional className for outer wrapper layout integration. */
  className?: string;
  /** Optional callback whenever the operator switches sectors. */
  onSelectSector?: (sector: SectorMediaId) => void;
}

type ClipLoadState = "loading" | "ready" | "fallback";

/**
 * Multi-sector operational briefing player for Gemini Omni 1.2 Flash 1080p clips
 * under `/demo-videos/<sector>.mp4`, with a clean operational poster fallback when
 * clips have not yet been generated locally.
 */
export function SectorMediaBriefing({
  initialSector = "energy",
  compact = false,
  className = "",
  onSelectSector,
}: SectorMediaBriefingProps) {
  const [activeSector, setActiveSector] = useState<SectorMediaId>(initialSector);
  const [loadStateBySector, setLoadStateBySector] = useState<
    Partial<Record<SectorMediaId, ClipLoadState>>
  >({});
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(true);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const profile = SECTOR_MEDIA_PROFILES[activeSector];
  const loadState: ClipLoadState = loadStateBySector[activeSector] ?? "loading";
  const showFallback = loadState === "fallback";

  const handleSelectSector = (sector: SectorMediaId) => {
    setActiveSector(sector);
    setPaused(false);
    onSelectSector?.(sector);
  };

  const handleTogglePlay = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play();
      setPaused(false);
    } else {
      el.pause();
      setPaused(true);
    }
  };

  const handleToggleMute = () => {
    const el = videoRef.current;
    const nextMuted = !muted;
    setMuted(nextMuted);
    if (el) {
      el.muted = nextMuted;
    }
  };

  return (
    <section
      className={`flex flex-col gap-3 rounded-xl border border-hairline bg-surface shadow-card ${
        compact ? "p-4" : "p-5"
      } ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Film className="size-4 text-dutchOrange" />
          <h3 className="text-sm font-semibold tracking-tight text-primary">
            Sector Operations Briefing
          </h3>
        </div>
        <Badge variant={loadState === "ready" ? "success" : "info"} className="font-mono text-[10px]">
          {loadState === "ready" ? "1080p · 8s Live Clip" : "Operational Briefing Card"}
        </Badge>
      </div>

      {/* Sector Selector Pills */}
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Sector briefing selector">
        {SECTOR_ORDER.map((sectorId) => {
          const item = SECTOR_MEDIA_PROFILES[sectorId];
          const selected = sectorId === activeSector;
          return (
            <button
              key={sectorId}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => handleSelectSector(sectorId)}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                selected
                  ? "border-dutchOrange bg-dutchOrange text-white"
                  : "border-hairline bg-subtle text-secondary hover:text-primary"
              }`}
            >
              <SectorIcon sector={sectorId} />
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
      </div>

      {/* 16:9 Media Stage with Graceful Poster Briefing Fallback */}
      <div className="relative aspect-video w-full overflow-hidden rounded-lg border border-hairline bg-subtle">
        {!showFallback ? (
          <>
            <video
              key={profile.videoSrc}
              ref={videoRef}
              src={profile.videoSrc}
              poster={profile.posterSrc}
              autoPlay
              loop
              muted={muted}
              playsInline
              onLoadedData={() =>
                setLoadStateBySector((prev) => ({ ...prev, [activeSector]: "ready" }))
              }
              onError={() =>
                setLoadStateBySector((prev) => ({ ...prev, [activeSector]: "fallback" }))
              }
              className="h-full w-full object-cover"
            />
            {loadState === "ready" && (
              <div className="absolute bottom-3 right-3 flex items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleTogglePlay}
                  aria-label={paused ? "Play briefing clip" : "Pause briefing clip"}
                  className="h-7 cursor-pointer rounded-full border-white/25 bg-black/70 px-2.5 text-[11px] text-white hover:bg-black/85"
                >
                  {paused ? <Play className="size-3" /> : <Pause className="size-3" />}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleToggleMute}
                  aria-label={muted ? "Unmute briefing clip" : "Mute briefing clip"}
                  className="h-7 cursor-pointer rounded-full border-white/25 bg-black/70 px-2.5 text-[11px] text-white hover:bg-black/85"
                >
                  {muted ? <VolumeX className="size-3" /> : <Volume2 className="size-3" />}
                </Button>
              </div>
            )}
          </>
        ) : (
          <div className="relative h-full w-full">
            <img
              src={profile.posterSrc}
              alt={`${profile.title} facility overview`}
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/45 to-black/20" />
            <div className="absolute inset-x-0 bottom-0 flex flex-col gap-2 p-4 text-white">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="accent" className="font-mono text-[10px]">
                  {profile.shortLabel}
                </Badge>
                {profile.protocols.map((proto) => (
                  <span
                    key={proto}
                    className="rounded-full border border-white/20 bg-black/55 px-2 py-0.5 font-mono text-[10px] text-white/90"
                  >
                    {proto}
                  </span>
                ))}
              </div>
              <div>
                <p className="text-sm font-semibold tracking-tight text-white">{profile.title}</p>
                <p className="text-xs text-white/80">{profile.facility}</p>
              </div>
              <p className="font-mono text-[10px] text-white/70">
                1080p clip not yet rendered locally · Run scripts/generate_sector_demo_videos.py
                with GEMINI_API_KEY
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Operational Guardrail Summary */}
      <div className="flex flex-col gap-2 rounded-lg border border-hairline bg-subtle p-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-semibold text-primary">
            <ShieldCheck className="size-3.5 text-emerald-500" />
            {profile.title}
          </span>
          <span className="font-mono text-[11px] text-muted">{profile.demoScenario}</span>
        </div>
        <p className="leading-relaxed text-secondary">{profile.guardrailSummary}</p>
      </div>
    </section>
  );
}
