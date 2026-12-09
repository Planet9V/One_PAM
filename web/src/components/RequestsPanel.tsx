"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ClipboardList, Send, Share2, Trash2 } from "lucide-react";
import { AirlockPanel } from "@/components/shared/AirlockPanel";
import { DataState } from "@/components/shared/DataState";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/context/AuthContext";
import {
  useAssetsQuery,
  useCreateGuestShareMutation,
  useGuestSharesQuery,
  useJitRequestsQuery,
  useRevokeGuestShareMutation,
  useSubmitJitMutation,
  useTicketsQuery,
  useWorkflowsQuery,
} from "@/hooks/useAirlockQueries";

export function RequestsPanel() {
  const { principal } = useAuth();
  const assetsQuery = useAssetsQuery();
  const workflowsQuery = useWorkflowsQuery();
  const jitRequestsQuery = useJitRequestsQuery();
  const guestSharesQuery = useGuestSharesQuery();
  const ticketsQuery = useTicketsQuery("all");

  const submitJit = useSubmitJitMutation();
  const createShare = useCreateGuestShareMutation();
  const revokeShare = useRevokeGuestShareMutation();

  const assets = assetsQuery.data ?? [];
  const workflows = workflowsQuery.data ?? [];
  const jitRequests = jitRequestsQuery.data ?? [];
  const guestShares = guestSharesQuery.data ?? [];
  const openTickets = (ticketsQuery.data ?? []).filter((t) => t.status !== "closed");
  const requesterName = principal?.username || "operator";

  const [assetId, setAssetId] = useState("ast:scada-hmi");
  const [workflowId, setWorkflowId] = useState("wf-ot-4eyes");
  const [ticketRef, setTicketRef] = useState("");
  const [reason, setReason] = useState("");
  const [jitNotice, setJitNotice] = useState<string | null>(null);
  const [jitError, setJitError] = useState<string | null>(null);

  const [shareSessionId, setShareSessionId] = useState("ast:scada-hmi");
  const [vendorEmail, setVendorEmail] = useState("");
  const [ttlSeconds, setTtlSeconds] = useState("1800");
  const [shareNotice, setShareNotice] = useState<string | null>(null);
  const [shareError, setShareError] = useState<string | null>(null);

  useEffect(() => {
    if (assets.length > 0 && !assets.some((a) => a.id === assetId)) {
      setAssetId(assets[0].id);
      setShareSessionId(assets[0].id);
    }
  }, [assets, assetId]);

  useEffect(() => {
    if (workflows.length > 0 && !workflows.some((w) => w.id === workflowId)) {
      setWorkflowId(workflows[0].id);
    }
  }, [workflows, workflowId]);

  const selectedAsset = assets.find((a) => a.id === assetId);

  const handleSubmitJit = async (e: React.FormEvent) => {
    e.preventDefault();
    setJitNotice(null);
    setJitError(null);
    if (!reason.trim()) {
      setJitError("Enter a justification reason for the JIT elevation request.");
      return;
    }
    try {
      const created = await submitJit.mutateAsync({
        requester: requesterName,
        asset_id: assetId,
        zone: selectedAsset?.zone || "ot-scada",
        workflow_id: workflowId,
        ...(ticketRef.trim() ? { ticket_ref: ticketRef.trim() } : {}),
        reason: reason.trim(),
      });
      setReason("");
      setTicketRef("");
      setJitNotice(`Submitted JIT request ${created.id} (${created.status}).`);
    } catch (err) {
      setJitError(err instanceof Error ? err.message : "Failed to submit JIT request.");
    }
  };

  const handleIssueShare = async (e: React.FormEvent) => {
    e.preventDefault();
    setShareNotice(null);
    setShareError(null);
    if (!vendorEmail.trim()) {
      setShareError("Vendor email address is required.");
      return;
    }
    try {
      const share = await createShare.mutateAsync({
        session_id: shareSessionId.trim() || assetId,
        host_username: requesterName,
        vendor_email: vendorEmail.trim(),
        ttl_seconds: Number(ttlSeconds) || 1800,
      });
      setVendorEmail("");
      setShareNotice(
        `Issued guest share ${share.share_id}${
          share.verification_code ? ` (6-digit PIN: ${share.verification_code})` : ""
        }.`
      );
    } catch (err) {
      setShareError(err instanceof Error ? err.message : "Failed to create guest share.");
    }
  };

  const handleRevokeShare = async (shareId: string) => {
    setShareNotice(null);
    setShareError(null);
    try {
      await revokeShare.mutateAsync(shareId);
      setShareNotice(`Revoked guest share ${shareId}.`);
    } catch (err) {
      setShareError(err instanceof Error ? err.message : "Failed to revoke guest share.");
    }
  };

  return (
    <AirlockPanel
      icon={<ClipboardList className="size-4 text-dutchOrange" />}
      title="Request Access & Vendor Passes"
      description="Submit a ticketed request for time-limited access to a protected system, or issue a one-time link for an external vendor."
      badges={<Badge variant="accent">Requester: {requesterName}</Badge>}
    >
      <div className="flex flex-col gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">3-Step Access Request</CardTitle>
          </CardHeader>
          <CardContent className="gap-4">
            <form onSubmit={handleSubmitJit} className="grid gap-3 md:grid-cols-2">
              <Field>
                <FieldLabel>1. Target System</FieldLabel>
                <Select value={assetId} onValueChange={setAssetId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {assets.map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.name} ({a.zone})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel>2. Approval Policy</FieldLabel>
                <Select value={workflowId} onValueChange={setWorkflowId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {workflows.map((w) => (
                      <SelectItem key={w.id} value={w.id}>
                        {w.name} ({w.ttl_minutes}m)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <div className="flex items-center justify-between gap-2">
                  <FieldLabel>Work Order / Ticket</FieldLabel>
                  <Link href="/tickets" className="text-[11px] font-medium text-link hover:underline">
                    + New Work Order
                  </Link>
                </div>
                <div className="flex flex-col gap-1.5">
                  {openTickets.length > 0 && (
                    <Select
                      value={
                        openTickets.some((t) => t.ticket_ref === ticketRef)
                          ? ticketRef
                          : "__custom__"
                      }
                      onValueChange={(v) => {
                        if (v !== "__custom__") setTicketRef(v);
                      }}
                    >
                      <SelectTrigger aria-label="Pick open work order">
                        <SelectValue placeholder="Choose open work order..." />
                      </SelectTrigger>
                      <SelectContent>
                        {openTickets.map((t) => (
                          <SelectItem key={t.ticket_ref} value={t.ticket_ref}>
                            {t.ticket_ref} — {t.title}
                          </SelectItem>
                        ))}
                        <SelectItem value="__custom__">Enter external ticket # below...</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                  <Input
                    placeholder="AIR-XXXX or CHG-4021"
                    value={ticketRef}
                    onChange={(e) => setTicketRef(e.target.value)}
                  />
                </div>
              </Field>
              <Field>
                <FieldLabel>3. Reason for Access</FieldLabel>
                <div className="flex gap-2">
                  <Input
                    placeholder="Inspect substation relay settings"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  />
                  <Button type="submit" size="sm" className="cursor-pointer" disabled={submitJit.isPending}>
                    <Send className="size-3.5" data-icon="inline-start" />
                    Submit
                  </Button>
                </div>
              </Field>
            </form>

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
              isEmpty={jitRequests.length === 0}
              emptyLabel="No access requests submitted yet."
              onRetry={() => jitRequestsQuery.refetch()}
            >
              <div className="grid gap-2 md:grid-cols-2">
                {jitRequests.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between gap-2 rounded border border-hairline bg-subtle p-3 text-xs"
                  >
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="truncate font-semibold text-primary">
                        {r.requester} → {r.asset_id}
                      </span>
                      <span className="truncate text-muted">{r.reason}</span>
                    </div>
                    <Badge
                      variant={
                        r.status === "approved"
                          ? "success"
                          : r.status === "pending"
                          ? "warning"
                          : "danger"
                      }
                    >
                      {r.status}
                    </Badge>
                  </div>
                ))}
              </div>
            </DataState>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <Share2 className="size-4 text-dutchOrange" />
              Single-Use Vendor Guest Passes ({guestShares.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="gap-4">
            <form onSubmit={handleIssueShare} className="grid gap-3 md:grid-cols-4">
              <Field>
                <FieldLabel>Session / Asset ID</FieldLabel>
                <Input
                  value={shareSessionId}
                  onChange={(e) => setShareSessionId(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel>Vendor Email</FieldLabel>
                <Input
                  type="email"
                  placeholder="vendor@partner.eu"
                  value={vendorEmail}
                  onChange={(e) => setVendorEmail(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel>TTL (seconds)</FieldLabel>
                <Input
                  type="number"
                  min={60}
                  max={86400}
                  value={ttlSeconds}
                  onChange={(e) => setTtlSeconds(e.target.value)}
                />
              </Field>
              <div className="flex items-end">
                <Button type="submit" size="sm" disabled={createShare.isPending}>
                  Issue Vendor Pass
                </Button>
              </div>
            </form>

            {shareError && (
              <Alert variant="destructive">
                <AlertDescription>{shareError}</AlertDescription>
              </Alert>
            )}
            {shareNotice && (
              <Alert variant="info">
                <AlertDescription>{shareNotice}</AlertDescription>
              </Alert>
            )}

            <DataState
              isLoading={guestSharesQuery.isLoading}
              error={guestSharesQuery.error}
              isEmpty={guestShares.length === 0}
              emptyLabel="No single-use vendor guest passes issued."
              onRetry={() => guestSharesQuery.refetch()}
            >
              <div className="grid gap-2 md:grid-cols-2">
                {guestShares.map((s) => (
                  <div
                    key={s.share_id}
                    className="flex items-center justify-between gap-2 rounded border border-hairline bg-subtle p-3 text-xs"
                  >
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <Link
                        href={`/share/${s.share_id}`}
                        className="truncate font-mono font-semibold text-link underline"
                      >
                        /share/{s.share_id}
                      </Link>
                      <span className="truncate text-muted">
                        {s.vendor_email} · session={s.session_id}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Badge
                        variant={s.revoked ? "danger" : s.consumed ? "default" : "success"}
                      >
                        {s.revoked ? "revoked" : s.consumed ? "consumed" : "active"}
                      </Badge>
                      {!s.revoked && !s.consumed && (
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          disabled={revokeShare.isPending}
                          onClick={() => void handleRevokeShare(s.share_id)}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </DataState>
          </CardContent>
        </Card>
      </div>
    </AirlockPanel>
  );
}
