"use client";

import React, { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, CheckCircle2, Copy, ExternalLink, ShieldAlert, UserCheck, XCircle } from "lucide-react";
import { canCurrentUserDecideRequest } from "@/components/ops/operationsMonitorModel";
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
import type { ActiveSessionGuardItem, JITRequestOut } from "@/lib/api";
import { friendlySiteName } from "@/lib/workflowStudio";

type JitRequestWithAutoPass = JITRequestOut & {
  issued_share_id?: string;
  issued_verification_code?: string;
};

const DEMO_SECOND_APPROVERS = [
  { username: "elena", pass: "OTLead!2026", label: "Switch to Elena (2nd Approver)" },
  { username: "claire", pass: "OTLead!2026", label: "Switch to Claire (2nd Approver)" },
  { username: "marcus", pass: "OTLead!2026", label: "Switch to Marcus (2nd Approver)" },
] as const;

export function ApprovalsLiveConsolePanel() {
  const { principal, signIn } = useAuth();
  const queryClient = useQueryClient();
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
  const [switchingApproverId, setSwitchingApproverId] = useState<string | null>(null);
  const [copiedPassId, setCopiedPassId] = useState<string | null>(null);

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
  const isDemoMode =
    Boolean(metaQuery.data?.demo_sandbox) || metaQuery.data?.production_mode === false;

  const pickDemoSecondApprover = (req: JITRequestOut) => {
    const blocked = new Set<string>([
      req.requester.trim().toLowerCase(),
      ...req.approvers.map((a) => a.trim().toLowerCase()),
      (principal?.username || "").trim().toLowerCase(),
    ]);
    return (
      DEMO_SECOND_APPROVERS.find((candidate) => !blocked.has(candidate.username)) ??
      DEMO_SECOND_APPROVERS[0]
    );
  };

  const handleSwitchDemoApprover = async (
    requestId: string,
    target: (typeof DEMO_SECOND_APPROVERS)[number]
  ) => {
    setJitNotice(null);
    setJitError(null);
    setSwitchingApproverId(requestId);
    try {
      await signIn(target.username, target.pass);
      await queryClient.invalidateQueries();
      setJitNotice(
        `Switched demo operator to ${target.username} — ready to record second-approver sign-off.`
      );
    } catch (err) {
      setJitError(err instanceof Error ? err.message : `Failed to switch to ${target.username}.`);
    } finally {
      setSwitchingApproverId(null);
    }
  };

  const handleCopyVendorPass = async (shareId: string, pin?: string) => {
    if (typeof window === "undefined" || !navigator.clipboard) return;
    const url = `${window.location.origin}/share/${shareId}`;
    const text = pin ? `${url} (PIN: ${pin})` : url;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedPassId(shareId);
      window.setTimeout(() => {
        setCopiedPassId((prev) => (prev === shareId ? null : prev));
      }, 2000);
    } catch {
      setJitNotice(`Vendor pass link: ${text}`);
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
      const updated = (await decideJit.mutateAsync({
        requestId,
        approver: approverName,
        decision,
      })) as JitRequestWithAutoPass;
      if (decision === "approve" && updated.issued_share_id) {
        setJitNotice(
          `Approved (${updated.approvers.length}/${updated.approvals_required} sign-offs) and auto-minted vendor pass /share/${updated.issued_share_id}${
            updated.issued_verification_code ? ` (PIN ${updated.issued_verification_code})` : ""
          }.`
        );
      } else {
        setJitNotice(
          `Recorded ${decision} decision cleanly (${updated.approvers.length}/${updated.approvals_required} sign-offs).`
        );
      }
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
          <Card className="rounded-xl border-rose-500/25 bg-rose-500/5">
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
        <Card>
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
                {requests.map((rawReq) => {
                  const req = rawReq as JitRequestWithAutoPass;
                  const assetDisplay = assetNameMap.get(req.asset_id) ?? req.asset_id;
                  const siteDisplay = friendlySiteName(req.zone);
                  const guard = canCurrentUserDecideRequest(req, principal?.username);
                  const secondApprover =
                    isDemoMode && req.status === "pending" && !guard.allowed
                      ? pickDemoSecondApprover(req)
                      : null;
                  const issuedShareId = req.issued_share_id?.trim() || "";
                  const issuedPin = req.issued_verification_code?.trim() || "";
                  return (
                    <div
                      key={req.id}
                      className="flex flex-col gap-3 rounded-xl border border-hairline bg-subtle/50 p-4 text-xs"
                    >
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex flex-col gap-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-primary">
                              {req.requester} &rarr; {assetDisplay}
                            </span>
                            <Badge variant="info">{siteDisplay}</Badge>
                            {req.ticket_ref ? (
                              <Badge variant="info" className="font-mono">
                                {req.ticket_ref}
                              </Badge>
                            ) : (
                              <Badge variant="warning">No Work Ticket</Badge>
                            )}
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
                            Sign-offs: {req.approvers.length}/{req.approvals_required}
                            {!guard.allowed && guard.reason ? ` · ${guard.reason}` : ""}
                          </span>
                        </div>

                        <div className="flex shrink-0 flex-wrap gap-1.5">
                          {secondApprover && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="cursor-pointer rounded-md border-dutchOrange/50 px-3 text-dutchOrange hover:bg-dutchOrange/10"
                              disabled={switchingApproverId === req.id}
                              onClick={() =>
                                void handleSwitchDemoApprover(req.id, secondApprover)
                              }
                            >
                              <UserCheck className="size-3.5" data-icon="inline-start" />
                              {switchingApproverId === req.id
                                ? "Switching..."
                                : secondApprover.label}
                            </Button>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            className="cursor-pointer rounded-md px-3.5"
                            disabled={decideJit.isPending || !guard.allowed}
                            onClick={() => void handleDecideJit(req.id, "approve")}
                          >
                            <CheckCircle2 className="size-3.5" data-icon="inline-start" />
                            Approve
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="cursor-pointer rounded-md px-3.5"
                            disabled={decideJit.isPending || !guard.allowed}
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

                      {req.status === "approved" && issuedShareId && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                              Auto-Minted Vendor Pass
                            </span>
                            <a
                              href={`/share/${issuedShareId}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 font-mono font-medium text-primary underline decoration-emerald-500/60 underline-offset-2 hover:text-dutchOrange"
                            >
                              /share/{issuedShareId}
                              <ExternalLink className="size-3" />
                            </a>
                            {issuedPin && (
                              <Badge variant="success" className="font-mono">
                                PIN: {issuedPin}
                              </Badge>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 cursor-pointer rounded-md px-2.5 text-[11px]"
                              onClick={() => void handleCopyVendorPass(issuedShareId, issuedPin)}
                            >
                              {copiedPassId === issuedShareId ? (
                                <>
                                  <Check className="size-3" data-icon="inline-start" />
                                  Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="size-3" data-icon="inline-start" />
                                  Copy Invite
                                </>
                              )}
                            </Button>
                            <Button
                              asChild
                              size="sm"
                              className="h-7 cursor-pointer rounded-md px-2.5 text-[11px]"
                            >
                              <a
                                href={`/share/${issuedShareId}`}
                                target="_blank"
                                rel="noreferrer"
                              >
                                Open Pass
                              </a>
                            </Button>
                          </div>
                        </div>
                      )}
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
