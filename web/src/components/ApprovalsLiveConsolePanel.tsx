"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  Pause,
  RefreshCw,
  ShieldAlert,
  Unlock,
  XCircle,
} from "lucide-react";
import { AirlockPanel } from "@/components/shared/AirlockPanel";
import { DataState } from "@/components/shared/DataState";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
  useDecideJitMutation,
  useEmergencyStopSessionMutation,
  useJitRequestsQuery,
  usePauseSessionExitMutation,
  useUnlockSessionGuardMutation,
} from "@/hooks/useAirlockQueries";
import type { ActiveSessionGuardItem } from "@/lib/api";

export function ApprovalsLiveConsolePanel() {
  const { principal } = useAuth();
  const activeSessionsQuery = useActiveSessionsQuery();
  const jitRequestsQuery = useJitRequestsQuery();

  const pauseExit = usePauseSessionExitMutation();
  const unlockGuard = useUnlockSessionGuardMutation();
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
  const approverName = principal?.username || "approver";

  const handlePause = async (sessionId: string) => {
    setGuardNotice(null);
    setGuardError(null);
    try {
      await pauseExit.mutateAsync({ sessionId, extraSeconds: 60 });
      setGuardNotice(`Extended soft-exit countdown by +60s for session ${sessionId}.`);
    } catch (err) {
      setGuardError(err instanceof Error ? err.message : "Failed to pause soft-exit.");
    }
  };

  const handleUnlock = async (sessionId: string) => {
    setGuardNotice(null);
    setGuardError(null);
    try {
      await unlockGuard.mutateAsync(sessionId);
      setGuardNotice(`Unlocked frozen OT session ${sessionId}.`);
    } catch (err) {
      setGuardError(err instanceof Error ? err.message : "Failed to unlock session.");
    }
  };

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
      setGuardNotice(`Emergency stop executed for session ${stopTarget.session_id}.`);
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
        `Applied ${decision} to ${updated.id} (status: ${updated.status}, approvers: ${updated.approvers.join(", ")}).`
      );
    } catch (err) {
      setJitError(err instanceof Error ? err.message : "Failed to submit JIT decision.");
    }
  };

  return (
    <AirlockPanel
      icon={<ShieldAlert className="size-4 text-dutchOrange" />}
      title="4-Eyes Approvals & Live OT Session Guard Console"
      description="Monitor active SSH/Serial/RDP sessions, intervene on Sentinel Soft-Exit freezes, and approve or revoke JIT elevation requests."
      badges={
        <Badge variant="accent">
          {sessions.length} Active Sessions ·{" "}
          {requests.filter((r) => r.status === "pending").length} Pending JIT
        </Badge>
      }
    >
      <div className="flex flex-col gap-6">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-sm">Live Active Sessions & OT Soft-Exit Guards</CardTitle>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void activeSessionsQuery.refetch()}
              >
                <RefreshCw className="size-3.5" data-icon="inline-start" />
                Refresh
              </Button>
            </div>
          </CardHeader>
          <CardContent className="gap-3">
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
            <DataState
              isLoading={activeSessionsQuery.isLoading}
              error={activeSessionsQuery.error}
              isEmpty={sessions.length === 0}
              emptyLabel="No live active sessions or OT session guards right now."
              onRetry={() => activeSessionsQuery.refetch()}
            >
              <div className="grid gap-3 md:grid-cols-2">
                {sessions.map((s) => (
                  <div
                    key={s.session_id}
                    className="flex flex-col gap-2 rounded-md border border-hairline bg-subtle p-4 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-col gap-0.5">
                        <span className="font-mono font-semibold text-primary">
                          {s.session_id}
                        </span>
                        <span className="text-muted">
                          operator={s.operator} · asset={s.asset_id}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        <Badge variant="info">{s.zone}</Badge>
                        <Badge variant={s.frozen ? "danger" : "success"}>{s.state}</Badge>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span className="font-mono text-[11px] text-muted">
                        countdown={s.countdown_seconds}s · frozen={String(s.frozen)}
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={pauseExit.isPending}
                          onClick={() => void handlePause(s.session_id)}
                        >
                          <Pause className="size-3.5" data-icon="inline-start" />
                          Pause +60s
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={unlockGuard.isPending}
                          onClick={() => void handleUnlock(s.session_id)}
                        >
                          <Unlock className="size-3.5" data-icon="inline-start" />
                          Unlock
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          onClick={() => {
                            setStopTarget(s);
                            setConfirmOtKill(false);
                            setStopReason("");
                          }}
                        >
                          <XCircle className="size-3.5" data-icon="inline-start" />
                          Emergency Stop
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </DataState>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">JIT Elevation Approval Queue</CardTitle>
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
              emptyLabel="No JIT elevation requests found."
              onRetry={() => jitRequestsQuery.refetch()}
            >
              <div className="flex flex-col gap-2.5">
                {requests.map((req) => (
                  <div
                    key={req.id}
                    className="flex flex-col gap-2 rounded-md border border-hairline bg-subtle p-4 text-xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex flex-col gap-0.5">
                        <span className="font-semibold text-primary">
                          {req.requester} → {req.asset_id} ({req.zone})
                        </span>
                        <span className="text-secondary">{req.reason}</span>
                        <span className="font-mono text-[11px] text-muted">
                          id={req.id} · ticket={req.ticket_ref || "none"} · approvers=
                          {req.approvers.length}/{req.approvals_required}
                        </span>
                      </div>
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

                    <div className="flex flex-wrap justify-end gap-1.5">
                      <Button
                        type="button"
                        size="sm"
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
                        disabled={decideJit.isPending || req.status !== "pending"}
                        onClick={() => void handleDecideJit(req.id, "deny")}
                      >
                        Deny
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        disabled={decideJit.isPending || req.status !== "approved"}
                        onClick={() => void handleDecideJit(req.id, "revoke")}
                      >
                        Revoke
                      </Button>
                    </div>
                  </div>
                ))}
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
              Halting active session {stopTarget?.session_id} in zone {stopTarget?.zone}.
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
              <span>Explicit OT Kill Confirmation (`confirm_ot_kill`)</span>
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
