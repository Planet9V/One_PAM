"use client";

import React, { useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Compass,
  Minimize2,
  Play,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useDemoOps } from "@/context/DemoOpsContext";
import {
  useActiveSessionsQuery,
  useAdminLabsQuery,
  useAssetsReachabilityQuery,
  useAuditEventsQuery,
  useAuditVerifyQuery,
  useGuestSharesQuery,
  useTicketsQuery,
  useWorkflowsQuery,
} from "@/hooks/useAirlockQueries";
import {
  CLIENT_SECTOR_DEMOS,
  evaluateTourStepCompletion,
  getSectorDemoByKey,
  type TourLiveState,
} from "@/lib/sectorDemos";

export function GuidedDemoTour() {
  const router = useRouter();
  const {
    tourOpen,
    tourMinimized,
    tourSectorKey,
    tourStepIndex,
    visitedRoutes,
    setTourSectorKey,
    setTourStepIndex,
    setTourMinimized,
    closeTour,
    openGrantDrawer,
  } = useDemoOps();

  const labsQuery = useAdminLabsQuery();
  const reachQuery = useAssetsReachabilityQuery();
  const workflowsQuery = useWorkflowsQuery();
  const sharesQuery = useGuestSharesQuery();
  const ticketsQuery = useTicketsQuery("open");
  const activeSessionsQuery = useActiveSessionsQuery();
  const auditVerifyQuery = useAuditVerifyQuery();
  const auditEventsQuery = useAuditEventsQuery();

  const liveState: TourLiveState = useMemo(() => {
    const labs = labsQuery.data?.labs ?? [];
    const reachMap = reachQuery.data ?? {};
    const sessions = activeSessionsQuery.data ?? [];
    return {
      activeLabsCount: labs.filter((l) => l.active).length,
      reachableAssetsCount: Object.values(reachMap).filter((r) => r.reachable).length,
      workflowsCount: (workflowsQuery.data ?? []).length,
      activeSharesCount: (sharesQuery.data ?? []).filter((s) => !s.revoked).length,
      openTicketsCount: (ticketsQuery.data ?? []).length,
      activeSessionsCount: sessions.length,
      hasPausedOrExtendedSession: sessions.some(
        (s) => Boolean(s.frozen) || (s.window_extensions ?? 0) > 0
      ),
      auditChainVerified: !auditVerifyQuery.isError && auditVerifyQuery.data?.valid === true,
      auditEventsCount: (auditEventsQuery.data ?? []).length,
      visitedRoutes,
    };
  }, [
    labsQuery.data,
    reachQuery.data,
    workflowsQuery.data,
    sharesQuery.data,
    ticketsQuery.data,
    activeSessionsQuery.data,
    auditVerifyQuery.data,
    auditEventsQuery.data,
    visitedRoutes,
  ]);

  if (!tourOpen) return null;

  const sectorDemo = getSectorDemoByKey(tourSectorKey);
  const step = sectorDemo.steps[tourStepIndex] ?? sectorDemo.steps[0];
  const stepDone = evaluateTourStepCompletion(step.actionKind, liveState);
  const completedCount = sectorDemo.steps.filter((s) =>
    evaluateTourStepCompletion(s.actionKind, liveState)
  ).length;

  if (tourMinimized) {
    return (
      <div className="fixed bottom-4 right-4 z-40">
        <Button
          type="button"
          size="sm"
          className="cursor-pointer gap-2 rounded-full px-4 shadow-dropdown"
          onClick={() => setTourMinimized(false)}
        >
          <Compass className="size-3.5" />
          <span>
            {sectorDemo.shortLabel} Tour · Step {tourStepIndex + 1}/{sectorDemo.steps.length}
          </span>
        </Button>
      </div>
    );
  }

  const handleRunStep = () => {
    if (step.actionKind === "grant_vendor_pass") {
      openGrantDrawer({
        assetId: step.defaultAssetId ?? sectorDemo.primaryAssetId,
        vendorEmail: step.defaultVendorEmail ?? sectorDemo.defaultVendorEmail,
        reason: step.defaultReason ?? sectorDemo.defaultWorkSummary,
        mode: "direct",
      });
      return;
    }
    router.push(step.route);
  };

  return (
    <aside
      aria-label="Guided Sector Demo Tour"
      className="fixed bottom-4 right-4 z-40 w-[390px] max-w-[calc(100vw-2rem)] rounded-xl border border-dutchOrange/40 bg-surface p-4 shadow-dropdown"
    >
      <div className="flex items-start justify-between gap-2 border-b border-hairline pb-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Compass className="size-4 text-dutchOrange" />
            <span className="text-xs font-semibold text-primary">
              {sectorDemo.shortLabel} Walkthrough
            </span>
            <Badge variant="info" className="font-mono text-[10px]">
              {sectorDemo.complianceFramework}
            </Badge>
          </div>
          <div className="mt-1 flex flex-wrap gap-1">
            {CLIENT_SECTOR_DEMOS.map((d) => (
              <button
                key={d.key}
                type="button"
                onClick={() => setTourSectorKey(d.key)}
                className={`cursor-pointer rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                  d.key === tourSectorKey
                    ? "bg-dutchOrange text-white"
                    : "bg-subtle text-secondary hover:text-primary"
                }`}
              >
                {d.shortLabel}
              </button>
            ))}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            aria-label="Minimize Tour"
            onClick={() => setTourMinimized(true)}
            className="cursor-pointer rounded p-1 text-muted hover:bg-subtle hover:text-primary"
          >
            <Minimize2 className="size-3.5" />
          </button>
          <button
            type="button"
            aria-label="Close Tour"
            onClick={closeTour}
            className="cursor-pointer rounded p-1 text-muted hover:bg-subtle hover:text-primary"
          >
            <X className="size-3.5" />
          </button>
        </div>
      </div>

      {/* Step progress bar */}
      <div className="mt-3 flex items-center justify-between text-[11px] text-muted">
        <span className="font-mono">
          STEP {tourStepIndex + 1} OF {sectorDemo.steps.length}
        </span>
        <span className="font-mono">
          {completedCount}/{sectorDemo.steps.length} LIVE VERIFIED
        </span>
      </div>
      <div className="mt-1.5 flex gap-1">
        {sectorDemo.steps.map((s, idx) => {
          const done = evaluateTourStepCompletion(s.actionKind, liveState);
          return (
            <button
              key={s.id}
              type="button"
              aria-label={`Jump to step ${idx + 1}`}
              onClick={() => setTourStepIndex(idx)}
              className={`h-1.5 flex-1 cursor-pointer rounded-full transition-colors ${
                idx === tourStepIndex
                  ? "bg-dutchOrange"
                  : done
                    ? "bg-emerald-500"
                    : "bg-hairline"
              }`}
            />
          );
        })}
      </div>

      <div className="mt-3 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-sm font-semibold text-primary">{step.title}</h3>
          {stepDone && (
            <Badge variant="success" className="shrink-0 text-[10px]">
              <CheckCircle2 className="mr-1 size-3" />
              Verified
            </Badge>
          )}
        </div>
        <p className="text-xs leading-relaxed text-secondary">{step.talkingPoint}</p>
      </div>

      <div className="mt-4 flex items-center justify-between gap-2 border-t border-hairline pt-3">
        <Button type="button" size="sm" onClick={handleRunStep} className="cursor-pointer">
          <Play className="size-3.5" data-icon="inline-start" />
          {step.actionLabel}
        </Button>

        <div className="flex items-center gap-1">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={tourStepIndex === 0}
            onClick={() => setTourStepIndex(tourStepIndex - 1)}
          >
            <ArrowLeft className="size-3.5" />
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={tourStepIndex >= sectorDemo.steps.length - 1}
            onClick={() => setTourStepIndex(tourStepIndex + 1)}
          >
            <ArrowRight className="size-3.5" />
          </Button>
        </div>
      </div>
    </aside>
  );
}
