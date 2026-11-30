"use client";

import React from "react";
import { CheckCircle2, FileCheck, Layers, ShieldAlert } from "lucide-react";
import { AirlockPanel } from "@/components/shared/AirlockPanel";
import { DataState } from "@/components/shared/DataState";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  useActivatePackMutation,
  useActivePackQuery,
  useSectorPacksQuery,
} from "@/hooks/useAirlockQueries";

const SUPPORT_BADGE_VARIANT: Record<string, "success" | "warning" | "info"> = {
  supported: "success",
  gateway_bridged: "info",
  partial: "warning",
};

export function SectorPacksPanel() {
  const packsQuery = useSectorPacksQuery();
  const activeQuery = useActivePackQuery();
  const activateMutation = useActivatePackMutation();

  const activePack = activeQuery.data;
  const packList = packsQuery.data?.packs ?? [];
  const activeId = packsQuery.data?.active_pack_id ?? activePack?.id ?? "default_ci";

  return (
    <AirlockPanel
      icon={<Layers className="size-4 text-dutchOrange" />}
      title="Modular Single-Tenant Sector Packs"
      description="Activate strictly the OT industry pack your facility operates so unused adapters, rules, and zones never load inside your perimeter."
      badges={
        <Badge variant="info">Active Pack: {activeId}</Badge>
      }
    >
      <div className="flex flex-col gap-6">
        <DataState
          isLoading={packsQuery.isLoading}
          error={packsQuery.error}
          onRetry={() => packsQuery.refetch()}
        >
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
            {packList.map((pack) => {
              const isActive = pack.id === activeId;
              return (
                <div
                  key={pack.id}
                  className={`flex flex-col justify-between gap-3 rounded-md border p-3.5 text-xs ${
                    isActive
                      ? "border-dutchOrange bg-surface ring-1 ring-dutchOrange/50"
                      : "border-hairline bg-subtle"
                  }`}
                >
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-primary">{pack.name}</span>
                      <Badge variant={isActive ? "success" : "default"}>
                        {isActive ? "Active" : pack.sector}
                      </Badge>
                    </div>
                    <p className="text-[11px] leading-relaxed text-secondary">
                      {pack.description}
                    </p>
                  </div>

                  <div className="flex flex-col gap-2">
                    <div className="flex flex-wrap gap-1.5 font-mono text-[10px] text-muted">
                      <span>assets={pack.asset_count}</span>
                      <span>·</span>
                      <span>rules={pack.rule_count}</span>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant={isActive ? "outline" : "default"}
                      disabled={isActive || activateMutation.isPending}
                      onClick={() => activateMutation.mutate(pack.id)}
                    >
                      {isActive
                        ? "Currently Active"
                        : activateMutation.isPending
                          ? "Activating..."
                          : "Activate Pack"}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </DataState>

        {activateMutation.error && (
          <Alert variant="destructive">
            <AlertDescription>
              {activateMutation.error instanceof Error
                ? activateMutation.error.message
                : "Failed to activate Sector Pack (requires assets:write permission)."}
            </AlertDescription>
          </Alert>
        )}

        <DataState
          isLoading={activeQuery.isLoading}
          error={activeQuery.error}
          onRetry={() => activeQuery.refetch()}
        >
          {activePack && (
            <div className="flex flex-col gap-5">
              <div className="flex flex-wrap items-center gap-2 rounded-md border border-hairline bg-subtle px-3.5 py-2.5 text-xs">
                <span className="font-semibold text-primary">Safe-Mode OT Zones:</span>
                {activePack.safe_mode_zones.map((z) => (
                  <Badge key={z} variant="warning">
                    {z}
                  </Badge>
                ))}
                <span className="ml-2 font-semibold text-primary">High-Risk Graph Zones:</span>
                {activePack.high_risk_zones.map((z) => (
                  <Badge key={z} variant="danger">
                    {z}
                  </Badge>
                ))}
              </div>

              <div className="grid gap-6 lg:grid-cols-12">
                <div className="flex flex-col gap-2.5 lg:col-span-6">
                  <div className="flex items-center gap-2 text-xs font-semibold text-primary">
                    <CheckCircle2 className="size-3.5 text-dutchOrange" />
                    Equipment &amp; Remote-Access Protocol Matrix ({activePack.protocol_gaps.length})
                  </div>
                  {activePack.protocol_gaps.length === 0 ? (
                    <p className="rounded-md border border-hairline bg-subtle p-3 text-xs text-muted">
                      Baseline profile active. Select Electric Cooperative, Critical Manufacturing,
                      or Water Utilities above to inspect sector equipment coverage.
                    </p>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {activePack.protocol_gaps.map((gap) => (
                        <div
                          key={gap.subsystem}
                          className="flex flex-col gap-1.5 rounded-md border border-hairline bg-subtle p-3 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-primary">{gap.subsystem}</span>
                            <Badge
                              variant={SUPPORT_BADGE_VARIANT[gap.support_level] ?? "default"}
                            >
                              {gap.support_level}
                            </Badge>
                          </div>
                          <p className="text-[11px] text-secondary">{gap.oem_examples}</p>
                          <div className="flex flex-wrap gap-1">
                            {gap.protocols.map((proto) => (
                              <Badge key={proto} variant="default">
                                {proto}
                              </Badge>
                            ))}
                          </div>
                          <p className="text-[11px] text-muted">{gap.notes}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-4 lg:col-span-6">
                  <div className="flex flex-col gap-2.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-primary">
                      <ShieldAlert className="size-3.5 text-dutchOrange" />
                      Sector Sentinel Rules ({activePack.extra_rules.length})
                    </div>
                    {activePack.extra_rules.length === 0 ? (
                      <p className="rounded-md border border-hairline bg-subtle p-3 text-xs text-muted">
                        Core Sentinel rules active; no extra vertical rules loaded.
                      </p>
                    ) : (
                      <div className="flex flex-col gap-2">
                        {activePack.extra_rules.map((rule) => (
                          <div
                            key={rule.name}
                            className="flex flex-col gap-1 rounded-md border border-hairline bg-subtle p-3 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-primary">{rule.name}</span>
                              <div className="flex items-center gap-1.5">
                                <Badge variant="info">{rule.mitre}</Badge>
                                <Badge variant="danger">score={rule.base_score}</Badge>
                              </div>
                            </div>
                            <p className="text-[11px] text-secondary">{rule.reason}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col gap-2.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-primary">
                      <FileCheck className="size-3.5 text-dutchOrange" />
                      Built-In Compliance Controls ({activePack.compliance_controls.length})
                    </div>
                    {activePack.compliance_controls.length === 0 ? (
                      <p className="rounded-md border border-hairline bg-subtle p-3 text-xs text-muted">
                        Standard NIS2, ISO 27001, and SOC 2 evidence bundles active.
                      </p>
                    ) : (
                      <div className="flex flex-col gap-2">
                        {activePack.compliance_controls.map((ctrl) => (
                          <div
                            key={`${ctrl.framework}-${ctrl.control_id}`}
                            className="flex flex-col gap-1 rounded-md border border-hairline bg-subtle p-2.5 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-primary">{ctrl.title}</span>
                              <Badge variant="info">
                                {ctrl.framework} · {ctrl.control_id}
                              </Badge>
                            </div>
                            <span className="font-mono text-[10px] text-muted">
                              evidence={ctrl.evidence_source}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </DataState>
      </div>
    </AirlockPanel>
  );
}
