"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Cpu,
  Database,
  ExternalLink,
  FlaskConical,
  Globe,
  KeyRound,
  Loader2,
  Monitor,
  Plus,
  Radio,
  RefreshCw,
  Server,
  ShieldCheck,
  Terminal,
  XCircle,
} from "lucide-react";
import { CollectionExplorer } from "@/components/shared/CollectionExplorer";
import type {
  CollectionFacet,
  CollectionKanbanColumn,
  CollectionSortOption,
} from "@/components/shared/collectionModel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/context/AuthContext";
import { useDemoOps } from "@/context/DemoOpsContext";
import { hasAnyPermission } from "@/lib/navigation";
import {
  useAdminLabsQuery,
  useApplyAdminLabPresetMutation,
  useAssetsQuery,
  useAssetsReachabilityQuery,
} from "@/hooks/useAirlockQueries";
import {
  type AssetItem,
  type AssetReachabilityItem,
  buildOtPortalProxyUrl,
  type LabEnvironment,
  testAccessPath,
  type TestAccessPathOut,
} from "@/lib/api";
import { friendlySiteName } from "@/lib/workflowStudio";
import { summarizeLabConnectivity } from "@/components/ops/operationsMonitorModel";

const LAB_ZONE_MATCH: Record<string, string[]> = {
  energy_substation_ems: ["ot-energy-ems", "ot-energy-dmz"],
  water_treatment_wtp: ["ot-water-wtp"],
  transit_rail_depot: ["ot-transit-rail", "ot-transit-dmz"],
  grfics_chemical_plant: ["ot-grfics-plant"],
  electric_coop_scada: ["ot-scada", "ot-substation", "ot-historian", "ot-dmz", "ot-l1-sis"],
};

const LAB_ACCENT_CLASS: Record<string, string> = {
  energy_substation_ems: "bg-amber-500",
  electric_coop_scada: "bg-orange-500",
  water_treatment_wtp: "bg-sky-500",
  grfics_chemical_plant: "bg-emerald-500",
  transit_rail_depot: "bg-violet-500",
};

interface LabEquipmentEntry {
  key: string;
  asset: AssetItem;
  lab: LabEnvironment;
  probe?: AssetReachabilityItem;
  status: "online" | "offline" | "checking";
  protoLabel: string;
  latencyMs: number;
}

function assetsForLab(lab: LabEnvironment, allAssets: readonly AssetItem[]): AssetItem[] {
  const zones = LAB_ZONE_MATCH[lab.id] ?? [];
  return allAssets.filter(
    (a) =>
      zones.includes(a.zone) ||
      a.id === lab.primary_hmi_asset_id ||
      a.id === lab.primary_plc_asset_id
  );
}

function equipmentIcon(asset: AssetItem) {
  if (asset.http_url) return <Globe className="size-4" />;
  const lower = (asset.protocols ?? []).join(" ").toLowerCase();
  if (lower.includes("modbus") || lower.includes("dnp3") || lower.includes("opc")) {
    return <Cpu className="size-4" />;
  }
  if (lower.includes("serial") || lower.includes("rfc2217")) {
    return <Radio className="size-4" />;
  }
  if (lower.includes("postgres") || lower.includes("sql") || asset.historian_engine) {
    return <Database className="size-4" />;
  }
  if (lower.includes("rdp") || lower.includes("vnc")) {
    return <Monitor className="size-4" />;
  }
  return <Server className="size-4" />;
}

