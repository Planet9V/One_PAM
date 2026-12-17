"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import {
  Clock,
  ExternalLink,
  Globe,
  Lock,
  Monitor,
  PauseCircle,
  ShieldCheck,
  Terminal,
  Ticket,
  XCircle,
} from "lucide-react";
import { AirlockRdpCanvas } from "@/components/shared/AirlockRdpCanvas";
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

type VendorViewMode = "hmi" | "terminal" | "rdp";

function getSupportedVendorViews(protocols: readonly string[]) {
  const lower = protocols.join(" ").toLowerCase();
  const supportsHttpHmi = lower.includes("http") || lower.includes("hmi");
  const supportsTerminal =
    lower.includes("ssh") ||
    lower.includes("sftp") ||
    lower.includes("serial") ||
    lower.includes("rfc2217") ||
    lower.includes("telnet");
  const supportsRdp = lower.includes("rdp") || lower.includes("vnc");
  return { supportsHttpHmi, supportsTerminal, supportsRdp };
}

function resolveHmiSubpath(assetId: string, httpUrl?: string): string {
  const raw = (httpUrl || "").trim();
  if (raw) {
    try {
      const parsed = new URL(raw);
      const cleanPath = parsed.pathname.replace(/^\/+/, "");
      if (cleanPath) return cleanPath;
    } catch {
      // Fall back to default subpath when http_url is not a full URL
    }
  }
  return assetId === "ast-lab-hmi" ? "ui" : "";
}

