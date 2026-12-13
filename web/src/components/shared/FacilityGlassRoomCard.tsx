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
    <section
      className="relative flex h-full flex-col justify-between gap-6 overflow-hidden rounded-3xl border border-white/[0.08] bg-surface/90 p-7 shadow-[0_24px_70px_-24px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-xl sm:p-8"
      style={{
        backgroundImage:
          "radial-gradient(ellipse 520px 260px at 50% 48%, rgba(52, 211, 153, 0.05), transparent 70%)",
      }}
    >
      {/* Top Whisper Bar */}
      <div className="min-w-0 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex size-2 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.85)]" />
            <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-emerald-400">
              All Zones Quiet &amp; Locked
            </span>
          </div>
          <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-secondary">
            {standingPaths} standing passwords
          </span>
        </div>

        <div className="space-y-1.5">
          <h2
            style={HERO_SERIF}
            className="text-2xl font-normal tracking-tight text-primary sm:text-[28px]"
          >
            {facilityName}
          </h2>
          <p className="text-xs font-light text-secondary">{overview.quietLabel}</p>
        </div>

        {/* Architectural Plant Perimeter Schematic (Zero Stacked Boxes) */}
        <div className="min-w-0 pt-1">
          <svg
            viewBox="0 0 560 246"
            className="h-auto w-full max-w-full select-none"
            role="img"
            aria-label="Physical facility perimeter and Eigenia OneWay outbound link"
          >
            <defs>
              <radialGradient id="glass-gate-glow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="rgba(52, 211, 153, 0.24)" />
                <stop offset="100%" stopColor="rgba(52, 211, 153, 0)" />
              </radialGradient>
              <radialGradient id="amber-node-glow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="rgba(200, 75, 32, 0.28)" />
                <stop offset="100%" stopColor="rgba(200, 75, 32, 0)" />
              </radialGradient>
            </defs>

            {/* Concentric Perimeter Rings */}
            <ellipse
              cx="280"
              cy="102"
              rx="236"
              ry="78"
              fill="none"
              stroke="rgba(255,255,255,0.05)"
              strokeDasharray="3 6"
            />
            <circle
              cx="280"
              cy="102"
              r="72"
              fill="url(#glass-gate-glow)"
              stroke="rgba(52,211,153,0.16)"
            />

            {/* Conduit Lines + Clickable Zone Nodes */}
            {visibleZones.map((zone, idx) => {
              const coord = PERIMETER_COORDS[idx] ?? PERIMETER_COORDS[0];
              const isSelected = focusedZone?.id === zone.id;
              const isHot = idx === 0 && activeSessionCount > 0;
              return (
                <g
                  key={zone.id}
                  onClick={() => setSelectedZoneId(zone.id)}
                  className="cursor-pointer"
                >
                  <line
                    x1={coord.x}
                    y1={coord.y}
                    x2="280"
                    y2="102"
                    stroke={
                      isHot
                        ? "rgba(200, 75, 32, 0.55)"
                        : isSelected
                          ? "rgba(52, 211, 153, 0.55)"
                          : "rgba(255, 255, 255, 0.14)"
                    }
                    strokeWidth={isSelected ? "1.5" : "1"}
                    strokeDasharray="4 4"
                  />
                  <circle
                    cx={coord.x}
                    cy={coord.y}
                    r="22"
                    fill={isHot ? "url(#amber-node-glow)" : "url(#glass-gate-glow)"}
                  />
                  <circle
                    cx={coord.x}
                    cy={coord.y}
                    r="10"
                    fill="#0d1117"
                    stroke={isHot ? "#c84b20" : isSelected ? "#34d399" : "rgba(255,255,255,0.28)"}
                    strokeWidth={isSelected ? "2" : "1.25"}
                  />
                  <circle
                    cx={coord.x}
                    cy={coord.y}
                    r="3.5"
                    fill={isHot ? "#fb923c" : "#34d399"}
                  />
                  <text
                    x={coord.x}
                    y={coord.y - 17}
                    textAnchor="middle"
                    fill="#e2e8f0"
                    fontSize="10.5"
                    fontWeight="500"
                    fontFamily="var(--font-sans), sans-serif"
                  >
                    {shortenZoneLabel(zone.label)}
                  </text>
                  <text
                    x={coord.x}
                    y={coord.y + 23}
                    textAnchor="middle"
                    fill="#94a3b8"
                    fontSize="9.5"
                    fontFamily="var(--font-mono), monospace"
                  >
                    {zone.count} {zone.count === 1 ? "asset" : "assets"} ·{" "}
                    {isHot ? "1 window live" : "Gated"}
                  </text>
                </g>
              );
            })}

            {/* Central Sovereign Airlock Gate */}
            <circle
              cx="280"
              cy="102"
              r="29"
              fill="#0a0e14"
              stroke="rgba(52, 211, 153, 0.45)"
              strokeWidth="1.5"
            />
            <text
              x="280"
              y="99"
              textAnchor="middle"
              fill="#f8fafc"
              fontSize="10"
              fontWeight="600"
              fontFamily="var(--font-mono), monospace"
            >
              AIRLOCK
            </text>
            <text
              x="280"
              y="112"
              textAnchor="middle"
              fill="#34d399"
              fontSize="8.5"
              fontFamily="var(--font-mono), monospace"
            >
              ZERO-TRUST
            </text>

            {/* Luminous Eigenia OneWay Optical Telemetry Beam */}
            <text
              x="36"
              y="214"
              fill="#94a3b8"
              fontSize="9"
              fontFamily="var(--font-mono), monospace"
            >
              PLANT TELEMETRY
            </text>
            <text
              x="266"
              y="214"
              textAnchor="middle"
              fill="#34d399"
              fontSize="9"
              fontFamily="var(--font-mono), monospace"
            >
              EIGENIA ONEWAY · OUTBOUND ONLY
            </text>
            <text
              x="524"
              y="214"
              textAnchor="end"
              fill="#cbd5e1"
              fontSize="9"
              fontFamily="var(--font-mono), monospace"
            >
              SOC &amp; 3D TWIN · 0 INBOUND PORTS
            </text>

            <line
              x1="36"
              y1="230"
              x2="254"
              y2="230"
              stroke="rgba(52, 211, 153, 0.2)"
              strokeWidth="1.5"
            />
            <line
              x1="36"
              y1="230"
              x2="254"
              y2="230"
              stroke="#34d399"
              strokeWidth="2"
              strokeDasharray="6 8"
              className="tr-flow"
            />
            {/* Optical Data Diode Symbol */}
            <polygon
              points="258,223 272,230 258,237"
              fill="none"
              stroke="#34d399"
              strokeWidth="1.5"
            />
            <line x1="274" y1="222" x2="274" y2="238" stroke="#c84b20" strokeWidth="2" />
            <line
              x1="278"
              y1="230"
              x2="516"
              y2="230"
              stroke="#34d399"
              strokeWidth="2"
              strokeDasharray="6 8"
              className="tr-flow"
            />
            <polygon points="514,226 524,230 514,234" fill="#34d399" />
          </svg>

          {focusedZone && (
            <p className="mt-2 break-words font-mono text-[11px] leading-relaxed text-secondary">
              <span className="text-primary">{focusedZone.label}:</span>{" "}
              {focusedZone.sampleAssets.length > 0
                ? focusedZone.sampleAssets.join(" · ")
                : `${focusedZone.count} gated endpoints`}{" "}
              · {focusedZone.readOnlyCount > 0 ? `${focusedZone.readOnlyCount} read-only` : "JIT only"}
            </p>
          )}
        </div>
      </div>

      {/* Quiet Footer Action */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-9 cursor-pointer rounded-full border-white/[0.12] bg-white/[0.04] px-4 text-xs font-medium text-primary hover:border-dutchOrange/50 hover:bg-white/[0.08]"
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
                <span>Walk 3D Cyber Digital Twin</span>
              </>
            )}
          </Button>
          <span className="font-mono text-[11px] text-muted">
            {activeSessionCount > 0
              ? `${activeSessionCount} external ${activeSessionCount === 1 ? "session" : "sessions"} inside gate`
              : "100% air-gapped"}
          </span>
        </div>

        {twinOpen && (
          <div className="overflow-hidden rounded-2xl border border-dutchOrange/35 bg-black">
            <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-2 font-mono text-[10px] text-secondary">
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
