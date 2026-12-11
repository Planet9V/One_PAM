"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  CheckCircle2,
  Clock,
  ExternalLink,
  Lock,
  Pause,
  Play,
  Plus,
  ShieldCheck,
  Sparkles,
  Ticket,
  X,
} from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  useActiveSessionsQuery,
  useExtendSessionWindowMutation,
  useSimulateLiveGlassMutation,
  useSoftFreezeSessionMutation,
  useUnlockSessionGuardMutation,
} from "@/hooks/useAirlockQueries";
import type { ActiveSessionGuardItem, LiveGlassDemoPreset } from "@/lib/api";
import { formatCountdown, friendlySiteName } from "@/lib/workflowStudio";

interface AirlockLiveGlassCardProps {
  interactive?: boolean;
  allowDemoLaunch?: boolean;
  compact?: boolean;
  showDemoWalkthrough?: boolean;
}

function resolveRemainingSeconds(session: ActiveSessionGuardItem, nowMs: number): number {
  if (session.expires_at) {
    const parsed = Date.parse(session.expires_at);
    if (!Number.isNaN(parsed)) {
      return Math.max(0, Math.round((parsed - nowMs) / 1000));
    }
  }
  return Math.max(0, session.remaining_seconds ?? 1800);
}

export function AirlockLiveGlassCard({
  interactive = true,
  allowDemoLaunch = false,
  compact = false,
  showDemoWalkthrough = false,
}: AirlockLiveGlassCardProps) {
  const sessionsQuery = useActiveSessionsQuery();
  const softFreeze = useSoftFreezeSessionMutation();
  const extendWindow = useExtendSessionWindowMutation();
  const unlockSession = useUnlockSessionGuardMutation();
  const simulateLive = useSimulateLiveGlassMutation();

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [walkthroughDismissed, setWalkthroughDismissed] = useState(false);

  const sessions = sessionsQuery.data ?? [];
  const stepOneDone = sessions.length > 0;
  const stepTwoDone = sessions.some(
    (s) => s.frozen || (s.activity_ticker ?? []).some((item) => item.summary.includes("Frozen"))
  );
  const stepThreeDone = sessions.some((s) => (s.window_extensions ?? 0) > 0);

  useEffect(() => {
    if (sessions.length === 0) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [sessions.length]);

  const busy =
    softFreeze.isPending ||
    extendWindow.isPending ||
    unlockSession.isPending ||
    simulateLive.isPending;

  async function handlePauseOrResume(session: ActiveSessionGuardItem) {
    setNotice(null);
    setErrorMsg(null);
    try {
      if (session.frozen) {
        await unlockSession.mutateAsync(session.session_id);
        setNotice(
          `Resumed ${session.asset_name || session.asset_id} cleanly — vendor control restored.`
        );
      } else {
        await softFreeze.mutateAsync({
          sessionId: session.session_id,
          reason: "Paused safely by facility manager via Airlock Live Glass",
        });
        setNotice(
          `Process frozen safely on ${session.asset_name || session.asset_id} — plant outputs held steady.`
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to update live session posture.");
    }
  }

  async function handleExtend(session: ActiveSessionGuardItem) {
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await extendWindow.mutateAsync({
        sessionId: session.session_id,
        extraMinutes: 15,
      });
      setNotice(
        `Added +15 minutes to ${session.asset_name || session.asset_id} (${formatCountdown(res.remaining_seconds)} left).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to extend window.");
    }
  }

  async function handleDemoLaunch(preset: LiveGlassDemoPreset) {
    setNotice(null);
    setErrorMsg(null);
    try {
      const created = await simulateLive.mutateAsync(preset);
      setNotice(
        `Opened live monitored vendor session on ${created.asset_name || created.asset_id}.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Unable to start Live Glass demo session.");
    }
  }

  return (
    <Card className="border-hairline bg-surface/85 shadow-sm backdrop-blur-md">
      <CardHeader className={compact ? "pb-2" : "pb-3"}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <span
                className={`inline-block size-2.5 rounded-full ${
                  sessions.some((s) => s.frozen)
                    ? "bg-amber-400"
                    : sessions.length > 0
                      ? "bg-emerald-400 animate-pulse motion-reduce:animate-none"
                      : "bg-slate-400"
                }`}
              />
              Airlock Live Glass
            </CardTitle>
            <CardDescription>
              Real-time window into every vendor inside your plant — pause safely without dropping
              a controller, or grant extra time in one tap.
            </CardDescription>
          </div>

          <div className="flex items-center gap-2">
            <Badge variant={sessions.length > 0 ? "success" : "default"}>
              {sessions.length > 0
                ? `${sessions.length} Active ${sessions.length === 1 ? "Window" : "Windows"}`
                : "Airlocks Closed"}
            </Badge>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {showDemoWalkthrough && allowDemoLaunch && !walkthroughDismissed && (
          <div className="flex flex-col gap-3 rounded-xl border border-dutchOrange/35 bg-dutchOrange/5 px-4 py-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-primary">
                <Sparkles className="size-3.5 text-dutchOrange" />
                30-Second Live Glass Challenge
              </div>
              <div className="flex items-center gap-2">
                {!stepOneDone && interactive && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy}
                    onClick={() => void handleDemoLaunch("water_clearwell")}
                  >
                    Start Water Plant Demo
                  </Button>
                )}
                {stepThreeDone && (
                  <Button asChild type="button" size="sm" variant="outline">
                    <Link href="/audits">Open Evidence Binder</Link>
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  aria-label="Dismiss walkthrough"
                  onClick={() => setWalkthroughDismissed(true)}
                >
                  <X className="size-3.5" />
                </Button>
              </div>
            </div>
            <div className="grid gap-2 md:grid-cols-3">
              {[
                { done: stepOneDone, label: "1. Open live contractor session" },
                { done: stepTwoDone, label: "2. Click Pause Safely (Soft-Freeze)" },
                { done: stepThreeDone, label: "3. Add +15 Min & verify Evidence" },
              ].map((step) => (
                <div
                  key={step.label}
                  className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 ${
                    step.done
                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
                      : "border-hairline bg-canvas/60 text-secondary"
                  }`}
                >
                  <CheckCircle2 className="size-3.5 shrink-0" />
                  <span className="truncate font-medium">{step.label}</span>
                </div>
              ))}
            </div>
          </div>
        )}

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

        {sessions.length === 0 ? (
          <div className="flex flex-col gap-4 rounded-xl border border-hairline bg-subtle/70 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex size-10 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-400">
                  <ShieldCheck className="size-5" />
                </div>
                <div>
                  <p className="text-sm font-medium text-primary">
                    All plant airlocks closed — zero external hands on your controls.
                  </p>
                  <p className="text-xs text-muted">
                    When a contractor or engineer enters a substation, clearwell, or line PLC, their
                    live glass card appears here automatically.
                  </p>
                </div>
              </div>
              {interactive && (
                <Button asChild size="sm" variant="outline">
                  <Link href="/approvals">Review Approval Queue</Link>
                </Button>
              )}
            </div>

            {allowDemoLaunch && interactive && (
              <div className="flex flex-wrap items-center gap-2 border-t border-hairline pt-3">
                <span className="flex items-center gap-1.5 text-xs font-medium text-muted">
                  <Sparkles className="size-3.5 text-dutchOrange" />
                  Launch Live Vendor Simulation:
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void handleDemoLaunch("water_clearwell")}
                >
                  Water Plant Clearwell
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void handleDemoLaunch("substation_hmi")}
                >
                  Substation North HMI
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void handleDemoLaunch("metro_rail")}
                >
                  Metro Rail Turnout
                </Button>
              </div>
            )}
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {sessions.map((session) => {
              const remSec = resolveRemainingSeconds(session, nowMs);
              const tickerItems = (session.activity_ticker ?? []).slice(-3).reverse();
              const isFrozen = session.frozen;

              return (
                <div
                  key={session.session_id}
                  className={`flex flex-col justify-between gap-4 rounded-xl border p-5 transition-colors duration-300 ${
                    isFrozen
                      ? "border-amber-500/70 bg-amber-500/5"
                      : "border-emerald-500/35 bg-subtle/80"
                  }`}
                >
                  {/* Asset + Countdown Row */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold tracking-tight text-primary">
                          {session.asset_name || session.asset_id || "Protected Plant Asset"}
                        </h3>
                        {isFrozen ? (
                          <Badge variant="warning">Process Frozen — Output Held Safe</Badge>
                        ) : (
                          <Badge variant={session.read_only ? "info" : "success"}>
                            {session.read_only ? "Read-Only Supervised" : "Supervised Control"}
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-secondary">
                        {session.vendor_org || session.operator || "External Vendor"} ·{" "}
                        {friendlySiteName(session.zone)}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] text-muted">
                        {session.ticket_ref && (
                          <span className="inline-flex items-center gap-1 font-mono">
                            <Ticket className="size-3 text-dutchOrange" />
                            {session.ticket_ref}
                          </span>
                        )}
                        {session.protocol && <span>· {session.protocol}</span>}
                      </div>
                    </div>

                    <div className="flex flex-col items-end text-right">
                      <div
                        className={`flex items-center gap-1.5 font-mono text-xl font-semibold tabular-nums ${
                          isFrozen
                            ? "text-amber-400"
                            : remSec <= 180
                              ? "text-amber-400"
                              : "text-primary"
                        }`}
                      >
                        <Clock className="size-4 text-muted" />
                        {formatCountdown(remSec)}
                      </div>
                      <span className="text-[11px] text-muted">
                        {isFrozen ? "Input Locked Safe" : "remaining"}
                      </span>
                    </div>
                  </div>

                  {/* Plain-English Live Activity Ticker */}
                  <div className="space-y-1.5 rounded-lg border border-hairline bg-surface/80 px-3.5 py-2.5">
                    <div className="flex items-center justify-between text-[11px] font-medium text-muted">
                      <span className="flex items-center gap-1.5">
                        <Activity className="size-3 text-dutchOrange" />
                        Live Plant Activity
                      </span>
                      <span>
                        {isFrozen ? "Safe Hold Active" : "Recording & Shielding"}
                      </span>
                    </div>
                    {tickerItems.length > 0 ? (
                      <div className="space-y-1">
                        {tickerItems.map((entry, idx) => (
                          <div
                            key={`${entry.ts}-${idx}`}
                            className="flex items-center justify-between gap-2 text-xs"
                          >
                            <span className="text-primary">{entry.summary}</span>
                            <span className="shrink-0 text-[11px] text-muted">
                              {entry.posture}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-secondary">
                        Session active inside {friendlySiteName(session.zone)} — commands captured
                        with soft-exit protection.
                      </p>
                    )}
                  </div>

                  {/* Two Physical-Feeling Controls */}
                  {interactive && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant={isFrozen ? "default" : "outline"}
                          className={
                            isFrozen
                              ? ""
                              : "border-amber-500/60 text-amber-400 hover:bg-amber-500/10"
                          }
                          disabled={busy}
                          onClick={() => void handlePauseOrResume(session)}
                        >
                          {isFrozen ? (
                            <>
                              <Play className="size-3.5" data-icon="inline-start" />
                              Resume Session
                            </>
                          ) : (
                            <>
                              <Pause className="size-3.5" data-icon="inline-start" />
                              Pause Safely (Soft-Freeze)
                            </>
                          )}
                        </Button>

                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => void handleExtend(session)}
                        >
                          <Plus className="size-3.5" data-icon="inline-start" />
                          +15 Min
                        </Button>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {session.vendor_share_url && (
                          <Button asChild size="sm" variant="outline">
                            <a
                              href={session.vendor_share_url}
                              target="_blank"
                              rel="noreferrer"
                            >
                              <ExternalLink className="size-3.5" data-icon="inline-start" />
                              Open Vendor Screen
                              {session.vendor_pin ? ` (${session.vendor_pin})` : ""}
                            </a>
                          </Button>
                        )}
                        <Button asChild size="sm" variant="ghost">
                          <Link href="/approvals" className="text-xs text-muted hover:text-primary">
                            <Lock className="mr-1 size-3" />
                            Full Controls
                          </Link>
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
