"use client";

import React, { useMemo, useState } from "react";
import { CheckCircle2, ShieldAlert, XCircle } from "lucide-react";
import { AirlockLiveGlassCard } from "@/components/shared/AirlockLiveGlassCard";
import { AirlockPanel } from "@/components/shared/AirlockPanel";
import { DataState } from "@/components/shared/DataState";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/context/AuthContext";
import {
  useActiveSessionsQuery,
  useAssetsQuery,
  useDecideJitMutation,
  useEmergencyStopSessionMutation,
  useJitRequestsQuery,
  useMetaQuery,
} from "@/hooks/useAirlockQueries";
import type { ActiveSessionGuardItem } from "@/lib/api";
import { friendlySiteName } from "@/lib/workflowStudio";

export function ApprovalsLiveConsolePanel() {
  const { principal } = useAuth();
  const activeSessionsQuery = useActiveSessionsQuery();
  const jitRequestsQuery = useJitRequestsQuery();
  const assetsQuery = useAssetsQuery();
  const metaQuery = useMetaQuery();

  const emergencyStop = useEmergencyStopSessionMutation();
  const decideJit = useDecideJitMutation();

  const [guardNotice, setGuardNotice] = useState<string | null>(null);
  const [guardError, setGuardError] = useState<string | null>(null);
  const [jitNotice, setJitNotice] = useState<string | null>(null);
  const [jitError, setJitError] = useState<string | null>(null);

  const [stopTarget, setStopTarget] = useState<ActiveSessionGuardItem | null>(null);
  const [stopReason, setStopReason] = useState("");
  const [confirmOtKill, setConfirmOtKill] = useState(false);

  const sessions = activeSessionsQuery.data ?? [];
  const requests = jitRequestsQuery.data ?? [];
  const assetNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of assetsQuery.data ?? []) {
      map.set(a.id, a.name);
    }
    return map;
  }, [assetsQuery.data]);

  const approverName = principal?.username || "approver";

  const handleConfirmStop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stopTarget) return;
    setGuardNotice(null);
    setGuardError(null);
    if (stopReason.trim().length < 3) {
      setGuardError("Provide an authorization reason (at least 3 characters).");
      return;
    }
    try {
      await emergencyStop.mutateAsync({
        sessionId: stopTarget.session_id,
        confirm_ot_kill: confirmOtKill,
        reason: stopReason.trim(),
      });
      setGuardNotice(
        `Emergency stop executed cleanly for ${stopTarget.asset_name || stopTarget.asset_id}.`
      );
      setStopTarget(null);
      setStopReason("");
      setConfirmOtKill(false);
    } catch (err) {
      setGuardError(err instanceof Error ? err.message : "Emergency stop failed.");
    }
  };

  const handleDecideJit = async (
    requestId: string,
    decision: "approve" | "deny" | "revoke"
  ) => {
    setJitNotice(null);
    setJitError(null);
    try {
      const updated = await decideJit.mutateAsync({
        requestId,
        approver: approverName,
        decision,
      });
      setJitNotice(
        `Recorded ${decision} decision cleanly (${updated.approvers.length}/${updated.approvals_required} sign-offs).`
      );
    } catch (err) {
      setJitError(err instanceof Error ? err.message : "Failed to submit decision.");
    }
  };

  return (
    <AirlockPanel
      icon={<ShieldAlert className="size-4 text-dutchOrange" />}
      title="Approvals & Live Sessions"
      description="Supervise active contractor and operator sessions with Airlock Live Glass and decide access requests in one place."
      badges={
        <Badge variant="accent">
          {sessions.length} Active Sessions ·{" "}
          {requests.filter((r) => r.status === "pending").length} Waiting Sign-Off
        </Badge>
      }
    >
      <div className="flex flex-col gap-6">
        <AirlockLiveGlassCard
          interactive
          allowDemoLaunch={
            Boolean(metaQuery.data?.demo_sandbox) || metaQuery.data?.production_mode === false
          }
        />

        {guardError && (
          <Alert variant="destructive">
            <AlertDescription>{guardError}</AlertDescription>
          </Alert>
        )}
        {guardNotice && (
          <Alert variant="info">
            <AlertDescription>{guardNotice}</AlertDescription>
          </Alert>
        )}

        {/* Guarded Emergency Stop Strip (intentional secondary action) */}
        {sessions.length > 0 && (
          <Card className="rounded-xl border-rose-500/25 bg-rose-500/5 backdrop-blur-md">
            <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3.5 text-xs">
              <div className="space-y-0.5">
                <span className="font-semibold text-primary">
                  Guarded Hard Termination (Emergency Only)
                </span>
                <p className="text-muted">
                  Prefer <span className="font-medium text-primary">Pause Safely</span> above for
                  OT work. Use Emergency Stop only if you must cut an unauthorized session
                  immediately.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {sessions.map((s) => (
                  <Button
                    key={s.session_id}
                    type="button"
                    size="sm"
                    variant="destructive"
                    className="cursor-pointer rounded-full px-3.5"
                    onClick={() => {
                      setStopTarget(s);
                      setConfirmOtKill(false);
                      setStopReason("");
                    }}
                  >
                    <XCircle className="size-3.5" data-icon="inline-start" />
                    Stop {s.asset_name || s.asset_id}
                  </Button>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Access Decision Cards */}
        <Card className="rounded-xl border-hairline bg-surface/85 backdrop-blur-md">
          <CardHeader>
            <CardTitle className="text-sm">Access Decision Queue</CardTitle>
            <CardDescription>
              Grant time-limited access only when paired with an approved task or work order.
            </CardDescription>
          </CardHeader>
          <CardContent className="gap-3">
            {jitError && (
              <Alert variant="destructive">
                <AlertDescription>{jitError}</AlertDescription>
              </Alert>
            )}
            {jitNotice && (
              <Alert variant="info">
                <AlertDescription>{jitNotice}</AlertDescription>
              </Alert>
            )}
            <DataState
              isLoading={jitRequestsQuery.isLoading}
              error={jitRequestsQuery.error}
              isEmpty={requests.length === 0}
              emptyLabel="All caught up — no pending access requests."
              onRetry={() => jitRequestsQuery.refetch()}
            >
              <div className="flex flex-col gap-2.5">
                {requests.map((req) => {
                  const assetDisplay = assetNameMap.get(req.asset_id) ?? req.asset_id;
                  const siteDisplay = friendlySiteName(req.zone);
                  return (
                    <div
                      key={req.id}
                      className="flex flex-col gap-2 rounded-xl border border-hairline/80 bg-black/25 p-4 text-xs sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-primary">
                            {req.requester} &rarr; {assetDisplay}
                          </span>
                          <Badge variant="info">{siteDisplay}</Badge>
                          <Badge
                            variant={
                              req.status === "approved"
                                ? "success"
                                : req.status === "pending"
                                  ? "warning"
                                  : "danger"
                            }
                          >
                            {req.status}
                          </Badge>
                        </div>
                        <span className="text-secondary">{req.reason}</span>
                        <span className="text-[11px] text-muted">
                          {req.ticket_ref ? `Work Order: ${req.ticket_ref} · ` : ""}
                          Sign-offs: {req.approvers.length}/{req.approvals_required}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-1.5 shrink-0">
                        <Button
                          type="button"
                          size="sm"
                          className="cursor-pointer rounded-full px-3.5"
                          disabled={decideJit.isPending || req.status !== "pending"}
                          onClick={() => void handleDecideJit(req.id, "approve")}
                        >
                          <CheckCircle2 className="size-3.5" data-icon="inline-start" />
                          Approve
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="cursor-pointer rounded-full px-3.5"
                          disabled={decideJit.isPending || req.status !== "pending"}
                          onClick={() => void handleDecideJit(req.id, "deny")}
                        >
                          Decline
                        </Button>
                        {req.status === "approved" && (
                          <Button
                            type="button"
                            size="sm"
                            variant="destructive"
                            disabled={decideJit.isPending}
                            onClick={() => void handleDecideJit(req.id, "revoke")}
                          >
                            Revoke
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </DataState>
          </CardContent>
        </Card>
      </div>

      <Dialog open={Boolean(stopTarget)} onOpenChange={(open) => !open && setStopTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm Session Emergency Stop</DialogTitle>
            <DialogDescription>
              Halting active session on{" "}
              {stopTarget?.asset_name || stopTarget?.asset_id || stopTarget?.session_id} in{" "}
              {friendlySiteName(stopTarget?.zone ?? "")}.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleConfirmStop} className="flex flex-col gap-4">
            <Field>
              <FieldLabel>Authorization Reason</FieldLabel>
              <Input
                placeholder="Unauthorized setpoint write detected"
                value={stopReason}
                onChange={(e) => setStopReason(e.target.value)}
              />
            </Field>
            <div className="flex items-center justify-between rounded border border-hairline bg-subtle p-3 text-xs">
              <span>Explicit OT Kill Confirmation</span>
              <Button
                type="button"
                size="sm"
                variant={confirmOtKill ? "destructive" : "outline"}
                onClick={() => setConfirmOtKill((prev) => !prev)}
              >
                {confirmOtKill ? "OT Kill Confirmed" : "Confirm OT Kill"}
              </Button>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setStopTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="destructive" disabled={emergencyStop.isPending}>
                Execute Emergency Stop
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </AirlockPanel>
  );
}
