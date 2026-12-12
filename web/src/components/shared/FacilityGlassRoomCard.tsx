"use client";

import React, { useMemo, useState } from "react";
import { Box, Eye, Lock, Radio, ShieldCheck, X } from "lucide-react";

import { EigeniaCard } from "@/components/airlock/EigeniaCard";
import { HERO_SERIF } from "@/components/airlock/sectionType";
import { Button } from "@/components/ui/button";
import { AssetItem } from "@/lib/api";

export interface FacilityZoneSummary {
  /** Raw zone identifier on the protected asset record. */
  id: string;
  /** Human-readable zone title for operators and facility managers. */
  label: string;
  /** Total assets residing inside this physical or network zone. */
  count: number;
  /** Number of assets locked in read-only safe posture. */
  readOnlyCount: number;
  /** Up to two representative equipment names inside the zone. */
  sampleAssets: string[];
}

export interface FacilityZonesOverview {
  /** Total protected endpoints discovered across all zones. */
  totalAssets: number;
  /** Total distinct plant zones represented. */
  zoneCount: number;
  /** Quiet human-readable facility lock summary. */
  quietLabel: string;
  /** Top summarized zones ordered by asset count descending. */
  zones: FacilityZoneSummary[];
}

const ZONE_LABELS: Record<string, string> = {
  "ot-substation": "Substation & Protection",
  "ot-scada": "SCADA & HMI Consoles",
  "ot-plc": "PLC & Process Control",
  "ot-water": "Water Treatment & Clearwell",
  "ot-derms": "DERMS & Field Telemetry",
  "ot-dmz": "OT Airlock Jump Zone",
  "ot-historian": "Historian & Telemetry",
  "corp-it": "Corporate Operations",
  safety: "Safety Instrumented Systems",
};

/**
 * Formats a raw OT/IT zone slug into a plain-English plant zone label.
 *
 * @param zone - Raw asset zone identifier from the backend inventory.
 * @returns Human-friendly zone title without internal slug syntax.
 */
