"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  KeyRound,
  Pause,
  Play,
  Plus,
  ShieldCheck,
  Square,
  Ticket,
} from "lucide-react";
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
import { useDemoOps } from "@/context/DemoOpsContext";
import { hasAnyPermission } from "@/lib/navigation";
import {
  useActiveSessionsQuery,
  useAuditEventsQuery,
  useEmergencyStopSessionMutation,
  useExtendSessionWindowMutation,
  useGuestSharesQuery,
  useJitRequestsQuery,
  useSimulateLiveGlassMutation,
  useSoftFreezeSessionMutation,
  useTicketsQuery,
  useUnlockSessionGuardMutation,
} from "@/hooks/useAirlockQueries";
import type { ActiveSessionGuardItem, LiveGlassDemoPreset } from "@/lib/api";
import { formatCountdown, formatHumanTimestamp, friendlySiteName } from "@/lib/workflowStudio";
import {
  buildGovernanceChainSteps,
  buildLiveActivityFeed,
  matchSessionToTicket,
} from "@/components/ops/operationsMonitorModel";

function resolveRemainingSec(session: ActiveSessionGuardItem, nowMs: number): number {
  if (session.expires_at) {
    const parsed = Date.parse(session.expires_at);
    if (!Number.isNaN(parsed)) return Math.max(0, Math.round((parsed - nowMs) / 1000));
  }
  return Math.max(0, session.remaining_seconds ?? session.countdown_seconds ?? 1800);
}