export default function GuestSharePage() {
  const params = useParams<{ shareId: string }>();
  const shareId = typeof params?.shareId === "string" ? params.shareId : "";
  const [share, setShare] = useState<GuestShareStatus | null>(null);
  const [activeSession, setActiveSession] = useState<VendorShareSessionInfo | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [viewMode, setViewMode] = useState<VendorViewMode>("terminal");
  const [selectedBundleAssetId, setSelectedBundleAssetId] = useState<string>("");
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    const timer = window.setInterval(() => setNowSec(Math.floor(Date.now() / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const pickDefaultView = (sess: VendorShareSessionInfo): VendorViewMode => {
    const { supportsHttpHmi, supportsRdp, supportsTerminal } = getSupportedVendorViews(
      sess.protocols
    );
    if (supportsHttpHmi) return "hmi";
    if (supportsRdp) return "rdp";
    if (supportsTerminal) return "terminal";
    return "hmi";
  };

  useEffect(() => {
    if (!shareId) return;
    void fetchGuestShare(shareId)
      .then(setShare)
      .catch(() => setError("This invitation link is invalid, revoked, or expired."));

    void fetchVendorShareSession(shareId)
      .then((sess) => {
        setActiveSession(sess);
        setViewMode(pickDefaultView(sess));
      })
      .catch(() => {
        /* Awaiting 6-digit PIN verification */
      });
  }, [shareId]);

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
      setViewMode(pickDefaultView(sess));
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

  if (activeSession) {
    const bundledAssets = activeSession.bundled_assets ?? [];
    const currentBundled =
      bundledAssets.find((b) => b.asset_id === selectedBundleAssetId) ?? bundledAssets[0] ?? null;
    const currentAssetId = currentBundled?.asset_id ?? activeSession.asset_id;
    const currentAssetName = currentBundled?.asset_name ?? activeSession.asset_name;
    const currentZone = currentBundled?.zone ?? activeSession.zone;
    const currentProtocols =
      currentBundled && currentBundled.protocols && currentBundled.protocols.length > 0
        ? currentBundled.protocols
        : currentBundled?.protocol
          ? [currentBundled.protocol]
          : activeSession.protocols;
    const currentReadOnly =
      currentBundled !== null ? Boolean(currentBundled.read_only) : Boolean(activeSession.read_only);
    const { supportsHttpHmi, supportsTerminal, supportsRdp } = getSupportedVendorViews(
      currentProtocols
    );
    const hasAnyInteractiveTab = supportsHttpHmi || supportsTerminal || supportsRdp;
    const effectiveViewMode: VendorViewMode | null =
      viewMode === "hmi" && supportsHttpHmi
        ? "hmi"
        : viewMode === "terminal" && supportsTerminal
          ? "terminal"
          : viewMode === "rdp" && supportsRdp
            ? "rdp"
            : supportsHttpHmi
              ? "hmi"
              : supportsRdp
                ? "rdp"
                : supportsTerminal
                  ? "terminal"
                  : null;
    const matchedTicketRef = (activeSession.ticket_ref || share?.ticket_ref || "").trim();
    const rawHmiUrl = buildOtPortalProxyUrl(
      currentAssetId,
      resolveHmiSubpath(currentAssetId, currentBundled?.http_url)
    );
    const hmiUrl = `${rawHmiUrl}${rawHmiUrl.includes("?") ? "&" : "?"}vendor_scope=1`;

    return (
      <div className="relative flex min-h-screen flex-col bg-canvas text-primary">
        <div className="al-ambient-vignette fixed inset-0 -z-10" aria-hidden="true" />
        {/* Clean Solid Vendor Airlock Header Strip */}
        <header className="al-anamorphic-streak sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-hairline bg-surface/95 px-4 py-3 backdrop-blur-md shadow-sm md:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-dutchOrange text-white">
              <Lock className="size-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-sm font-semibold text-primary">
                  {currentAssetName}
                </h1>
                <Badge variant="info">{friendlySiteName(currentZone)}</Badge>
                {matchedTicketRef && (
                  <Badge variant="info" className="font-mono">
                    <Ticket className="mr-1 size-3" />
                    {matchedTicketRef}
                  </Badge>
                )}
                {stopped ? (
                  <Badge variant="danger">Session Closed by Host</Badge>
                ) : frozen ? (
                  <Badge variant="warning">Paused Safely — Outputs Held Safe</Badge>
                ) : (
                  <Badge variant={currentReadOnly ? "info" : "success"}>
                    {currentReadOnly ? "Read-Only Supervised" : "Supervised Access Open"}
                  </Badge>
                )}
              </div>
              <p className="truncate text-xs text-muted">
                Facility Host: {activeSession.host_username} · Contractor:{" "}
                {activeSession.vendor_email} · Live-monitored &amp; audited
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 rounded-lg border border-hairline bg-subtle px-3 py-1 font-mono text-xs font-semibold tabular-nums text-primary">
              <Clock className="size-3.5 text-dutchOrange" />
              <span>{stopped ? "Closed" : expired ? "00:00" : formatCountdown(remainingSec)}</span>
            </div>

            {!stopped && !expired && hasAnyInteractiveTab && (
              <div className="flex items-center gap-1 rounded-lg border border-hairline bg-subtle p-0.5">
                {supportsHttpHmi && (
                  <Button
                    type="button"
                    size="sm"
                    variant={effectiveViewMode === "hmi" ? "default" : "ghost"}
                    className="h-7 cursor-pointer px-2.5 text-xs"
                    onClick={() => setViewMode("hmi")}
                  >
                    <Globe className="mr-1 size-3.5" />
                    SCADA HMI
                  </Button>
                )}
                {supportsTerminal && (
                  <Button
                    type="button"
                    size="sm"
                    variant={effectiveViewMode === "terminal" ? "default" : "ghost"}
                    className="h-7 cursor-pointer px-2.5 text-xs"
                    onClick={() => setViewMode("terminal")}
                  >
                    <Terminal className="mr-1 size-3.5" />
                    Terminal
                  </Button>
                )}
                {supportsRdp && (
                  <Button
                    type="button"
                    size="sm"
                    variant={effectiveViewMode === "rdp" ? "default" : "ghost"}
                    className="h-7 cursor-pointer px-2.5 text-xs"
                    onClick={() => setViewMode("rdp")}
                  >
                    <Monitor className="mr-1 size-3.5" />
                    Desktop RDP
                  </Button>
                )}
              </div>
            )}

            {supportsHttpHmi && !stopped && !expired && (
              <Button asChild size="sm" variant="outline" className="h-8 text-xs">
                <a href={hmiUrl} target="_blank" rel="noreferrer">
                  <ExternalLink className="size-3.5" data-icon="inline-start" />
                  Pop Out HMI
                </a>
              </Button>
            )}
          </div>
        </header>

        {/* Bundled Multi-Asset Equipment Switcher (Single Cookie / Single PIN) */}
        {bundledAssets.length > 1 && !stopped && !expired && (
          <div
            data-testid="bundled-asset-switcher"
            className="flex flex-wrap items-center gap-2 border-b border-hairline bg-subtle px-4 py-2 md:px-6"
          >
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              Authorized Equipment Bundle ({bundledAssets.length}):
            </span>
            {bundledAssets.map((b) => {
              const active = b.asset_id === currentAssetId;
              return (
                <button
                  key={b.asset_id}
                  type="button"
                  onClick={() => setSelectedBundleAssetId(b.asset_id)}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                    active
                      ? "border-dutchOrange bg-dutchOrange/12 text-dutchOrange"
                      : "border-hairline bg-surface text-secondary hover:text-primary"
                  }`}
                >
                  <span>{b.asset_name}</span>
                  <Badge variant={b.read_only ? "info" : "success"} className="text-[10px]">
                    {b.read_only ? "read only" : b.access_mode.replace(/_/g, " ")}
                  </Badge>
                </button>
              );
            })}
          </div>
        )}

        <main className="relative flex flex-1 flex-col p-4 md:p-6">
          {!stopped && !expired && effectiveViewMode === "hmi" && supportsHttpHmi && (
            <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col overflow-hidden rounded-xl border border-hairline bg-surface shadow-card">
              <div className="flex items-center justify-between border-b border-hairline bg-subtle/60 px-4 py-2 text-xs">
                <span className="font-medium text-primary">
                  Scoped Proxied HMI — {currentAssetName}
                </span>
                <span className="font-mono text-[11px] text-muted">
                  Zero-VPN Airlock Reverse Proxy · {bundledAssets.length > 1 ? "Bundled Multi-Asset Scope" : "Single-Asset Scoped"}
                </span>
              </div>
              <iframe
                key={hmiUrl}
                src={hmiUrl}
                title={`Proxied HMI — ${currentAssetName}`}
                className="min-h-[72vh] w-full flex-1 bg-white"
              />
            </div>
          )}

          {!stopped && !expired && effectiveViewMode === "terminal" && supportsTerminal && (
            <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col">
              <AirlockTerminal
                key={currentAssetId}
                mode="live"
                sessionId={activeSession.guard_session_id ?? `vendor-${shareId}`}
                zone={currentZone}
                assetId={currentAssetId}
                operator={`vendor:${shareId}`}
                onClose={() => {
                  if (supportsHttpHmi) setViewMode("hmi");
                  else if (supportsRdp) setViewMode("rdp");
                }}
              />
            </div>
          )}

          {!stopped && !expired && effectiveViewMode === "rdp" && supportsRdp && (
            <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col">
              <AirlockRdpCanvas
                key={currentAssetId}
                sessionId={activeSession.guard_session_id ?? `vendor-${shareId}`}
                assetId={currentAssetId}
                zone={currentZone}
                protocol="rdp"
                onClose={() => {
                  if (supportsHttpHmi) setViewMode("hmi");
                  else if (supportsTerminal) setViewMode("terminal");
                }}
              />
            </div>
          )}

          {!stopped && !expired && effectiveViewMode === null && (
            <div className="m-auto w-full max-w-lg">
              <Card>
                <CardContent className="flex flex-col items-center gap-3 p-6 text-center">
                  <ShieldCheck className="size-8 text-emerald-500" />
                  <h2 className="text-base font-semibold text-primary">
                    Supervised OT Protocol Window Open — {currentAssetName}
                  </h2>
                  <p className="text-xs text-secondary">
                    This asset exposes protocol-guarded OT channels (
                    <span className="font-mono text-primary">
                      {currentProtocols.join(", ") || "OT Gateway"}
                    </span>
                    ). Use your authorized OT client through the assigned Airlock gateway listener
                    while this window remains open.
                  </p>
                </CardContent>
              </Card>
            </div>
          )}

          {frozen && !stopped && !expired && (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-canvas/90 p-6">
              <Card className="max-w-lg border-amber-500/60 shadow-dropdown">
                <CardContent className="flex flex-col items-center gap-3 p-6 text-center">
                  <div className="flex size-12 items-center justify-center rounded-full border border-amber-500/40 bg-amber-500/15 text-amber-500">
                    <PauseCircle className="size-6" />
                  </div>
                  <Badge variant="warning">Process Frozen — Outputs Held Safe</Badge>
                  <h2 className="text-lg font-semibold text-primary">
                    Paused Safely by Facility Supervisor
                  </h2>
                  <p className="text-sm text-secondary">
                    {activeSession.frozen_reason ||
                      "Your host temporarily paused interactive input to inspect plant status."}
                  </p>
                  <p className="text-xs text-muted">
                    Standing by — your workspace will resume automatically as soon as{" "}
                    {activeSession.host_username} unlocks the window.
                  </p>
                </CardContent>
              </Card>
            </div>
          )}

          {(stopped || expired) && (
            <div className="m-auto w-full max-w-md">
              <Card>
                <CardContent className="flex flex-col items-center gap-3 p-6 text-center">
                  <div className="flex size-12 items-center justify-center rounded-full bg-subtle text-danger">
                    <XCircle className="size-6" />
                  </div>
                  <h2 className="text-base font-semibold text-primary">
                    {stopped ? "Session Closed by Facility Host" : "Access Window Completed"}
                  </h2>
                  <p className="text-xs text-secondary">
                    This temporary vendor Airlock session on {activeSession.asset_name} has ended
                    and all activity evidence has been sealed. Contact {activeSession.host_username}{" "}
                    if additional time is required.
                  </p>
                </CardContent>
              </Card>
            </div>
          )}
        </main>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4 py-10 text-primary">
      <div className="w-full max-w-lg">
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex size-9 items-center justify-center rounded-lg bg-dutchOrange text-white">
                  <Lock className="size-4" />
                </div>
                <div>
                  <CardTitle className="text-base">
                    {share?.asset_name || "Eigenia Airlock · Supervised Vendor Access"}
                  </CardTitle>
                  <CardDescription>
                    {share?.zone ? friendlySiteName(share.zone) : "Single-use temporary equipment pass"}
                  </CardDescription>
                </div>
              </div>
              {share && (
                <Badge variant={share.revoked ? "danger" : share.consumed ? "warning" : "success"}>
                  {share.revoked ? "Revoked" : share.consumed ? "Active" : "Ready to Unlock"}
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
                  <span className="text-muted">Authorized Contractor</span>
                  <p className="mt-0.5 font-semibold text-primary">{share.vendor_email}</p>
                </div>
                {share.ticket_ref && (
                  <div className="sm:col-span-2">
                    <span className="text-muted">Authorization Work Ticket</span>
                    <div className="mt-1">
                      <Badge variant="info" className="font-mono">
                        <Ticket className="mr-1 size-3" />
                        {share.ticket_ref}
                      </Badge>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="flex items-start gap-2.5 rounded-lg border border-hairline bg-canvas p-3 text-xs text-secondary">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-dutchOrange" />
              <span>
                Zero VPN and zero shared passwords. Your session is supervised live by facility
                operations and closes automatically when your approved window expires.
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