export function LabConnectionMatrix() {
  const { principal } = useAuth();
  const { openGrantDrawer, openAddEquipmentDrawer } = useDemoOps();
  const canWriteAssets = hasAnyPermission(["assets:write"], principal);
  const canManageLabs = hasAnyPermission(["graph:onboard", "assets:write"], principal);
  const canGrantPass = hasAnyPermission(["single_use:issue", "jit:request"], principal);
  const labsQuery = useAdminLabsQuery();
  const assetsQuery = useAssetsQuery();
  const reachQuery = useAssetsReachabilityQuery();
  const applyPreset = useApplyAdminLabPresetMutation();

  const [testingLabId, setTestingLabId] = useState<string | null>(null);
  const [certByLabId, setCertByLabId] = useState<Record<string, TestAccessPathOut>>({});
  const [presetBusyLabId, setPresetBusyLabId] = useState<string | null>(null);

  const labs = useMemo(() => labsQuery.data?.labs ?? [], [labsQuery.data]);
  const activeLabs = useMemo(() => labs.filter((l) => l.active), [labs]);
  const assets = useMemo(() => assetsQuery.data ?? [], [assetsQuery.data]);
  const reachMap = useMemo(() => reachQuery.data ?? {}, [reachQuery.data]);

  const entries = useMemo<LabEquipmentEntry[]>(() => {
    const seen = new Set<string>();
    const list: LabEquipmentEntry[] = [];
    for (const lab of activeLabs) {
      for (const asset of assetsForLab(lab, assets)) {
        if (seen.has(asset.id)) continue;
        seen.add(asset.id);
        const probe = reachMap[asset.id];
        const status: LabEquipmentEntry["status"] =
          probe?.reachable === true
            ? "online"
            : probe?.reachable === false
              ? "offline"
              : "checking";
        list.push({
          key: asset.id,
          asset,
          lab,
          probe,
          status,
          protoLabel: probe?.protocol_label || asset.protocols[0] || "OT",
          latencyMs: probe?.latency_ms ?? Number.MAX_SAFE_INTEGER,
        });
      }
    }
    return list;
  }, [activeLabs, assets, reachMap]);

  const kanbanColumns = useMemo<CollectionKanbanColumn[]>(
    () =>
      activeLabs.map((lab) => ({
        id: lab.id,
        label: lab.name,
        accentClass: LAB_ACCENT_CLASS[lab.id] ?? "bg-dutchOrange",
      })),
    [activeLabs]
  );

  const facets = useMemo<CollectionFacet<LabEquipmentEntry>[]>(() => {
    const onlineCount = entries.filter((e) => e.status === "online").length;
    const offlineCount = entries.filter((e) => e.status === "offline").length;
    const distinctZones = Array.from(new Set(entries.map((e) => e.asset.zone).filter(Boolean))).sort();
    const distinctProtocols = Array.from(
      new Set(entries.map((e) => e.protoLabel).filter(Boolean))
    ).sort();
    return [
      {
        id: "status",
        label: "Status",
        options: [
          { id: "all", label: "All", count: entries.length },
          { id: "online", label: "Online", count: onlineCount },
          { id: "offline", label: "Offline", count: offlineCount },
        ],
        matches: (item, val) => item.status === val,
      },
      {
        id: "zone",
        label: "Zone",
        display: "dropdown",
        options: [
          { id: "all", label: "All Zones", count: entries.length },
          ...distinctZones.map((z) => ({
            id: z,
            label: z,
            count: entries.filter((e) => e.asset.zone === z).length,
          })),
        ],
        matches: (item, val) => item.asset.zone.toLowerCase() === val.toLowerCase(),
      },
      {
        id: "protocol",
        label: "Protocol",
        display: "dropdown",
        options: [
          { id: "all", label: "All Protocols", count: entries.length },
          ...distinctProtocols.map((p) => ({
            id: p,
            label: p,
            count: entries.filter((e) => e.protoLabel === p).length,
          })),
        ],
        matches: (item, val) =>
          item.protoLabel.toLowerCase().includes(val.toLowerCase()) ||
          item.asset.protocols.some((pr) => pr.toLowerCase().includes(val.toLowerCase())),
      },
      {
        id: "lab",
        label: "Facility",
        options: [
          { id: "all", label: "All Labs" },
          ...activeLabs.map((lab) => ({
            id: lab.id,
            label: lab.name.split(" ")[0] || lab.name,
          })),
        ],
        matches: (item, val) => item.lab.id === val,
      },
    ];
  }, [entries, activeLabs]);

  const sortOptions = useMemo<CollectionSortOption<LabEquipmentEntry>[]>(
    () => [
      { id: "name", label: "Equipment Name", getValue: (e) => e.asset.name },
      {
        id: "status",
        label: "Health Status",
        getValue: (e) => (e.status === "online" ? 0 : e.status === "checking" ? 1 : 2),
      },
      { id: "latency", label: "Latency (ms)", getValue: (e) => e.latencyMs },
      { id: "facility", label: "Facility / Lab", getValue: (e) => e.lab.name },
      { id: "protocol", label: "Protocol", getValue: (e) => e.protoLabel },
    ],
    []
  );

  const handleRun6GateCheck = async (lab: LabEnvironment) => {
    const targetId = lab.primary_plc_asset_id || lab.primary_hmi_asset_id;
    if (!targetId) return;
    setTestingLabId(lab.id);
    try {
      const report = await testAccessPath({ asset_id: targetId });
      setCertByLabId((prev) => ({ ...prev, [lab.id]: report }));
    } catch {
      /* errors surface via report absence */
    } finally {
      setTestingLabId(null);
    }
  };

  const handlePresetChange = async (lab: LabEnvironment, presetId: string) => {
    setPresetBusyLabId(lab.id);
    try {
      await applyPreset.mutateAsync({ labId: lab.id, presetId });
    } finally {
      setPresetBusyLabId(null);
    }
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <FlaskConical className="size-4 text-dutchOrange" />
              Active Client Labs &amp; Live Equipment Connections
              <Badge variant={activeLabs.length > 0 ? "success" : "warning"}>
                {activeLabs.length} / {labs.length || 5} Labs Active
              </Badge>
            </CardTitle>
            <CardDescription>
              Switch between Kanban, Cards, Sortable List, Small Icons, and Large Icons — filter
              by facility or health and launch proxied SCADA HMIs or vendor passes in one click.
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canWriteAssets && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 cursor-pointer text-xs"
                onClick={() => openAddEquipmentDrawer()}
              >
                <Plus className="size-3.5 text-dutchOrange" data-icon="inline-start" />
                Add Equipment
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 cursor-pointer text-xs"
              disabled={reachQuery.isFetching}
              onClick={() => void reachQuery.refetch()}
            >
              <RefreshCw
                className={`size-3.5 ${reachQuery.isFetching ? "animate-spin" : ""}`}
                data-icon="inline-start"
              />
              Re-Probe All
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {activeLabs.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-hairline bg-subtle/50 p-5 text-xs">
            <div>
              <div className="font-semibold text-primary">No virtual OT labs active yet</div>
              <p className="mt-0.5 text-secondary">
                Use the <strong>Client Lab Configuration</strong> switcher in the top bar (or open
                Client Labs) to load Energy, Water, Manufacturing, Transit, or all 5 labs.
              </p>
            </div>
            <Button asChild size="sm">
              <Link href="/admin/labs">Configure Client Labs →</Link>
            </Button>
          </div>
        ) : (
          <>
            {/* Compact Active Lab Scenario & 6-Gate Controls Strip */}
            <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
              {activeLabs.map((lab) => {
                const labAssets = assetsForLab(lab, assets);
                const conn = summarizeLabConnectivity(labAssets, reachMap);
                const cert = certByLabId[lab.id];
                return (
                  <div
                    key={lab.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-hairline bg-subtle/40 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`size-2 shrink-0 rounded-full ${LAB_ACCENT_CLASS[lab.id] ?? "bg-dutchOrange"}`}
                        />
                        <span className="truncate font-semibold text-primary">{lab.name}</span>
                        <Badge
                          variant={
                            conn.allHealthy ? "success" : conn.online > 0 ? "warning" : "danger"
                          }
                        >
                          {conn.online}/{conn.total}
                        </Badge>
                      </div>
                      {cert && (
                        <div className="mt-0.5 inline-flex items-center gap-1 font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
                          <ShieldCheck className="size-3" />
                          <span>
                            {cert.certificate_id} ({cert.passed_count}/{cert.total_count})
                          </span>
                        </div>
                      )}
                    </div>

                    {canManageLabs && (
                      <div className="flex shrink-0 items-center gap-1">
                        {lab.presets.length > 0 && (
                          <Select
                            value={lab.active_preset_id || lab.presets[0].id}
                            disabled={presetBusyLabId === lab.id}
                            onValueChange={(v) => void handlePresetChange(lab, v)}
                          >
                            <SelectTrigger className="h-7 w-[142px] bg-surface text-[11px]">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {lab.presets.map((p) => (
                                <SelectItem key={p.id} value={p.id}>
                                  {p.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 cursor-pointer px-2 text-[11px]"
                          disabled={testingLabId === lab.id}
                          onClick={() => void handleRun6GateCheck(lab)}
                        >
                          {testingLabId === lab.id ? (
                            <Loader2 className="size-3 animate-spin" />
                          ) : (
                            "6-Gate"
                          )}
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Unified Sortable & Filterable Kanban / Cards / List / Small & Large Icons Explorer */}
            <CollectionExplorer
              storageKey="ops-lab-equipment"
              defaultViewMode="kanban"
              items={entries}
              itemNoun="devices"
              searchPlaceholder="Search equipment, protocol, facility, or zone..."
              getKey={(e) => e.key}
              getSearchText={(e) =>
                `${e.asset.name} ${e.asset.id} ${e.lab.name} ${e.protoLabel} ${friendlySiteName(e.asset.zone)} ${e.status}`
              }
              facets={facets}
              sortOptions={sortOptions}
              defaultSortId="name"
              kanbanColumns={kanbanColumns}
              getKanbanColumnId={(e) => e.lab.id}
              listColumns={[
                {
                  id: "name",
                  label: "Equipment",
                  sortId: "name",
                  render: (e) => (
                    <div className="flex items-center gap-2">
                      <span
                        className={`flex size-6 shrink-0 items-center justify-center rounded ${
                          e.status === "online"
                            ? "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                            : e.status === "offline"
                              ? "bg-red-500/12 text-red-500"
                              : "bg-amber-500/12 text-amber-500"
                        }`}
                      >
                        {equipmentIcon(e.asset)}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-primary">{e.asset.name}</div>
                        <div className="truncate font-mono text-[10px] text-muted">
                          {e.asset.address}
                        </div>
                      </div>
                    </div>
                  ),
                },
                {
                  id: "facility",
                  label: "Facility",
                  sortId: "facility",
                  render: (e) => <span className="text-secondary">{e.lab.name}</span>,
                },
                {
                  id: "protocol",
                  label: "Protocol",
                  sortId: "protocol",
                  render: (e) => <Badge variant="default">{e.protoLabel}</Badge>,
                },
                {
                  id: "status",
                  label: "Status",
                  sortId: "status",
                  render: (e) => (
                    <div className="flex items-center gap-1.5">
                      {e.status === "online" ? (
                        <CheckCircle2 className="size-3.5 text-emerald-500" />
                      ) : e.status === "offline" ? (
                        <XCircle className="size-3.5 text-red-500" />
                      ) : (
                        <span className="size-2.5 rounded-full bg-amber-400" />
                      )}
                      <span className="capitalize text-primary">{e.status}</span>
                    </div>
                  ),
                },
                {
                  id: "latency",
                  label: "Latency",
                  sortId: "latency",
                  render: (e) => (
                    <span className="font-mono text-[11px] text-muted">
                      {e.probe?.latency_ms != null ? `${e.probe.latency_ms} ms` : "—"}
                    </span>
                  ),
                },
              ]}
              getVisual={(e) => {
                const isHmi = Boolean(e.asset.http_url);
                const statusVariant =
                  e.status === "online"
                    ? "success"
                    : e.status === "offline"
                      ? "danger"
                      : "warning";
                const statusDotClass =
                  e.status === "online"
                    ? "bg-emerald-500"
                    : e.status === "offline"
                      ? "bg-red-500"
                      : "bg-amber-400";
                return {
                  title: e.asset.name,
                  subtitle: `${e.protoLabel} · ${friendlySiteName(e.asset.zone)}`,
                  meta:
                    e.probe?.latency_ms != null
                      ? `${e.probe.latency_ms} ms · ${e.asset.address}`
                      : e.status === "offline"
                        ? `Offline (${e.probe?.status_detail || "unreachable"})`
                        : e.asset.address,
                  icon: equipmentIcon(e.asset),
                  iconBgClass:
                    e.status === "online"
                      ? "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                      : e.status === "offline"
                        ? "bg-red-500/12 text-red-500"
                        : "bg-amber-500/12 text-amber-500",
                  statusLabel:
                    e.status === "online"
                      ? e.probe?.latency_ms != null
                        ? `Online · ${e.probe.latency_ms}ms`
                        : "Online"
                      : e.status === "offline"
                        ? "Offline"
                        : "Checking",
                  statusVariant,
                  statusDotClass,
                  tags: [e.lab.sector.replace("_", " "), ...e.asset.protocols.slice(0, 2)],
                  actions: (
                    <>
                      {isHmi ? (
                        <Button asChild size="sm" variant="outline" className="h-7 px-2 text-[11px]">
                          <a
                            href={buildOtPortalProxyUrl(
                              e.asset.id,
                              e.asset.http_url?.includes("/api/") ? "" : "ui"
                            )}
                            target="_blank"
                            rel="noreferrer"
                          >
                            <ExternalLink className="mr-1 size-3 text-dutchOrange" />
                            HMI
                          </a>
                        </Button>
                      ) : (
                        <Button asChild size="sm" variant="outline" className="h-7 px-2 text-[11px]">
                          <Link href={`/workspace?asset=${encodeURIComponent(e.asset.id)}`}>
                            <Terminal className="mr-1 size-3 text-dutchOrange" />
                            Console
                          </Link>
                        </Button>
                      )}
                      {canGrantPass && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-7 cursor-pointer px-2 text-[11px] text-dutchOrange hover:text-dutchOrange"
                          onClick={() => openGrantDrawer({ assetId: e.asset.id })}
                        >
                          <KeyRound className="mr-1 size-3" />
                          Pass
                        </Button>
                      )}
                    </>
                  ),
                };
              }}
            />
          </>
        )}
      </CardContent>
    </Card>
  );
}
