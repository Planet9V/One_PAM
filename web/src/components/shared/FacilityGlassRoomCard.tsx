"use client";

import React, { useMemo, useState } from "react";
import { Box, X } from "lucide-react";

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
  "ot-water-wtp": "Water Treatment Plant",
  "ot-energy-ems": "Substation Energy EMS",
  "ot-transit-rail": "Metro Rail & Signals",
  "ot-derms": "DERMS & Field Telemetry",
  "ot-dmz": "OT Airlock Jump Zone",
  "ot-historian": "Historian & Telemetry",
  "ot-l1-sis": "L1 Safety & Protection",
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
  /** Facility asset list used to render physical zone nodes on the perimeter map. */
  assets: readonly Pick<AssetItem, "id" | "name" | "zone" | "read_only">[];
  /** Optional count of active external sessions inside the plant. */
  activeSessionCount?: number;
  /** Whether standing direct network paths have been eliminated. */
  standingPaths?: number;
  /** Optional organization title shown above the plant perimeter. */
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

const PERIMETER_COORDS = [
  { x: 118, y: 56 },
  { x: 442, y: 56 },
  { x: 118, y: 150 },
  { x: 442, y: 150 },
] as const;

function shortenZoneLabel(label: string): string {
  return label.length > 27 ? `${label.slice(0, 25)}...` : label;
}

/**
 * Left slab of the Obsidian Glass Room: architectural physical plant perimeter map
 * with clickable zone nodes, animated Eigenia OneWay outbound beam, and 1-click 3D twin view.
 */
