"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Clock, ExternalLink, Lock, PauseCircle, ShieldCheck, Terminal, XCircle } from "lucide-react";
import { AirlockTerminal } from "@/components/shared/AirlockTerminal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  buildOtPortalProxyUrl,
  fetchGuestShare,
  fetchVendorShareSession,
  GuestShareStatus,
  joinGuestShare,
  VendorShareSessionInfo,
} from "@/lib/api";
import { formatCountdown, friendlySiteName } from "@/lib/workflowStudio";

export default function GuestSharePage() {
  const params = useParams<{ shareId: string }>();
  const shareId = typeof params?.shareId === "string" ? params.shareId : "";
  const [share, setShare] = useState<GuestShareStatus | null>(null);
  const [activeSession, setActiveSession] = useState<VendorShareSessionInfo | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [consoleOpen, setConsoleOpen] = useState(true);
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    const timer = window.setInterval(() => setNowSec(Math.floor(Date.now() / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!shareId) return;
    void fetchGuestShare(shareId)
      .then(setShare)
      .catch(() => setError("This invitation link is invalid, revoked, or expired."));

    void fetchVendorShareSession(shareId)
      .then((sess) => {
        setActiveSession(sess);
        setConsoleOpen(true);
      })
      .catch(() => {
        /* Awaiting 6-digit PIN verification */
      });
  }, [shareId]);

  // Synchronize continuously with Facility Manager Live Glass controls (Soft-Freeze, +15m, Resume)
  useEffect(() => {
    if (!shareId || !activeSession) return;
    const poll = window.setInterval(() => {
      void fetchVendorShareSession(shareId)
        .then((sess) => {
          setActiveSession(sess);
        })
        .catch(() => {
          const stoppedAt = Math.floor(Date.now() / 1000);
          setActiveSession((prev) =>
            prev ? { ...prev, phase: "EMERGENCY_STOP", expires_at: stoppedAt } : prev
          );
        });
    }, 3000);
    return () => window.clearInterval(poll);
  }, [shareId, activeSession?.share_id]);

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await joinGuestShare({ share_id: shareId, verification_code: code.trim() });
      const sess = await fetchVendorShareSession(shareId);
      setActiveSession(sess);
      setConsoleOpen(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Invalid verification PIN or link already used."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const expiresAt = activeSession?.expires_at ?? share?.expires_at ?? nowSec;
  const remainingSec = Math.max(0, expiresAt - nowSec);
  const expired = remainingSec <= 0;
  const stopped = activeSession?.phase === "EMERGENCY_STOP";
  const frozen = Boolean(activeSession?.frozen || activeSession?.phase === "STEP_UP_FREEZE");

  // Full-Bleed Vendor Airlock Glass once verified
  if (activeSession) {
    const supportsHttpHmi = activeSession.protocols.some((p) => p.toLowerCase().includes("http"));
    const hmiUrl = buildOtPortalProxyUrl(
      activeSession.asset_id,
      activeSession.asset_id === "ast-lab-hmi" ? "ui" : ""
    );

    return (
      <div className="flex min-h-screen flex-col bg-canvas">
        {/* Top Frosted Glass Control Strip */}
        <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-hairline bg-surface/85 px-4 py-3 backdrop-blur-md md:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-dutchOrange/15 text-dutchOrange border border-dutchOrange/30">
              <Lock className="size-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-sm font-semibold text-primary">
                  {activeSession.asset_name}
                </h1>
                <Badge variant="info">{friendlySiteName(activeSession.zone)}</Badge>
                {stopped ? (
                  <Badge variant="danger">Session Closed by Host</Badge>
                ) : frozen ? (
                  <Badge variant="warning">Paused Safely — Output Held Safe</Badge>
                ) : (
                  <Badge variant={activeSession.read_only ? "info" : "success"}>
                    {activeSession.read_only ? "Read-Only Supervised" : "Supervised Control"}
                  </Badge>
                )}
              </div>
              <p className="truncate text-xs text-muted">
                Host: {activeSession.host_username} · Invited: {activeSession.vendor_email} · Every
                screen &amp; command audited
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 rounded-full border border-hairline bg-subtle px-3 py-1 text-xs font-mono font-semibold text-primary">
              <Clock className="size-3.5 text-dutchOrange" />
              <span>{stopped ? "Closed" : expired ? "00:00" : formatCountdown(remainingSec)}</span>
            </div>

            {supportsHttpHmi && !stopped && !expired && (
              <Button asChild size="sm" variant="outline">
                <a href={hmiUrl} target="_blank" rel="noreferrer">
                  <ExternalLink className="size-3.5" data-icon="inline-start" />
                  Open Target HMI
                </a>
              </Button>
            )}

            {!stopped && !expired && (
              <Button
                type="button"
                size="sm"
                variant={consoleOpen ? "outline" : "default"}
                onClick={() => setConsoleOpen((prev) => !prev)}
              >
                <Terminal className="size-3.5" data-icon="inline-start" />
                {consoleOpen ? "Hide Terminal" : "Show Terminal"}
              </Button>
            )}
          </div>
        </header>

        {/* Main Workspace Canvas + Real-Time Safe-Freeze Glass Interlock */}
        <main className="relative flex flex-1 flex-col p-4 md:p-6">
          {!stopped && !expired && consoleOpen ? (
            <div className="mx-auto w-full max-w-6xl flex-1 flex flex-col">
              <AirlockTerminal
                mode="live"
                sessionId={activeSession.guard_session_id ?? `vendor-${shareId}`}
                zone={activeSession.zone}
                assetId={activeSession.asset_id}
                operator={`vendor:${shareId}`}
                onClose={() => setConsoleOpen(false)}
              />
            </div>
          ) : !stopped && !expired ? (
            <div className="m-auto max-w-md text-center space-y-3">
              <p className="text-sm font-medium text-primary">
                Your supervised Airlock is open for {activeSession.asset_name}.
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                {supportsHttpHmi && (
                  <Button asChild size="sm">
                    <a href={hmiUrl} target="_blank" rel="noreferrer">
                      <ExternalLink className="size-3.5" data-icon="inline-start" />
                      Open Target HMI
                    </a>
                  </Button>
                )}
                <Button type="button" size="sm" variant="outline" onClick={() => setConsoleOpen(true)}>
                  <Terminal className="size-3.5" data-icon="inline-start" />
                  Launch Guarded Terminal
                </Button>
              </div>
            </div>
          ) : null}

          {/* Safe-Freeze Glass Interlock Overlay */}
          {frozen && !stopped && !expired && (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-canvas/80 p-6 backdrop-blur-md">
              <Card className="max-w-lg border-amber-500/60 bg-surface/95 shadow-2xl">
                <CardContent className="flex flex-col items-center gap-3 p-8 text-center">
                  <div className="flex size-12 items-center justify-center rounded-full border border-amber-500/40 bg-amber-500/15 text-amber-400">
                    <PauseCircle className="size-6" />
                  </div>
                  <Badge variant="warning">Process Frozen — Output Held Safe</Badge>
                  <h2 className="text-lg font-semibold text-primary">
                    Paused Safely by Facility Manager
                  </h2>
                  <p className="text-sm text-secondary">
                    {activeSession.frozen_reason ||
                      "Your host temporarily paused interactive input to inspect plant status."}
                  </p>
                  <p className="text-xs text-muted">
                    Equipment connection remains stable. Standing by — your workspace will unlock
                    automatically as soon as {activeSession.host_username} resumes the window.
                  </p>
                </CardContent>
              </Card>
            </div>
          )}

          {/* Closed / Expired State */}
          {(stopped || expired) && (
            <div className="m-auto max-w-md w-full">
              <Card className="border-hairline bg-surface/90 shadow-lg">
                <CardContent className="flex flex-col items-center gap-3 p-8 text-center">
                  <div className="flex size-12 items-center justify-center rounded-full bg-subtle text-danger">
                    <XCircle className="size-6" />
                  </div>
                  <h2 className="text-base font-semibold text-primary">
                    {stopped ? "Session Closed by Facility Host" : "Access Window Completed"}
                  </h2>
                  <p className="text-xs text-muted">
                    This temporary vendor Airlock session on {activeSession.asset_name} has ended
                    and all session evidence has been sealed. Contact {activeSession.host_username}{" "}
                    if additional time is needed.
                  </p>
                </CardContent>
              </Card>
            </div>
          )}
        </main>
      </div>
    );
  }

  // Calm Pre-Verification Glass Card (Zero raw internal session IDs)
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4 py-10">
      <div className="w-full max-w-lg">
        <Card className="border-hairline bg-surface/90 shadow-xl backdrop-blur-md">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex size-9 items-center justify-center rounded-lg bg-action text-white">
                  <Lock className="size-4" />
                </div>
                <div>
                  <CardTitle className="text-base">
                    {share?.asset_name || "Eigenia Airlock · Supervised Access"}
                  </CardTitle>
                  <CardDescription>
                    {share?.zone ? friendlySiteName(share.zone) : "Isolated temporary vendor pass"}
                  </CardDescription>
                </div>
              </div>
              {share && (
                <Badge variant={share.revoked || share.consumed ? "danger" : "info"}>
                  {share.revoked ? "Revoked" : share.consumed ? "Active / Joined" : "Ready to Unlock"}
                </Badge>
              )}
            </div>
          </CardHeader>

          <CardContent className="flex flex-col gap-4">
            {share && (
              <div className="grid gap-3 rounded-lg border border-hairline bg-subtle p-4 text-xs sm:grid-cols-2">
                <div>
                  <span className="text-muted">Facility Sponsor</span>
                  <p className="mt-0.5 font-semibold text-primary">{share.host_username}</p>
                </div>
                <div>
                  <span className="text-muted">Invited Contractor</span>
                  <p className="mt-0.5 font-semibold text-primary">{share.vendor_email}</p>
                </div>
              </div>
            )}

            <div className="flex items-start gap-2.5 rounded-lg border border-hairline bg-canvas p-3 text-xs text-secondary">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-dutchOrange" />
              <span>
                No VPN or shared passwords required. Access is supervised live and terminates
                cleanly when your window ends.
              </span>
            </div>

            <form onSubmit={handleJoin} className="flex flex-col gap-3 sm:flex-row">
              <Input
                placeholder="Enter 6-Digit Host PIN"
                value={code}
                inputMode="numeric"
                maxLength={12}
                onChange={(e) => setCode(e.target.value)}
                className="flex-1 text-center font-mono tracking-widest"
              />
              <Button
                type="submit"
                className="cursor-pointer"
                disabled={submitting || !code.trim() || !shareId || Boolean(share?.revoked)}
              >
                {submitting ? "Unlocking..." : "Unlock Airlock"}
              </Button>
            </form>

            {error && <p className="text-xs font-medium text-danger">{error}</p>}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
