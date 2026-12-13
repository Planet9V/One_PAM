"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ExternalLink,
  Pause,
  Play,
  Plus,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { HERO_SERIF } from "@/components/airlock/sectionType";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  useActiveSessionsQuery,
  useExtendSessionWindowMutation,
  useSimulateLiveGlassMutation,
  useSoftFreezeSessionMutation,
  useUnlockSessionGuardMutation,
} from "@/hooks/useAirlockQueries";
import type { ActiveSessionGuardItem, LiveGlassDemoPreset } from "@/lib/api";
import { formatCountdown, friendlySiteName } from "@/lib/workflowStudio";

export interface AirlockLiveGlassCardProps {
  /** Whether Pause Safely, +15 Min, and quick launch buttons are interactive. */
  interactive?: boolean;
  /** Whether demo preset buttons appear when zero sessions are active. */
  allowDemoLaunch?: boolean;
  /** Compact vertical padding variant for secondary placements. */
  compact?: boolean;
  /** Whether to show the 3-step interactive walkthrough banner above the glass card. */
  showDemoWalkthrough?: boolean;
  /** Automatically activate the Water Plant Clearwell demo window once if initial state is empty. */
  autoDemoOnEmpty?: boolean;
  /** Force single-column showcase layout (Right Slab of the Obsidian Glass Room). */
  singleColumn?: boolean;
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

/**
 * Right slab of the Obsidian Glass Room: monumental ticking countdown, plain-English
 * activity line, and two tactile physical controls (Pause Safely & +15 Min).
 */
export function AirlockLiveGlassCard({
  interactive = true,
  allowDemoLaunch = false,
  compact = false,
  showDemoWalkthrough = false,
  autoDemoOnEmpty = false,
  singleColumn = false,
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
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const autoTriggeredRef = useRef(false);

  const sessions = sessionsQuery.data ?? [];
  const stepOneDone = sessions.length > 0;
  const stepTwoDone = sessions.some(
    (s) => s.frozen || (s.activity_ticker ?? []).some((item) => item.summary.includes("Frozen"))
  );
  const stepThreeDone = sessions.some((s) => (s.window_extensions ?? 0) > 0);

  useEffect(() => {
    if (
      autoDemoOnEmpty &&
      interactive &&
      sessionsQuery.isSuccess &&
      sessions.length === 0 &&
      !autoTriggeredRef.current &&
      !simulateLive.isPending
    ) {
      autoTriggeredRef.current = true;
      simulateLive.mutate("water_clearwell");
    }
  }, [
    autoDemoOnEmpty,
    interactive,
    sessionsQuery.isSuccess,
    sessions.length,
    simulateLive,
  ]);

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

  const hasActive = sessions.length > 0;
  const anyFrozen = sessions.some((s) => s.frozen);
  const focalSession =
    sessions.find((s) => s.session_id === selectedSessionId) ?? sessions[0] ?? null;
  const displayedSessions = singleColumn && focalSession ? [focalSession] : sessions;

  return (
    <section
      className={`relative flex h-full flex-col justify-between gap-6 overflow-hidden rounded-3xl border backdrop-blur-xl transition-all duration-300 ${
        compact ? "p-5" : "p-7 sm:p-8"
      } ${
        anyFrozen
          ? "border-amber-400/45 bg-surface/95 shadow-[0_24px_80px_-20px_rgba(245,158,11,0.22),inset_0_1px_0_rgba(255,255,255,0.08)]"
          : hasActive
            ? "border-dutchOrange/35 bg-surface/95 shadow-[0_24px_80px_-20px_rgba(200,75,32,0.2),inset_0_1px_0_rgba(255,255,255,0.08)]"
            : "border-white/[0.08] bg-surface/90 shadow-[0_24px_70px_-24px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.06)]"
      }`}
      style={{
        backgroundImage: hasActive
          ? anyFrozen
            ? "radial-gradient(ellipse 460px 240px at 50% 10%, rgba(245, 158, 11, 0.12), transparent 72%)"
            : "radial-gradient(ellipse 460px 240px at 50% 10%, rgba(200, 75, 32, 0.14), transparent 72%)"
          : undefined,
      }}
    >
      {/* Optional Walkthrough Banner (only outside calm Home) */}
      {showDemoWalkthrough && allowDemoLaunch && !walkthroughDismissed && (
        <div className="flex flex-col gap-3 rounded-2xl border border-dutchOrange/30 bg-dutchOrange/5 px-4 py-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 font-medium text-primary">
              <Sparkles className="size-3.5 text-dutchOrange" />
              30-Second Live Glass Challenge
            </span>
            <div className="flex items-center gap-2">
              {!stepOneDone && interactive && (
                <Button
                  type="button"
                  size="sm"
                  className="rounded-full"
                  disabled={busy}
                  onClick={() => void handleDemoLaunch("water_clearwell")}
                >
                  Start Water Plant Demo
                </Button>
              )}
              {stepThreeDone && (
                <Button asChild type="button" size="sm" variant="outline" className="rounded-full">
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
                className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 ${
                  step.done ? "text-emerald-400" : "text-secondary"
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
        <div className="flex flex-1 flex-col justify-between gap-6 py-4">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.14em] text-emerald-400">
              <span className="inline-block size-2 rounded-full bg-emerald-400" />
              Airlocks Closed
            </span>
            <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-muted">
              0 External Hands
            </span>
          </div>

          <div className="space-y-2 py-4">
            <ShieldCheck className="size-8 text-emerald-400/90" />
            <h2
              style={HERO_SERIF}
              className="text-2xl font-normal tracking-tight text-primary sm:text-[28px]"
            >
              No outside hands on your plant.
            </h2>
            <p className="text-xs font-light leading-relaxed text-secondary">
              When an engineer or supplier opens an approved window, their live countdown and
              activity stream appear right here.
            </p>
          </div>

          {allowDemoLaunch && interactive ? (
            <div className="space-y-2 border-t border-white/[0.06] pt-4">
              <span className="block font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
                Simulate Live Vendor Window
              </span>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  className="cursor-pointer rounded-full"
                  disabled={busy}
                  onClick={() => void handleDemoLaunch("water_clearwell")}
                >
                  Water Plant Clearwell
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="cursor-pointer rounded-full border-white/[0.12]"
                  disabled={busy}
                  onClick={() => void handleDemoLaunch("substation_hmi")}
                >
                  Substation North HMI
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="cursor-pointer rounded-full border-white/[0.12]"
                  disabled={busy}
                  onClick={() => void handleDemoLaunch("metro_rail")}
                >
                  Metro Rail Turnout
                </Button>
              </div>
            </div>
          ) : (
            <div className="border-t border-white/[0.06] pt-4 text-right">
              <Link href="/approvals" className="text-xs text-secondary hover:text-primary">
                Review approval history →
              </Link>
            </div>
          )}
        </div>
      ) : (
        <div
          className={
            singleColumn || displayedSessions.length === 1
              ? "flex h-full flex-col justify-between gap-6"
              : "grid gap-6 lg:grid-cols-2"
          }
        >
          {displayedSessions.map((session) => {
            const remSec = resolveRemainingSeconds(session, nowMs);
            const latestTicker =
              (session.activity_ticker ?? []).slice(-1)[0] ?? null;
            const isFrozen = session.frozen;

            return (
              <div
                key={session.session_id}
                className="flex h-full flex-col justify-between gap-5"
              >
                {/* 1. Quiet Top Bar */}
                <div className="flex items-center justify-between gap-3">
                  <span
                    className={`flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.14em] ${
                      isFrozen ? "text-amber-300" : "text-emerald-400"
                    }`}
                  >
                    <span
                      className={`inline-block size-2 rounded-full ${
                        isFrozen
                          ? "bg-amber-400 shadow-[0_0_10px_rgba(251,191,36,0.8)]"
                          : "bg-emerald-400 animate-pulse motion-reduce:animate-none shadow-[0_0_10px_rgba(52,211,153,0.85)]"
                      }`}
                    />
                    {isFrozen ? "Process Frozen · Safe Hold" : "Live Inside Plant"}
                  </span>
                  <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-secondary">
                    {session.read_only ? "Read-Only Guard" : "Supervised Control"}
                  </span>
                </div>

                {/* Multi-session subtle pill switch when >1 window is open on Home */}
                {singleColumn && sessions.length > 1 && (
                  <div className="flex flex-wrap gap-1.5">
                    {sessions.map((item) => (
                      <button
                        key={item.session_id}
                        type="button"
                        onClick={() => setSelectedSessionId(item.session_id)}
                        className={`cursor-pointer rounded-full px-3 py-1 font-mono text-[10.5px] transition-colors ${
                          item.session_id === session.session_id
                            ? "bg-white/15 text-primary"
                            : "bg-white/[0.04] text-muted hover:text-primary"
                        }`}
                      >
                        {item.asset_name || item.asset_id}
                      </button>
                    ))}
                  </div>
                )}

                {/* 2. Monumental Countdown Centerpiece */}
                <div className="py-2">
                  <div
                    className={`font-mono text-5xl font-light tabular-nums tracking-[-0.03em] sm:text-[56px] ${
                      isFrozen
                        ? "text-amber-300"
                        : remSec <= 180
                          ? "text-amber-300"
                          : "text-primary"
                    }`}
                  >
                    {formatCountdown(remSec)}
                  </div>
                  <p className="mt-1.5 font-mono text-[11px] text-secondary">
                    {isFrozen
                      ? "Vendor keyboard locked · plant outputs held steady"
                      : "remaining · window seals cleanly at 00:00"}
                  </p>
                </div>

                {/* 3. Target Asset + Plain-English Activity (Zero Inner Boxes) */}
                <div className="space-y-4 border-t border-white/[0.06] pt-5">
                  <div className="space-y-1">
                    <h3
                      style={HERO_SERIF}
                      className="text-2xl font-normal tracking-tight text-primary"
                    >
                      {session.asset_name || session.asset_id || "Protected Plant Asset"}
                    </h3>
                    <p className="text-xs text-secondary">
                      {session.vendor_org || session.operator || "External Vendor"} ·{" "}
                      {friendlySiteName(session.zone)}
                      {session.ticket_ref ? ` · ${session.ticket_ref}` : ""}
                    </p>
                  </div>

                  <div className="border-t border-white/[0.06] pt-3.5">
                    <span className="block font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
                      Live Activity
                    </span>
                    <p className="mt-1 text-sm text-primary/90">
                      {latestTicker
                        ? latestTicker.summary
                        : `Connected inside ${friendlySiteName(session.zone)} — keystrokes monitored with OT safe-exit.`}
                    </p>
                  </div>
                </div>

                {/* 4. Two Physical Tactile Controls + Quiet Footer */}
                {interactive && (
                  <div className="space-y-4 pt-1">
                    <div className="grid grid-cols-2 gap-3">
                      <Button
                        type="button"
                        variant={isFrozen ? "default" : "outline"}
                        className={`h-12 w-full cursor-pointer rounded-full text-xs font-medium transition-all duration-200 ${
                          isFrozen
                            ? "bg-dutchOrange text-white shadow-[0_8px_24px_-6px_rgba(200,75,32,0.65)] hover:bg-dutchOrange-600"
                            : "border-amber-400/45 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
                        }`}
                        disabled={busy}
                        onClick={() => void handlePauseOrResume(session)}
                      >
                        {isFrozen ? (
                          <>
                            <Play className="size-3.5" data-icon="inline-start" />
                            Resume Access
                          </>
                        ) : (
                          <>
                            <Pause className="size-3.5" data-icon="inline-start" />
                            Pause Safely
                          </>
                        )}
                      </Button>

                      <Button
                        type="button"
                        variant="outline"
                        className="h-12 w-full cursor-pointer rounded-full border-white/[0.12] bg-white/[0.05] text-xs font-medium text-primary hover:border-white/25 hover:bg-white/[0.1]"
                        disabled={busy}
                        onClick={() => void handleExtend(session)}
                      >
                        <Plus className="size-3.5" data-icon="inline-start" />
                        +15 Min
                      </Button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
                      <span>Recorded &amp; Merkle-sealed</span>
                      <div className="flex items-center gap-3">
                        {session.vendor_share_url && (
                          <a
                            href={session.vendor_share_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-secondary hover:text-primary"
                          >
                            <ExternalLink className="size-3" />
                            Vendor Screen{session.vendor_pin ? ` (${session.vendor_pin})` : ""}
                          </a>
                        )}
                        <Link
                          href="/approvals"
                          className="text-secondary transition-colors hover:text-primary"
                        >
                          Full Controls →
                        </Link>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
