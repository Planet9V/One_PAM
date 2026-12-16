"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ExternalLink,
  FlaskConical,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Terminal,
  XCircle,
} from "lucide-react";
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

function assetsForLab(lab: LabEnvironment, allAssets: readonly AssetItem[]): AssetItem[] {
  const zones = LAB_ZONE_MATCH[lab.id] ?? [];
  return allAssets.filter(
    (a) =>
      zones.includes(a.zone) ||
      a.id === lab.primary_hmi_asset_id ||
      a.id === lab.primary_plc_asset_id
  );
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
              Real-time protocol reachability, latency, proxied SCADA HMIs, and 6-gate readiness
              verification across every active facility lab.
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

      <CardContent>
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
          <div className="grid gap-4 lg:grid-cols-2">
            {activeLabs.map((lab) => {
              const labAssets = assetsForLab(lab, assets);
              const conn = summarizeLabConnectivity(labAssets, reachMap);
              const cert = certByLabId[lab.id];

              return (
                <div
                  key={lab.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-hairline bg-subtle/40 p-4"
                >
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-semibold text-primary">{lab.name}</h3>
                          <Badge variant={conn.allHealthy ? "success" : conn.online > 0 ? "warning" : "danger"}>
                            {conn.online}/{conn.total} Online
                          </Badge>
                        </div>
                        {cert && (
                          <div className="mt-1 inline-flex items-center gap-1.5 font-mono text-[11px] text-emerald-600 dark:text-emerald-400">
                            <ShieldCheck className="size-3.5" />
                            <span>
                              {cert.certificate_id} ({cert.passed_count}/{cert.total_count} gates)
                            </span>
                          </div>
                        )}
                      </div>

                      {canManageLabs && (
                        <div className="flex shrink-0 items-center gap-1.5">
                          {lab.presets.length > 0 && (
                            <Select
                              value={lab.active_preset_id || lab.presets[0].id}
                              disabled={presetBusyLabId === lab.id}
                              onValueChange={(v) => void handlePresetChange(lab, v)}
                            >
                              <SelectTrigger className="h-7 w-[175px] bg-surface text-[11px]">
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
                              "6-Gate Test"
                            )}
                          </Button>
                        </div>
                      )}
                    </div>

                    {/* Equipment List */}
                    <div className="space-y-1.5">
                      {labAssets.map((asset) => {
                        const probe = reachMap[asset.id];
                        const isOnline = probe?.reachable === true;
                        const isOffline = probe?.reachable === false;
                        const isHmi = Boolean(asset.http_url);
                        const protoLabel = probe?.protocol_label || asset.protocols[0] || "OT";

                        return (
                          <div
                            key={asset.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-hairline bg-surface px-3 py-2 text-xs"
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              {isOnline ? (
                                <CheckCircle2 className="size-3.5 shrink-0 text-emerald-500" />
                              ) : isOffline ? (
                                <XCircle className="size-3.5 shrink-0 text-red-500" />
                              ) : (
                                <span className="size-2.5 shrink-0 rounded-full bg-amber-400" />
                              )}
                              <div className="min-w-0">
                                <div className="truncate font-medium text-primary">{asset.name}</div>
                                <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-muted">
                                  <span>{protoLabel}</span>
                                  <span>·</span>
                                  <span>{friendlySiteName(asset.zone)}</span>
                                  {probe?.latency_ms != null && (
                                    <>
                                      <span>·</span>
                                      <span className="text-emerald-600 dark:text-emerald-400">
                                        {probe.latency_ms} ms
                                      </span>
                                    </>
                                  )}
                                  {isOffline && (
                                    <span className="text-red-500">
                                      · Offline ({probe.status_detail || "unreachable"})
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-1.5">
                              {isHmi ? (
                                <Button asChild size="sm" variant="outline" className="h-7 px-2 text-[11px]">
                                  <a
                                    href={buildOtPortalProxyUrl(
                                      asset.id,
                                      asset.http_url?.includes("/api/") ? "" : "ui"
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
                                  <Link href={`/workspace?asset=${encodeURIComponent(asset.id)}`}>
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
                                  onClick={() => openGrantDrawer({ assetId: asset.id })}
                                >
                                  <KeyRound className="mr-1 size-3" />
                                  Pass
                                </Button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
