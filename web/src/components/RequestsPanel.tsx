"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ClipboardList, ExternalLink, KeyRound, Send, Share2, Trash2 } from "lucide-react";
import { AirlockPanel } from "@/components/shared/AirlockPanel";
import { CollectionExplorer } from "@/components/shared/CollectionExplorer";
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
  const assetNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of assets) map.set(a.id, a.name);
    return map;
  }, [assets]);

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
              onRetry={() => jitRequestsQuery.refetch()}
            >
              <CollectionExplorer
                storageKey="jit-requests"
                defaultViewMode="kanban"
                items={jitRequests}
                itemNoun="requests"
                searchPlaceholder="Search requester, equipment, ticket #, or reason..."
                getKey={(r) => r.id}
                getSearchText={(r) =>
                  `${r.id} ${r.requester} ${r.asset_id} ${assetNameMap.get(r.asset_id) ?? ""} ${r.reason} ${r.ticket_ref ?? ""} ${r.vendor_email ?? ""} ${r.status}`
                }
                facets={[
                  {
                    id: "status",
                    label: "Status",
                    options: [
                      { id: "all", label: "All", count: jitRequests.length },
                      {
                        id: "pending",
                        label: "Pending",
                        count: jitRequests.filter((r) => r.status === "pending").length,
                      },
                      {
                        id: "approved",
                        label: "Approved",
                        count: jitRequests.filter((r) => r.status === "approved").length,
                      },
                      {
                        id: "denied",
                        label: "Denied",
                        count: jitRequests.filter((r) => r.status !== "pending" && r.status !== "approved").length,
                      },
                    ],
                    matches: (r, val) =>
                      val === "denied"
                        ? r.status !== "pending" && r.status !== "approved"
                        : r.status === val,
                  },
                ]}
                sortOptions={[
                  { id: "status", label: "Status", getValue: (r) => r.status },
                  { id: "requester", label: "Requester", getValue: (r) => r.requester },
                  {
                    id: "asset",
                    label: "Equipment",
                    getValue: (r) => assetNameMap.get(r.asset_id) ?? r.asset_id,
                  },
                  { id: "ticket", label: "Ticket #", getValue: (r) => r.ticket_ref || "" },
                ]}
                kanbanColumns={[
                  { id: "pending", label: "Pending 4-Eyes", accentClass: "bg-amber-500" },
                  { id: "approved", label: "Approved", accentClass: "bg-emerald-500" },
                  { id: "denied", label: "Denied / Expired", accentClass: "bg-red-500" },
                ]}
                getKanbanColumnId={(r) =>
                  r.status === "pending"
                    ? "pending"
                    : r.status === "approved"
                      ? "approved"
                      : "denied"
                }
                emptyTitle="No access requests submitted yet"
                emptyDescription="Submit a JIT access request above to route through 4-eyes approval."
                getVisual={(r) => {
                  const assetName = assetNameMap.get(r.asset_id) ?? r.asset_id;
                  return {
                    title: `${r.requester} → ${assetName}`,
                    subtitle: r.reason || "OT maintenance access request",
                    meta: `${r.ticket_ref ? `${r.ticket_ref} · ` : ""}${r.zone}${r.vendor_email ? ` · ${r.vendor_email}` : ""}`,
                    icon: <ClipboardList className="size-4" />,
                    iconBgClass:
                      r.status === "approved"
                        ? "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                        : r.status === "pending"
                          ? "bg-amber-500/12 text-amber-500"
                          : "bg-red-500/12 text-red-500",
                    statusLabel: r.status,
                    statusVariant:
                      r.status === "approved"
                        ? "success"
                        : r.status === "pending"
                          ? "warning"
                          : "danger",
                    statusDotClass:
                      r.status === "approved"
                        ? "bg-emerald-500"
                        : r.status === "pending"
                          ? "bg-amber-400"
                          : "bg-red-500",
                    actions: r.issued_share_id ? (
                      <Button asChild size="sm" variant="outline" className="h-7 px-2 text-[11px]">
                        <Link href={`/share/${r.issued_share_id}`}>
                          <ExternalLink className="mr-1 size-3 text-emerald-500" />
                          Pass /share/{r.issued_share_id.slice(0, 8)}
                        </Link>
                      </Button>
                    ) : undefined,
                  };
                }}
              />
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
              onRetry={() => guestSharesQuery.refetch()}
            >
              <CollectionExplorer
                storageKey="vendor-passes"
                defaultViewMode="cards"
                items={guestShares}
                itemNoun="passes"
                searchPlaceholder="Search share ID, vendor email, ticket #, or session..."
                getKey={(s) => s.share_id}
                getSearchText={(s) =>
                  `${s.share_id} ${s.vendor_email} ${s.session_id} ${s.ticket_ref ?? ""} ${s.revoked ? "revoked" : s.consumed ? "consumed" : "active"}`
                }
                facets={[
                  {
                    id: "state",
                    label: "State",
                    options: [
                      { id: "all", label: "All", count: guestShares.length },
                      {
                        id: "active",
                        label: "Active",
                        count: guestShares.filter((s) => !s.revoked && !s.consumed).length,
                      },
                      {
                        id: "consumed",
                        label: "Consumed",
                        count: guestShares.filter((s) => !s.revoked && s.consumed).length,
                      },
                      {
                        id: "revoked",
                        label: "Revoked",
                        count: guestShares.filter((s) => s.revoked).length,
                      },
                    ],
                    matches: (s, val) =>
                      val === "revoked"
                        ? s.revoked
                        : val === "consumed"
                          ? !s.revoked && s.consumed
                          : !s.revoked && !s.consumed,
                  },
                ]}
                sortOptions={[
                  { id: "vendor", label: "Vendor Email", getValue: (s) => s.vendor_email },
                  { id: "share", label: "Pass ID", getValue: (s) => s.share_id },
                  { id: "session", label: "Target", getValue: (s) => s.session_id },
                ]}
                kanbanColumns={[
                  { id: "active", label: "Active Passes", accentClass: "bg-emerald-500" },
                  { id: "consumed", label: "Consumed", accentClass: "bg-slate-400" },
                  { id: "revoked", label: "Revoked", accentClass: "bg-red-500" },
                ]}
                getKanbanColumnId={(s) =>
                  s.revoked ? "revoked" : s.consumed ? "consumed" : "active"
                }
                emptyTitle="No single-use vendor passes issued"
                emptyDescription="Issue a vendor pass above or via Grant Vendor Access."
                getVisual={(s) => {
                  const state = s.revoked ? "revoked" : s.consumed ? "consumed" : "active";
                  return {
                    title: s.vendor_email,
                    subtitle: `/share/${s.share_id}`,
                    meta: `Target: ${s.session_id}${s.ticket_ref ? ` · Ticket: ${s.ticket_ref}` : ""}`,
                    icon: <KeyRound className="size-4" />,
                    iconBgClass:
                      state === "active"
                        ? "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                        : state === "revoked"
                          ? "bg-red-500/12 text-red-500"
                          : "bg-subtle text-muted",
                    statusLabel: state,
                    statusVariant:
                      state === "revoked" ? "danger" : state === "consumed" ? "default" : "success",
                    statusDotClass:
                      state === "active"
                        ? "bg-emerald-500"
                        : state === "revoked"
                          ? "bg-red-500"
                          : "bg-slate-400",
                    actions: (
                      <>
                        <Button asChild size="sm" variant="outline" className="h-7 px-2 text-[11px]">
                          <Link href={`/share/${s.share_id}`}>
                            <ExternalLink className="mr-1 size-3 text-dutchOrange" />
                            Portal
                          </Link>
                        </Button>
                        {!s.revoked && !s.consumed && (
                          <Button
                            type="button"
                            size="sm"
                            variant="destructive"
                            className="h-7 cursor-pointer px-2 text-[11px]"
                            disabled={revokeShare.isPending}
                            onClick={() => void handleRevokeShare(s.share_id)}
                          >
                            <Trash2 className="mr-1 size-3" />
                            Revoke
                          </Button>
                        )}
                      </>
                    ),
                  };
                }}
              />
            </DataState>
          </CardContent>
        </Card>
      </div>
    </AirlockPanel>
  );
}