export function FacilityGlassRoomCard({
  assets,
  activeSessionCount = 0,
  standingPaths = 0,
  facilityName = "Municipal Plant & Substation Perimeter",
}: FacilityGlassRoomCardProps) {
  const [twinOpen, setTwinOpen] = useState(false);
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);

  const overview = useMemo(() => summarizeFacilityZones(assets), [assets]);
  const visibleZones = useMemo(
    () => (overview.zones.length > 0 ? overview.zones.slice(0, 4) : DEFAULT_PREVIEW_ZONES),
    [overview.zones]
  );

  const focusedZone =
    visibleZones.find((z) => z.id === selectedZoneId) ?? visibleZones[0] ?? null;

  return (
    <section className="relative flex h-full flex-col justify-between gap-5 overflow-hidden rounded-xl border border-hairline bg-surface p-6 shadow-card">
      {/* Top Engineering Whisper Bar */}
      <div className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-3">
          <div className="flex items-center gap-2.5">
            <span
              className="inline-flex size-2"
              style={{ background: activeSessionCount > 0 ? "#C84B20" : "#4A7C64" }}
            />
            <span
              className="font-mono text-xs font-semibold uppercase tracking-[0.12em]"
              style={{ color: activeSessionCount > 0 ? "#C84B20" : "#4A7C64" }}
            >
              {activeSessionCount > 0 ? "L7 Airlock · External Window Live" : "All Zones Quiet & Sealed"}
            </span>
          </div>
          <span className="font-mono text-xs uppercase tracking-[0.1em] text-secondary">
            {standingPaths} standing passwords · ISA-101
          </span>
        </div>

        <div className="space-y-1">
          <h2
            style={HERO_SERIF}
            className="text-2xl font-normal tracking-tight text-primary sm:text-[26px]"
          >
            {facilityName}
          </h2>
          <p className="font-mono text-xs text-secondary">{overview.quietLabel}</p>
        </div>

        {/* Orthographic Spatial Glass Schematic */}
        <div className="min-w-0 pt-1">
          <svg
            viewBox="0 0 600 264"
            className="h-auto w-full max-w-full select-none"
            role="img"
            aria-label="Physical facility perimeter and Eigenia OneWay outbound link"
          >
            {/* Concentric Reference Rings */}
            <ellipse
              cx="300"
              cy="104"
              rx="250"
              ry="82"
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.14"
              strokeDasharray="3 6"
            />
            <circle
              cx="300"
              cy="104"
              r="74"
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.18"
            />

            {/* Conduit Lines + Clickable Zone Nodes */}
            {visibleZones.map((zone, idx) => {
              const coord = PERIMETER_COORDS[idx] ?? PERIMETER_COORDS[0];
              const cx = coord.x + 20;
              const cy = coord.y;
              const isSelected = focusedZone?.id === zone.id;
              const isHot = idx === 0 && activeSessionCount > 0;
              const strokeCol = isHot ? "#C84B20" : isSelected ? "currentColor" : "currentColor";
              return (
                <g
                  key={zone.id}
                  onClick={() => setSelectedZoneId(zone.id)}
                  className="cursor-pointer"
                >
                  <line
                    x1={cx}
                    y1={cy}
                    x2="300"
                    y2="104"
                    stroke={strokeCol}
                    strokeOpacity={isHot ? "0.85" : isSelected ? "0.7" : "0.24"}
                    strokeWidth={isSelected ? "1.8" : "1.2"}
                    strokeDasharray="4 4"
                  />
                  <rect
                    x={cx - 11}
                    y={cy - 11}
                    width="22"
                    height="22"
                    rx="2"
                    fill="var(--bg-canvas)"
                    fillOpacity="0.82"
                    stroke={isHot ? "#C84B20" : isSelected ? "currentColor" : "currentColor"}
                    strokeOpacity={isHot || isSelected ? "0.95" : "0.35"}
                    strokeWidth={isSelected ? "1.8" : "1.2"}
                  />
                  <circle
                    cx={cx}
                    cy={cy}
                    r="4"
                    fill={isHot ? "#C84B20" : "#4A7C64"}
                  />
                  <text
                    x={cx}
                    y={cy - 18}
                    textAnchor="middle"
                    fill="currentColor"
                    fontSize="12"
                    fontWeight="600"
                    fontFamily="var(--font-sans), sans-serif"
                  >
                    {shortenZoneLabel(zone.label)}
                  </text>
                  <text
                    x={cx}
                    y={cy + 27}
                    textAnchor="middle"
                    fill={isHot ? "#C84B20" : "currentColor"}
                    fillOpacity={isHot ? "1" : "0.72"}
                    fontSize="12"
                    fontFamily="var(--font-mono), monospace"
                  >
                    {zone.count} {zone.count === 1 ? "asset" : "assets"} ·{" "}
                    {isHot ? "LIVE" : "LOCKED"}
                  </text>
                </g>
              );
            })}

            {/* Central Sovereign Airlock Gate */}
            <rect
              x="266"
              y="70"
              width="68"
              height="68"
              rx="2"
              fill="var(--bg-canvas)"
              fillOpacity="0.88"
              stroke={activeSessionCount > 0 ? "#C84B20" : "#4A7C64"}
              strokeWidth="1.6"
            />
            <text
              x="300"
              y="101"
              textAnchor="middle"
              fill="currentColor"
              fontSize="12"
              fontWeight="700"
              fontFamily="var(--font-mono), monospace"
            >
              AIRLOCK
            </text>
            <text
              x="300"
              y="117"
              textAnchor="middle"
              fill={activeSessionCount > 0 ? "#C84B20" : "#4A7C64"}
              fontSize="12"
              fontFamily="var(--font-mono), monospace"
            >
              L7 GATE
            </text>

            {/* Luminous Eigenia OneWay Optical Telemetry Beam */}
            <text
              x="34"
              y="222"
              fill="currentColor"
              fillOpacity="0.72"
              fontSize="12"
              fontFamily="var(--font-mono), monospace"
            >
              PLANT TELEMETRY
            </text>
            <text
              x="292"
              y="222"
              textAnchor="middle"
              fill="#4A7C64"
              fontSize="12"
              fontWeight="600"
              fontFamily="var(--font-mono), monospace"
            >
              EIGENIA ONEWAY DIODE
            </text>
            <text
              x="566"
              y="222"
              textAnchor="end"
              fill="currentColor"
              fillOpacity="0.82"
              fontSize="12"
              fontFamily="var(--font-mono), monospace"
            >
              MALCOLM · 0 INBOUND
            </text>

            <line
              x1="34"
              y1="242"
              x2="274"
              y2="242"
              stroke="#4A7C64"
              strokeOpacity="0.3"
              strokeWidth="1.5"
            />
            <line
              x1="34"
              y1="242"
              x2="274"
              y2="242"
              stroke="#4A7C64"
              strokeWidth="2"
              strokeDasharray="6 8"
              className="tr-flow"
            />
            <polygon
              points="278,235 294,242 278,249"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            />
            <line x1="296" y1="234" x2="296" y2="250" stroke="#C84B20" strokeWidth="2.2" />
            <line
              x1="302"
              y1="242"
              x2="554"
              y2="242"
              stroke="#4A7C64"
              strokeWidth="2"
              strokeDasharray="6 8"
              className="tr-flow"
            />
            <polygon points="552,238 564,242 552,246" fill="#4A7C64" />
          </svg>

          {/* Clickable Chamfered Reticle Strip for Zones */}
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {visibleZones.map((zone) => {
              const selected = focusedZone?.id === zone.id;
              return (
                <button
                  key={zone.id}
                  type="button"
                  onClick={() => setSelectedZoneId(zone.id)}
                  className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition ${
                    selected
                      ? "border-dutchOrange bg-dutchOrange/10"
                      : "border-hairline bg-black/15 hover:border-dutchOrange/50"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-primary">{zone.label}</div>
                    <div className="truncate font-mono text-xs text-muted">
                      {zone.sampleAssets[0] || `${zone.count} gated assets`}
                    </div>
                  </div>
                  <span className="shrink-0 font-mono text-xs text-dutchOrange">
                    {zone.readOnlyCount > 0 ? `${zone.readOnlyCount} RO` : "JIT"}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Quiet Footer Action */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-9 cursor-pointer rounded-lg border-hairline px-4 text-xs font-medium text-primary hover:border-dutchOrange/60"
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
                <span>Inspect 3D Cyber Digital Twin</span>
              </>
            )}
          </Button>
          <span className="font-mono text-xs text-muted">
            {activeSessionCount > 0
              ? `${activeSessionCount} external ${activeSessionCount === 1 ? "session" : "sessions"} inside gate`
              : "100% air-gapped"}
          </span>
        </div>

        {twinOpen && (
          <div className="overflow-hidden rounded-[2px] border border-dutchOrange/45 bg-black">
            <div className="flex items-center justify-between border-b border-hairline px-4 py-2 font-mono text-xs text-secondary">
              <span>Live Cyber Digital Twin · Facility Model</span>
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
    </section>
  );
}
