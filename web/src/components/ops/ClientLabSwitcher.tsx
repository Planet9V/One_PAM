"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import {
  Check,
  ChevronDown,
  Compass,
  Factory,
  FlaskConical,
  Layers,
  Loader2,
  TrainFront,
  Waves,
  Zap,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import { useDemoOps } from "@/context/DemoOpsContext";
import {
  AIRLOCK_QUERY_KEYS,
  useAdminLabsQuery,
  useLoadAdminLabProfileMutation,
} from "@/hooks/useAirlockQueries";
import {
  CLIENT_SECTOR_DEMOS,
  type ClientSectorKey,
  detectActiveClientSector,
} from "@/lib/sectorDemos";

function SectorIcon({ sectorKey, className }: { sectorKey: ClientSectorKey; className?: string }) {
  switch (sectorKey) {
    case "energy":
      return <Zap className={className} />;
    case "water":
      return <Waves className={className} />;
    case "manufacturing":
      return <Factory className={className} />;
    case "transit":
      return <TrainFront className={className} />;
    default:
      return <Layers className={className} />;
  }
}

export function ClientLabSwitcher() {
  const { principal } = useAuth();
  const { startTour, setTourSectorKey } = useDemoOps();
  const queryClient = useQueryClient();
  const labsQuery = useAdminLabsQuery();
  const loadProfile = useLoadAdminLabProfileMutation();

  const [open, setOpen] = useState(false);
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const labs = labsQuery.data?.labs ?? [];
  const activeLabsCount = labs.filter((l) => l.active).length;
  const activeSector = detectActiveClientSector(labs);

  const canSwitchLabs =
    !principal?.authenticated ||
    principal.role === "SystemAdmin" ||
    principal.role === "Approver" ||
    Boolean(principal.permissions?.includes("*")) ||
    Boolean(principal.permissions?.includes("graph:onboard"));

  useEffect(() => {
    if (!open) return;
    const onClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onClickOutside);
    window.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onClickOutside);
      window.removeEventListener("keydown", onEsc);
    };
  }, [open]);

  const handleLoadClientSector = async (
    sectorKey: ClientSectorKey,
    profileId: string,
    launchTour: boolean
  ) => {
    setStatusError(null);
    setLoadingKey(profileId);
    try {
      await loadProfile.mutateAsync(profileId);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.adminLabs }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.assets }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.assetsReachability }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.topology }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.activeSessions }),
      ]);
      setTourSectorKey(sectorKey);
      if (launchTour) {
        startTour(sectorKey);
      }
      setOpen(false);
    } catch (err) {
      setStatusError(
        err instanceof Error ? err.message : "Unable to load client lab configuration."
      );
    } finally {
      setLoadingKey(null);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-8 cursor-pointer gap-1.5 rounded-md border-hairline bg-surface px-2.5 text-xs font-medium text-primary hover:bg-subtle"
        onClick={() => setOpen((prev) => !prev)}
      >
        <span
          className={`size-2 rounded-full ${
            activeLabsCount > 0 ? "bg-emerald-500" : "bg-amber-500"
          }`}
        />
        <SectorIcon sectorKey={activeSector.key} className="size-3.5 text-dutchOrange" />
        <span className="hidden max-w-[140px] truncate md:inline">{activeSector.shortLabel}</span>
        <span className="hidden font-mono text-[11px] text-muted xl:inline">
          ({activeLabsCount}/{labs.length || 5})
        </span>
        <ChevronDown className="size-3 text-muted" />
      </Button>

      {open && (
        <div className="absolute right-0 top-10 z-50 w-[360px] rounded-xl border border-hairline bg-surface p-3.5 text-xs shadow-dropdown">
          <div className="flex items-center justify-between border-b border-hairline pb-2.5">
            <div>
              <div className="font-semibold text-primary">Client Lab Configuration</div>
              <div className="text-[11px] text-muted">
                Load real virtual OT equipment &amp; guided walkthrough per client sector
              </div>
            </div>
            <Badge variant={activeLabsCount > 0 ? "success" : "warning"} className="shrink-0 whitespace-nowrap">
              {activeLabsCount} Live
            </Badge>
          </div>

          {statusError && (
            <div className="mt-2.5 rounded-md border border-danger/30 bg-dangerSoft px-2.5 py-1.5 text-[11px] text-danger">
              {statusError}
            </div>
          )}

          <div className="mt-2.5 flex flex-col gap-1.5">
            {CLIENT_SECTOR_DEMOS.map((demo) => {
              const isSelected = demo.key === activeSector.key && activeLabsCount > 0;
              const isBusy = loadingKey === demo.profileId;
              return (
                <div
                  key={demo.key}
                  className={`flex items-start justify-between gap-2 rounded-lg border p-2.5 transition-colors ${
                    isSelected
                      ? "border-dutchOrange/50 bg-dutchOrange/5"
                      : "border-hairline bg-subtle/50 hover:border-hairline hover:bg-subtle"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <SectorIcon
                        sectorKey={demo.key}
                        className="size-3.5 shrink-0 text-dutchOrange"
                      />
                      <span className="truncate font-semibold text-primary">{demo.title}</span>
                      {isSelected && <Check className="size-3.5 shrink-0 text-emerald-500" />}
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-[11px] text-secondary">
                      {demo.subtitle}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-col gap-1">
                    {canSwitchLabs && (
                      <Button
                        type="button"
                        size="sm"
                        variant={isSelected ? "outline" : "default"}
                        className="h-7 cursor-pointer px-2 text-[11px]"
                        disabled={Boolean(loadingKey)}
                        onClick={() =>
                          void handleLoadClientSector(demo.key, demo.profileId, false)
                        }
                      >
                        {isBusy ? (
                          <Loader2 className="size-3 animate-spin" />
                        ) : isSelected ? (
                          "Reload"
                        ) : (
                          "Load Lab"
                        )}
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-6 cursor-pointer px-2 text-[11px] text-dutchOrange hover:text-dutchOrange"
                      disabled={Boolean(loadingKey)}
                      onClick={() => {
                        if (canSwitchLabs && !isSelected) {
                          void handleLoadClientSector(demo.key, demo.profileId, true);
                        } else {
                          startTour(demo.key);
                          setOpen(false);
                        }
                      }}
                    >
                      <Compass className="mr-1 size-3" />
                      Tour
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-hairline pt-2.5">
            <Link
              href="/admin/labs"
              onClick={() => setOpen(false)}
              className="inline-flex items-center gap-1.5 font-medium text-secondary hover:text-primary"
            >
              <FlaskConical className="size-3.5 text-dutchOrange" />
              Advanced Lab Tuning &amp; Profiles →
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
