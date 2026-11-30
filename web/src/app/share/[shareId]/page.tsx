"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Lock, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { fetchGuestShare, GuestShareStatus, joinGuestShare } from "@/lib/api";

export default function GuestSharePage() {
  const params = useParams<{ shareId: string }>();
  const shareId = typeof params?.shareId === "string" ? params.shareId : "";
  const [share, setShare] = useState<GuestShareStatus | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [joined, setJoined] = useState<GuestShareStatus | null>(null);

  useEffect(() => {
    if (!shareId) return;
    void fetchGuestShare(shareId)
      .then(setShare)
      .catch(() => setError("Share link expired, revoked, or authentication required."));
  }, [shareId]);

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      const res = await joinGuestShare({ share_id: shareId, verification_code: code.trim() });
      setJoined(res);
    } catch {
      setError("Invalid verification code or share link already consumed.");
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4 py-12">
      <Card className="w-full max-w-md border-hairline bg-surface">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Lock className="size-5 text-dutchOrange" />
            <CardTitle>Eigenia Airlock · Vendor Guest Share</CardTitle>
          </div>
          <CardDescription>
            Single-use audited vendor access for session inspection ({shareId}).
          </CardDescription>
        </CardHeader>
        <CardContent className="gap-4">
          {share && (
            <div className="flex flex-col gap-1 rounded border border-hairline bg-canvas p-3 text-xs">
              <div className="flex items-center justify-between">
                <span>Session: {share.session_id}</span>
                <Badge variant={share.revoked || share.consumed ? "danger" : "success"}>
                  {share.revoked ? "Revoked" : share.consumed ? "Consumed" : "Ready"}
                </Badge>
              </div>
              <span className="text-muted">
                Host: {share.host_username} · Vendor: {share.vendor_email}
              </span>
            </div>
          )}

          {joined ? (
            <div className="flex items-center gap-2 rounded border border-hairline bg-canvas p-3 text-xs text-success">
              <ShieldCheck className="size-4" />
              <span>Single-use vendor access verified for session {joined.session_id}.</span>
            </div>
          ) : (
            <form onSubmit={handleJoin} className="flex flex-col gap-3">
              <Input
                placeholder="6-Digit Verification Code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
              <Button type="submit" disabled={!code.trim() || !shareId}>
                Verify & Join Audited Session
              </Button>
            </form>
          )}

          {error && <p className="text-xs text-danger">{error}</p>}
        </CardContent>
      </Card>
    </div>
  );
}