export function formatFacilityZoneLabel(zone: string): string {
  const normalized = (zone || "").trim().toLowerCase();
  if (!normalized) {
    return "Protected Plant Zone";
  }
  if (ZONE_LABELS[normalized]) {
    return ZONE_LABELS[normalized];
  }
  return normalized
    .replace(/^ot[-_]/, "")
    .split(/[-_]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

/**
 * Aggregates facility asset records into calm, operator-readable zone summaries.
 *
 * @param assets - Asset items loaded from `/api/v1/assets`.
 * @returns Structured overview of zone counts, read-only posture, and sample equipment.
 */
export function summarizeFacilityZones(
  assets: readonly Pick<AssetItem, "id" | "name" | "zone" | "read_only">[]
): FacilityZonesOverview {
  if (!assets.length) {
    return {
      totalAssets: 0,
      zoneCount: 0,
      quietLabel: "All plant zones quiet and gated · 0 standing passwords",
      zones: [],
    };
  }

  const grouped = new Map<
    string,
    { count: number; readOnlyCount: number; sampleAssets: string[] }
  >();

  for (const asset of assets) {
    const zoneId = (asset.zone || "protected-zone").trim().toLowerCase();
    const bucket = grouped.get(zoneId) ?? {
      count: 0,
      readOnlyCount: 0,
      sampleAssets: [],
    };
    bucket.count += 1;
    if (asset.read_only) {
      bucket.readOnlyCount += 1;
    }
    if (bucket.sampleAssets.length < 2 && asset.name) {
      bucket.sampleAssets.push(asset.name);
    }
    grouped.set(zoneId, bucket);
  }

  const zones: FacilityZoneSummary[] = Array.from(grouped.entries())
    .map(([id, data]) => ({
      id,
      label: formatFacilityZoneLabel(id),
      count: data.count,
      readOnlyCount: data.readOnlyCount,
      sampleAssets: data.sampleAssets,
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

  return {
    totalAssets: assets.length,
    zoneCount: zones.length,
    quietLabel: `${assets.length} protected ${
      assets.length === 1 ? "system" : "systems"
    } across ${zones.length} ${zones.length === 1 ? "zone" : "zones"} · 0 standing passwords`,
    zones,
  };
}

export interface FacilityGlassRoomCardProps {
  /** Facility asset list used to render physical zone cards. */
  assets: readonly Pick<AssetItem, "id" | "name" | "zone" | "read_only">[];
  /** Optional count of active external sessions inside the plant. */
  activeSessionCount?: number;
  /** Whether standing direct network paths have been eliminated. */
  standingPaths?: number;
  /** Optional organization title shown in the quiet pulse header. */
  facilityName?: string;
}

const DEFAULT_PREVIEW_ZONES: FacilityZoneSummary[] = [
  {
    id: "ot-water",
    label: "Water Treatment & Clearwell",
    count: 4,
    readOnlyCount: 3,
    sampleAssets: ["Clearwell Pump PLC", "Chlorine Dosing SCADA"],
  },
  {
    id: "ot-substation",
    label: "Substation & Protection",
    count: 6,
    readOnlyCount: 4,
    sampleAssets: ["SEL-451 Feeder Relay", "Substation RTAC"],
  },
  {
    id: "ot-historian",
    label: "Historian & Telemetry",
    count: 3,
    readOnlyCount: 3,
    sampleAssets: ["Plant Historian SQL", "Bay Metering Concentrator"],
  },
  {
    id: "ot-dmz",
    label: "OT Airlock Jump Zone",
    count: 2,
    readOnlyCount: 0,
    sampleAssets: ["Airlock Broker Node", "Break-Glass Gateway"],
  },
];

/**
 * Left glass plate of the Facility Manager Glass Room: quiet physical plant zones,
 * animated Eigenia OneWay outbound telemetry strip, and 1-click 3D Cyber Digital Twin inspection.
 */
export function FacilityGlassRoomCard({
  assets,
  activeSessionCount = 0,
  standingPaths = 0,
  facilityName = "Municipal Plant & Substation Perimeter",
}: FacilityGlassRoomCardProps) {
  const [twinOpen, setTwinOpen] = useState(false);

  const overview = useMemo(() => summarizeFacilityZones(assets), [assets]);
  const visibleZones =
    overview.zones.length > 0 ? overview.zones.slice(0, 4) : DEFAULT_PREVIEW_ZONES;

  return (
    <EigeniaCard
      variant="elevated"
      spotlight
      hoverEffect={false}
      innerClassName="flex h-full flex-col justify-between gap-4 p-5 sm:p-6"
    >
      {/* Top Pulse Row */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex size-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]" />
            <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-emerald-400">
              Plant Quiet &amp; Locked
            </span>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[11px] text-emerald-300">
            <ShieldCheck className="size-3" />
            {standingPaths} standing passwords
          </span>
        </div>

        <div className="space-y-1">
          <h2
            style={HERO_SERIF}
            className="text-xl font-normal tracking-tight text-primary sm:text-2xl"
          >
            {facilityName}
          </h2>
          <p className="text-xs text-secondary">{overview.quietLabel}</p>
        </div>

        {/* Physical Plant Zone Grid */}
        <div className="grid gap-2.5 sm:grid-cols-2">
          {visibleZones.map((zone) => (
            <div
              key={zone.id}
              className="rounded-xl border border-hairline/80 bg-black/25 px-3.5 py-3 transition-colors duration-150 hover:border-dutchOrange/35"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-medium text-primary">
                  {zone.label}
                </span>
                <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[10px] text-emerald-400">
                  <Lock className="size-2.5" />
                  Gated
                </span>
              </div>
              <p className="mt-1 truncate text-[11px] text-muted">
                {zone.sampleAssets.length > 0
                  ? zone.sampleAssets.join(" · ")
                  : `${zone.count} protected endpoints`}
              </p>
              <div className="mt-2 flex items-center justify-between border-t border-hairline/50 pt-1.5 font-mono text-[10px] text-secondary">
                <span>
                  {zone.count} {zone.count === 1 ? "asset" : "assets"}
                </span>
                <span>
                  {zone.readOnlyCount > 0 ? `${zone.readOnlyCount} read-only` : "JIT only"}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Eigenia OneWay Outbound Strip */}
      <div className="space-y-3">
        <div className="rounded-xl border border-hairline/80 bg-black/35 px-3.5 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Radio className="size-3.5 text-dutchOrange" />
              <span className="font-mono text-[11px] font-medium text-primary">
                Eigenia OneWay
              </span>
            </div>
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-emerald-400">
              OUTBOUND ONLY -&gt; SOC &amp; Cyber Digital Twin
            </span>
          </div>

          <div className="mt-2 flex items-center gap-3">
            <span className="shrink-0 font-mono text-[10px] text-muted">OT Plant</span>
            <svg
              viewBox="0 0 240 12"
              className="h-3 w-full overflow-visible"
              aria-hidden="true"
            >
              <line
                x1="0"
                y1="6"
                x2="232"
                y2="6"
                stroke="rgba(52, 211, 153, 0.22)"
                strokeWidth="1.5"
              />
              <line
                x1="0"
                y1="6"
                x2="232"
                y2="6"
                stroke="#34d399"
                strokeWidth="2"
                strokeDasharray="6 8"
                className="tr-flow"
              />
              <polygon points="230,2 240,6 230,10" fill="#34d399" />
            </svg>
            <span className="shrink-0 font-mono text-[10px] text-muted">
              {activeSessionCount > 0
                ? `${activeSessionCount} vendor live`
                : "100% air-gapped"}
            </span>
          </div>
        </div>

        {/* 1-Click Cyber Digital Twin Reveal */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="cursor-pointer rounded-full border-hairline bg-black/30 px-4 text-xs text-primary hover:border-dutchOrange/50 hover:bg-black/50"
            onClick={() => setTwinOpen((open) => !open)}
          >
            {twinOpen ? (
              <>
                <X className="size-3.5 text-muted" data-icon="inline-start" />
                <span>Hide 3D Cyber Digital Twin</span>
              </>
            ) : (
              <>
                <Box className="size-3.5 text-dutchOrange" data-icon="inline-start" />
                <span>Inspect Live 3D Cyber Digital Twin</span>
              </>
            )}
          </Button>
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-muted">
            <Eye className="size-3" />
            Real physical twin · Zero inbound ports
          </span>
        </div>

        {twinOpen && (
          <div className="overflow-hidden rounded-xl border border-dutchOrange/35 bg-black">
            <div className="flex items-center justify-between border-b border-hairline/70 px-3 py-1.5 font-mono text-[10px] text-secondary">
              <span>Live Cyber Digital Twin · Cooperative Facility Model</span>
              <a
                href="/cdt-twins/coop-ref-dl/index.html"
                target="_blank"
                rel="noopener noreferrer"
                className="text-dutchOrange hover:underline"
              >
                Open Fullscreen
              </a>
            </div>
            <iframe
              title="Live 3D Cyber Digital Twin"
              src="/cdt-twins/coop-ref-dl/index.html"
              className="h-64 w-full border-0 bg-black"
              loading="lazy"
            />
          </div>
        )}
      </div>
    </EigeniaCard>
  );
}