export function LiveOpenAccessMonitor({
  isDemoMode,
  defaultDemoPreset = "water_clearwell",
}: {
  isDemoMode: boolean;
  defaultDemoPreset?: LiveGlassDemoPreset;
}) {
  const { principal } = useAuth();
  const { openGrantDrawer } = useDemoOps();
  const canControlSessions = hasAnyPermission(["jit:decide"], principal);
  const canGrantPass = hasAnyPermission(["single_use:issue", "jit:request"], principal);
  const activeSessionsQuery = useActiveSessionsQuery();
  const ticketsQuery = useTicketsQuery("all");
  const jitRequestsQuery = useJitRequestsQuery();
  const guestSharesQuery = useGuestSharesQuery();
  const auditEventsQuery = useAuditEventsQuery();

  const softFreeze = useSoftFreezeSessionMutation();
  const unlockGuard = useUnlockSessionGuardMutation();
  const extendWindow = useExtendSessionWindowMutation();
  const emergencyStop = useEmergencyStopSessionMutation();
  const simulateLive = useSimulateLiveGlassMutation();

  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [closeTarget, setCloseTarget] = useState<ActiveSessionGuardItem | null>(null);
  const [closeReason, setCloseReason] = useState("Maintenance window completed by operator");

  const sessions = useMemo(() => activeSessionsQuery.data ?? [], [activeSessionsQuery.data]);
  const tickets = useMemo(() => ticketsQuery.data ?? [], [ticketsQuery.data]);
  const jitRequests = useMemo(() => jitRequestsQuery.data ?? [], [jitRequestsQuery.data]);
  const guestShares = useMemo(() => guestSharesQuery.data ?? [], [guestSharesQuery.data]);
  const auditEvents = useMemo(() => auditEventsQuery.data ?? [], [auditEventsQuery.data]);

  useEffect(() => {
    if (sessions.length === 0) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [sessions.length]);

  const focusedSession =
    sessions.find((s) => s.session_id === selectedSessionId) ?? sessions[0] ?? null;

  const focusedMatch = useMemo(
    () =>
      focusedSession
        ? matchSessionToTicket(focusedSession, tickets, jitRequests, guestShares)
        : null,
    [focusedSession, tickets, jitRequests, guestShares]
  );

  const focusedFeed = useMemo(
    () => (focusedSession ? buildLiveActivityFeed(focusedSession, auditEvents) : []),
    [focusedSession, auditEvents]
  );

  const busy =
    softFreeze.isPending ||
    unlockGuard.isPending ||
    extendWindow.isPending ||
    emergencyStop.isPending ||
    simulateLive.isPending;

  const handlePauseOrResume = async (session: ActiveSessionGuardItem) => {
    setNotice(null);
    setErrorMsg(null);
    try {
      if (session.frozen) {
        await unlockGuard.mutateAsync(session.session_id);
        setNotice(`Resumed supervised control on ${session.asset_name || session.asset_id}.`);
      } else {
        await softFreeze.mutateAsync({
          sessionId: session.session_id,
          reason: "Paused safely by operations monitor",
        });
        setNotice(
          `Paused safely (Soft-Freeze) on ${session.asset_name || session.asset_id} — equipment outputs held steady.`
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Unable to update live session.");
    }
  };

  const handleExtend = async (session: ActiveSessionGuardItem) => {
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await extendWindow.mutateAsync({
        sessionId: session.session_id,
        extraMinutes: 15,
      });
      setNotice(
        `Extended timeout by +15 min on ${session.asset_name || session.asset_id} (${formatCountdown(res.remaining_seconds)} remaining).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Unable to extend window.");
    }
  };

  const handleTestAnomalyFreeze = async (session: ActiveSessionGuardItem) => {
    setNotice(null);
    setErrorMsg(null);
    try {
      await softFreeze.mutateAsync({
        sessionId: session.session_id,
        reason: "Sentinel blocked unsafe Modbus FC06 coil write — outputs held steady (OT Soft-Freeze)",
      });
      setNotice(
        `Anomaly intercepted on ${session.asset_name || session.asset_id}: Sentinel engaged OT-Safe Soft-Freeze while keeping live PLC/HMI telemetry online.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Unable to trigger Soft-Freeze demo.");
    }
  };

  const handleConfirmClose = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!closeTarget) return;
    setNotice(null);
    setErrorMsg(null);
    try {
      await emergencyStop.mutateAsync({
        sessionId: closeTarget.session_id,
        confirm_ot_kill: true,
        reason: closeReason.trim() || "Closed by operations monitor",
      });
      setNotice(`Closed open access window on ${closeTarget.asset_name || closeTarget.asset_id} and sealed audit log.`);
      setCloseTarget(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Unable to close access window.");
    }
  };

  return (
    <div className="space-y-3">
      {notice && (
        <Alert variant="info">
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      )}
      {errorMsg && (
        <Alert variant="destructive">
          <AlertDescription>{errorMsg}</AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 xl:grid-cols-12">
        {/* Left: Open Access Windows & Live Controls */}
        <Card className="xl:col-span-7">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Eye className="size-4 text-dutchOrange" />
                  Live Open Access Windows
                  <Badge variant={sessions.length > 0 ? "success" : "default"}>
                    {sessions.length > 0 ? `${sessions.length} OPEN` : "0 OPEN · LOCKED"}
                  </Badge>
                </CardTitle>
                <CardDescription>
                  Watch active contractor windows, timeouts, and authorization tickets — pause or
                  close access in one click.
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <Button asChild size="sm" variant="outline">
                  <Link href="/graph">Open Map View →</Link>
                </Button>
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-3">
            {sessions.length === 0 ? (
              <div className="flex flex-col items-start justify-between gap-4 rounded-xl border border-dashed border-hairline bg-subtle/60 p-5 sm:flex-row sm:items-center">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-sm font-semibold text-primary">
                    <ShieldCheck className="size-4 text-emerald-500" />
                    All Facility Airlocks Closed · 0 Standing Access
                  </div>
                  <p className="text-xs text-secondary">
                    No external vendors or contractors are inside your OT perimeter right now.
                    Issue a ticket-matched vendor pass to open a timed supervised window.
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  {canGrantPass && (
                    <Button
                      type="button"
                      size="sm"
                      className="cursor-pointer"
                      onClick={() => openGrantDrawer()}
                    >
                      <KeyRound className="size-3.5" data-icon="inline-start" />
                      Grant Vendor Access
                    </Button>
                  )}
                  {isDemoMode && canControlSessions && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      className="cursor-pointer"
                      onClick={() => void simulateLive.mutateAsync(defaultDemoPreset)}
                    >
                      <Play className="size-3.5 text-dutchOrange" data-icon="inline-start" />
                      Simulate Live Window
                    </Button>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {sessions.map((session) => {
                  const isFocused = focusedSession?.session_id === session.session_id;
                  const match = matchSessionToTicket(session, tickets, jitRequests, guestShares);
                  const governance = buildGovernanceChainSteps(session, match, jitRequests);
                  const remaining = resolveRemainingSec(session, nowMs);
                  const pct = Math.max(4, Math.min(100, Math.round((remaining / 3600) * 100)));

                  return (
                    <div
                      key={session.session_id}
                      onClick={() => setSelectedSessionId(session.session_id)}
                      className={`cursor-pointer rounded-xl border p-4 transition-all ${
                        session.frozen
                          ? "border-amber-500/60 bg-amber-500/5"
                          : isFocused
                            ? "border-emerald-500/60 bg-emerald-500/5 ring-1 ring-emerald-500/25"
                            : "border-hairline bg-subtle/40 hover:border-dutchOrange/40"
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant={session.frozen ? "warning" : "success"}>
                              <span
                                className={`mr-1.5 inline-block size-1.5 rounded-full ${
                                  session.frozen ? "bg-amber-500" : "animate-pulse bg-emerald-500"
                                }`}
                              />
                              {session.frozen ? "PAUSED SAFELY" : "OPEN · SUPERVISED"}
                            </Badge>
                            <span className="text-sm font-semibold text-primary">
                              {session.asset_name || session.asset_id}
                            </span>
                            <Badge variant="default">{friendlySiteName(session.zone)}</Badge>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 text-xs text-secondary">
                            <span>
                              Vendor / User:{" "}
                              <strong className="text-primary">{session.operator}</strong>
                            </span>
                            <span>·</span>
                            <span className="font-mono text-[11px]">
                              {session.protocol || "Supervised OT"}
                            </span>
                            <span>·</span>
                            {match.matched && match.ticket ? (
                              <span className="inline-flex items-center gap-1 rounded bg-infoSoft px-1.5 py-0.5 font-mono text-[11px] font-semibold text-info">
                                <Ticket className="size-3" />
                                {match.ticket.ticket_ref}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded bg-warningSoft px-1.5 py-0.5 text-[11px] font-medium text-warning">
                                <AlertTriangle className="size-3" />
                                No Work Ticket Linked
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Live Monospace Countdown */}
                        <div className="text-right">
                          <div className="flex items-center justify-end gap-1.5 font-mono text-2xl font-bold tabular-nums text-primary">
                            <Clock className="size-4 text-dutchOrange" />
                            {formatCountdown(remaining)}
                          </div>
                          <div className="text-[10px] uppercase tracking-wider text-muted">
                            Auto-Closes on Timeout
                          </div>
                        </div>
                      </div>

                      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-hairline">
                        <div
                          className={`h-full rounded-full transition-all ${
                            session.frozen ? "bg-amber-500" : "bg-emerald-500"
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>

                      {/* Inline 5-Dot ITIL Governance Chain */}
                      <div
                        data-testid="itil-governance-chain"
                        className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-hairline/70 bg-surface/70 px-2.5 py-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                          {governance.steps.map((step, idx) => (
                            <React.Fragment key={step.id}>
                              <span className="inline-flex items-center gap-1 font-medium text-secondary">
                                <span
                                  className={`inline-block size-2 rounded-full ${
                                    step.status === "done"
                                      ? idx === governance.steps.length - 1
                                        ? "al-beacon-live bg-emerald-500"
                                        : "bg-emerald-500"
                                      : step.status === "warn"
                                        ? "al-beacon-amber bg-amber-500"
                                        : step.status === "active"
                                          ? "al-beacon-live bg-sky-500"
                                          : "bg-hairline"
                                  }`}
                                />
                                <span
                                  className={
                                    step.status === "warn"
                                      ? "text-amber-500"
                                      : step.status === "done"
                                        ? "text-primary"
                                        : "text-muted"
                                  }
                                >
                                  {step.label}
                                </span>
                              </span>
                              {idx < governance.steps.length - 1 && (
                                <span className="text-muted">→</span>
                              )}
                            </React.Fragment>
                          ))}
                        </div>
                        <Link
                          href={governance.watchHref}
                          className="font-mono text-[10px] font-semibold text-dutchOrange hover:underline"
                        >
                          Watch Live →
                        </Link>
                      </div>

                      <div
                        className="mt-3.5 flex flex-wrap items-center justify-between gap-2"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          {canControlSessions ? (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                variant={session.frozen ? "default" : "outline"}
                                className="h-8 cursor-pointer text-xs"
                                disabled={busy}
                                onClick={() => void handlePauseOrResume(session)}
                              >
                                {session.frozen ? (
                                  <>
                                    <Play className="size-3.5" data-icon="inline-start" />
                                    Resume Access
                                  </>
                                ) : (
                                  <>
                                    <Pause className="size-3.5 text-amber-500" data-icon="inline-start" />
                                    Pause Safely
                                  </>
                                )}
                              </Button>

                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-8 cursor-pointer text-xs"
                                disabled={busy}
                                onClick={() => void handleExtend(session)}
                              >
                                <Plus className="size-3.5" data-icon="inline-start" />
                                15 Min
                              </Button>

                              <Button
                                type="button"
                                size="sm"
                                variant="destructive"
                                className="h-8 cursor-pointer text-xs"
                                disabled={busy}
                                onClick={() => setCloseTarget(session)}
                              >
                                <Square className="size-3" data-icon="inline-start" />
                                Close Access Now
                              </Button>

                              {isDemoMode && !session.frozen && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="h-8 cursor-pointer border-amber-500/40 text-xs text-amber-600 hover:bg-amber-500/10 dark:text-amber-400"
                                  disabled={busy}
                                  onClick={() => void handleTestAnomalyFreeze(session)}
                                >
                                  <AlertTriangle className="size-3.5" data-icon="inline-start" />
                                  Test Anomaly → Soft-Freeze
                                </Button>
                              )}
                            </>
                          ) : (
                            <span className="text-[11px] text-muted">
                              Read-only monitor view (Approver or Admin role required to pause/close)
                            </span>
                          )}
                        </div>

                        {match.share ? (
                          <Button asChild type="button" size="sm" variant="ghost" className="h-8 text-xs">
                            <a
                              href={`/share/${match.share.share_id}`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              <ExternalLink className="mr-1 size-3.5 text-dutchOrange" />
                              Vendor View
                            </a>
                          </Button>
                        ) : session.vendor_share_url ? (
                          <Button asChild type="button" size="sm" variant="ghost" className="h-8 text-xs">
                            <a
                              href={session.vendor_share_url}
                              target="_blank"
                              rel="noreferrer"
                            >
                              <ExternalLink className="mr-1 size-3.5 text-dutchOrange" />
                              Vendor View
                            </a>
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Right: Real-Time "What the Vendor / User Is Doing" Monitor & Ticket Match */}
        <Card className="xl:col-span-5">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Activity className="size-4 text-dutchOrange" />
              Live Vendor Activity &amp; Ticket Match
            </CardTitle>
            <CardDescription>
              Real-time command stream, protocol guard verdicts, and work-order authorization check.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-3">
            {!focusedSession ? (
              <div className="rounded-xl border border-hairline bg-subtle/50 p-5 text-center text-xs text-muted">
                Select or open a supervised access window to watch live vendor commands, HMI reads,
                Modbus/DNP3 guardrail verdicts, and matched Work Ticket authorization here.
              </div>
            ) : (
              <>
                {/* Matched Work Ticket Card */}
                <div
                  className={`rounded-lg border p-3 text-xs ${
                    focusedMatch?.matched
                      ? "border-emerald-500/35 bg-emerald-500/5"
                      : "border-amber-500/45 bg-amber-500/5"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-primary">
                      {focusedMatch?.matched
                        ? `Matched Work Ticket: ${focusedMatch.ticket?.ticket_ref}`
                        : "Attention: No Work Ticket Linked"}
                    </span>
                    <Badge variant={focusedMatch?.matched ? "success" : "warning"}>
                      {focusedMatch?.matched ? "Authorized" : "Unlinked"}
                    </Badge>
                  </div>
                  <p className="mt-1 text-[11px] text-secondary">
                    {focusedMatch?.ticket?.title ||
                      "Link a Work Ticket in Work Tickets or issue via Grant Vendor Access for full audit correlation."}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 font-mono text-[10px] text-muted">
                    <span>{focusedMatch?.approverSummary}</span>
                    <span>·</span>
                    <span>Target: {focusedSession.asset_id}</span>
                  </div>
                </div>

                {/* Live Activity Stream */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-muted">
                    <span>What {focusedSession.operator} is doing live</span>
                    <Link href="/sessions" className="font-normal normal-case text-dutchOrange hover:underline">
                      Full Replay →
                    </Link>
                  </div>

                  <div className="max-h-[290px] space-y-1.5 overflow-y-auto pr-1">
                    {focusedFeed.length === 0 ? (
                      <div className="rounded-lg border border-hairline bg-subtle/50 p-3 text-xs text-muted">
                        Session open — waiting for first vendor command or HMI action...
                      </div>
                    ) : (
                      focusedFeed.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-start justify-between gap-2 rounded-lg border border-hairline bg-subtle/50 px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`size-2 shrink-0 rounded-full ${
                                  item.tone === "block"
                                    ? "bg-red-500"
                                    : item.tone === "warn"
                                      ? "bg-amber-500"
                                      : "bg-emerald-500"
                                }`}
                              />
                              <span className="font-medium text-primary">{item.summary}</span>
                            </div>
                            <div className="mt-0.5 font-mono text-[10px] text-muted">
                              {item.actor} · {formatHumanTimestamp(item.ts)}
                            </div>
                          </div>
                          <Badge
                            variant={
                              item.tone === "block"
                                ? "danger"
                                : item.tone === "warn"
                                  ? "warning"
                                  : "success"
                            }
                            className="shrink-0 text-[10px]"
                          >
                            {item.tone === "block"
                              ? "Blocked"
                              : item.tone === "warn"
                                ? "Guarded"
                                : "Allowed"}
                          </Badge>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Close Access Now Confirmation Dialog */}
      <Dialog open={Boolean(closeTarget)} onOpenChange={(o) => !o && setCloseTarget(null)}>
        <DialogContent className="max-w-md rounded-xl border border-hairline bg-surface p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold text-primary">
              Close Open Access Window Immediately?
            </DialogTitle>
            <DialogDescription className="text-xs text-secondary">
              This revokes{" "}
              <strong className="text-primary">{closeTarget?.operator}</strong>&apos;s access to{" "}
              <strong className="text-primary">
                {closeTarget?.asset_name || closeTarget?.asset_id}
              </strong>{" "}
              and seals the closure reason into the tamper-evident audit chain.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleConfirmClose(e)} className="space-y-4">
            <Field>
              <FieldLabel>Closure Reason (Audited)</FieldLabel>
              <Input
                value={closeReason}
                onChange={(e) => setCloseReason(e.target.value)}
                required
                minLength={3}
              />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={() => setCloseTarget(null)}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant="destructive"
                size="sm"
                disabled={emergencyStop.isPending}
              >
                <CheckCircle2 className="mr-1 size-3.5" />
                Confirm Close &amp; Seal
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
