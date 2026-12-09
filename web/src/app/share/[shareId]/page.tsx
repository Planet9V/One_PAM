"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Clock, ExternalLink, Lock, ShieldCheck, Terminal } from "lucide-react";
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

function formatRemaining(expiresAt: number, nowSec: number): string {
  const diff = Math.max(0, expiresAt - nowSec);
  const mins = Math.floor(diff / 60);
  const secs = diff % 60;
  return `${mins}m ${String(secs).padStart(2, "0")}s`;
}

export default function GuestSharePage() {
  const params = useParams<{ shareId: string }>();
  const shareId = typeof params?.shareId === "string" ? params.shareId : "";
  const [share, setShare] = useState<GuestShareStatus | null>(null);
  const [activeSession, setActiveSession] = useState<VendorShareSessionInfo | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    const timer = setInterval(() => setNowSec(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!shareId) return;
    void fetchGuestShare(shareId)
      .then(setShare)
      .catch(() => setError("This invitation link is invalid, revoked, or expired."));

    // Resume an already-verified vendor session smoothly on browser refresh within TTL
    void fetchVendorShareSession(shareId)
      .then((sess) => {
        setActiveSession(sess);
        setConsoleOpen(true);
      })
      .catch(() => {
        /* Not yet joined or cookie absent — wait for 6-digit PIN */
      });
  }, [shareId]);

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
  const expired = expiresAt <= nowSec;

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4 py-10">
      <div className="flex w-full max-w-4xl flex-col gap-5">
        <Card className="border-hairline bg-surface shadow-lg">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex size-8 items-center justify-center rounded-md bg-action text-white">
                  <Lock className="size-4" />
                </div>
                <div>
                  <CardTitle className="text-base">
                    Eigenia Airlock · Supervised Vendor Access
                  </CardTitle>
                  <CardDescription>
                    Time-boxed, recorded browser access — no VPN or shared local passwords needed.
                  </CardDescription>
                </div>
              </div>
              {activeSession ? (
                <Badge variant={expired ? "danger" : "success"}>
                  <Clock className="mr-1 size-3" />
                  {expired ? "Window Expired" : `${formatRemaining(expiresAt, nowSec)} remaining`}
                </Badge>
              ) : share ? (
                <Badge variant={share.revoked || share.consumed ? "danger" : "info"}>
                  {share.revoked ? "Revoked" : share.consumed ? "In Use / Consumed" : "Ready to Join"}
                </Badge>
              ) : null}
            </div>
          </CardHeader>

          <CardContent className="flex flex-col gap-4">
            {(share || activeSession) && (
              <div className="grid gap-3 rounded-md border border-hairline bg-subtle p-4 text-xs sm:grid-cols-3">
                <div>
                  <span className="text-muted">Host Sponsor</span>
                  <p className="mt-0.5 font-semibold text-primary">
                    {activeSession?.host_username ?? share?.host_username}
                  </p>
                </div>
                <div>
                  <span className="text-muted">Target System</span>
                  <p className="mt-0.5 font-semibold text-primary">
                    {activeSession?.asset_name ?? share?.session_id}
                  </p>
                </div>
                <div>
                  <span className="text-muted">Invited Vendor</span>
                  <p className="mt-0.5 font-semibold text-primary">
                    {activeSession?.vendor_email ?? share?.vendor_email}
                  </p>
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 rounded-md border border-hairline bg-canvas p-3 text-xs text-secondary">
              <ShieldCheck className="size-4 shrink-0 text-dutchOrange" />
              <span>
                Session Rules: All actions inside this session are recorded for safety and audit
                compliance. Access terminates automatically when the timer reaches zero or your host
                closes the window.
              </span>
            </div>

            {activeSession ? (
              <div className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs">
                  <span className="font-semibold text-emerald-500">
                    Identity Verified — Supervised Session Active
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {activeSession.protocols.some((p) => p.toLowerCase().includes("http")) && (
                      <Button asChild size="sm">
                        <a
                          href={buildOtPortalProxyUrl(
                            activeSession.asset_id,
                            activeSession.asset_id === "ast-lab-hmi" ? "ui" : ""
                          )}
                          target="_blank"
                          rel="noreferrer"
                          className="cursor-pointer"
                        >
                          <ExternalLink className="size-3.5" data-icon="inline-start" />
                          Open Target Web HMI
                        </a>
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant={consoleOpen ? "outline" : "default"}
                      className="cursor-pointer"
                      onClick={() => setConsoleOpen((prev) => !prev)}
                    >
                      <Terminal className="size-3.5" data-icon="inline-start" />
                      {consoleOpen ? "Hide Terminal Console" : "Launch Guarded Terminal"}
                    </Button>
                  </div>
                </div>

                {consoleOpen && !expired && (
                  <AirlockTerminal
                    mode="live"
                    sessionId={`vendor-${shareId}`}
                    zone={activeSession.zone}
                    assetId={activeSession.asset_id}
                    operator={`vendor:${shareId}`}
                    onClose={() => setConsoleOpen(false)}
                  />
                )}
              </div>
            ) : (
              <form onSubmit={handleJoin} className="flex flex-wrap items-center gap-3">
                <Input
                  placeholder="Enter 6-Digit PIN from Host Sponsor"
                  value={code}
                  inputMode="numeric"
                  maxLength={12}
                  onChange={(e) => setCode(e.target.value)}
                  className="max-w-xs"
                />
                <Button
                  type="submit"
                  className="cursor-pointer"
                  disabled={submitting || !code.trim() || !shareId || Boolean(share?.revoked)}
                >
                  {submitting ? "Verifying..." : "Verify PIN & Enter Supervised Session"}
                </Button>
              </form>
            )}

            {error && <p className="text-xs font-medium text-danger">{error}</p>}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
