"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { CheckCircle2, ClipboardCheck, MonitorPlay, Plus, Search, Ticket, XCircle } from "lucide-react";
import { AirlockPanel } from "@/components/shared/AirlockPanel";
import { DataState } from "@/components/shared/DataState";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
  useCloseTicketMutation,
  useCreateTicketMutation,
  useTicketsQuery,
} from "@/hooks/useAirlockQueries";
import { TicketRecord } from "@/lib/api";
import { friendlySiteName } from "@/lib/workflowStudio";

function ticketStatusVariant(status: string): "success" | "warning" | "danger" | "info" | "default" {
  switch (status.toLowerCase()) {
    case "approved":
      return "success";
    case "open":
    case "accepted":
      return "info";
    case "closed":
      return "default";
    case "rejected":
    case "cancelled":
      return "danger";
    default:
      return "warning";
  }
}

export function TicketDeskPanel() {
  const { principal } = useAuth();
  const [statusFilter, setStatusFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [showCreateForm, setShowCreateForm] = useState(false);

  const ticketsQuery = useTicketsQuery(statusFilter, searchQuery);
  const assetsQuery = useAssetsQuery();
  const createTicket = useCreateTicketMutation();
  const closeTicket = useCloseTicketMutation();

  const assets = assetsQuery.data ?? [];
  const tickets = ticketsQuery.data ?? [];

  const [title, setTitle] = useState("");
  const [assetId, setAssetId] = useState("ast:scada-hmi");
  const [priority, setPriority] = useState("normal");
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [closingRef, setClosingRef] = useState<string | null>(null);
  const [closeComment, setCloseComment] = useState("");

  const requesterName = principal?.username || "operator";
  const effectiveAssetId =
    assets.some((a) => a.id === assetId) ? assetId : (assets[0]?.id ?? assetId);
  const selectedAsset = assets.find((a) => a.id === effectiveAssetId);
  const assetNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of assets) map.set(a.id, a.name);
    return map;
  }, [assets]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setErrorMsg(null);
    if (title.trim().length < 3) {
      setErrorMsg("Enter a concise work-order summary (at least 3 characters).");
      return;
    }
    try {
      const created = await createTicket.mutateAsync({
        title: title.trim(),
        requester: requesterName,
        asset_id: effectiveAssetId,
        zone: selectedAsset?.zone || "ot-scada",
        priority,
        reason: reason.trim() || "OT maintenance work order",
        description: reason.trim(),
      });
      setTitle("");
      setReason("");
      setShowCreateForm(false);
      setNotice(`Created work order ${created.ticket_ref} (${created.status}).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to create work order.");
    }
  };

  const handleCloseTicket = async (rec: TicketRecord) => {
    setNotice(null);
    setErrorMsg(null);
    try {
      const updated = await closeTicket.mutateAsync({
        ticketRef: rec.ticket_ref,
        comment: closeComment.trim() || "Work verified complete",
        session_summary: `Closed via Work Order Desk by ${requesterName}`,
      });
      setClosingRef(null);
      setCloseComment("");
      setNotice(`Work order ${updated.ticket_ref} closed cleanly.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to close work order.");
    }
  };

  return (
    <AirlockPanel
      icon={<Ticket className="size-4 text-dutchOrange" />}
      title="Work Orders & Ticket Desk"
      description="Track work orders across the full 4-stage lifecycle: Work Order -> Approval -> Live Session -> Audit Proof."
      badges={<Badge variant="info">{tickets.length} Tracked Work Orders</Badge>}
      toolbarExtra={
        <Button
          type="button"
          size="sm"
          className="cursor-pointer"
          onClick={() => setShowCreateForm((prev) => !prev)}
        >
          <Plus className="size-3.5" data-icon="inline-start" />
          New Work Order
        </Button>
      }
    >
      <div className="flex flex-col gap-5">
        <div className="grid gap-2 rounded-lg border border-hairline bg-subtle p-3 text-xs sm:grid-cols-4">
          <div className="flex items-center gap-2">
            <Badge variant="info">1</Badge>
            <span className="font-medium text-primary">Work Order Opened</span>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="warning">2</Badge>
            <span className="font-medium text-primary">Peer / Lead Approval</span>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="success">3</Badge>
            <span className="font-medium text-primary">Time-Boxed Access</span>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="default">4</Badge>
            <span className="font-medium text-primary">Closed &amp; Audit-Linked</span>
          </div>
        </div>

        {showCreateForm && (
          <Card className="border-dutchOrange/40 bg-surface">
            <CardHeader>
              <CardTitle className="text-sm">Create Work Order Ticket</CardTitle>
              <CardDescription>
                Generates an audited Airlock work-order reference ready for access requests and vendor links.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreate} className="grid gap-3 md:grid-cols-4">
                <Field className="md:col-span-2">
                  <FieldLabel>Work Order Summary</FieldLabel>
                  <Input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Inspect Substation North relay trip curve"
                    required
                  />
                </Field>
                <Field>
                  <FieldLabel>Target Machine</FieldLabel>
                  <Select value={effectiveAssetId} onValueChange={setAssetId}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {assets.map((a) => (
                        <SelectItem key={a.id} value={a.id}>
                          {a.name} · {friendlySiteName(a.zone)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field>
                  <FieldLabel>Priority</FieldLabel>
                  <Select value={priority} onValueChange={setPriority}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="normal">Normal Maintenance</SelectItem>
                      <SelectItem value="high">High Priority</SelectItem>
                      <SelectItem value="emergency">Emergency Fault</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                <Field className="md:col-span-3">
                  <FieldLabel>Maintenance Scope &amp; Justification</FieldLabel>
                  <Input
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Planned diagnostic check during window..."
                  />
                </Field>
                <div className="flex items-end gap-2">
                  <Button type="submit" size="sm" className="cursor-pointer" disabled={createTicket.isPending}>
                    Create Ticket
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setShowCreateForm(false)}
                  >
                    Cancel
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-muted" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter by Ticket #, requester, machine, or site..."
              className="pl-8"
            />
          </div>
          <div className="w-44">
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                <SelectItem value="open">Open</SelectItem>
                <SelectItem value="approved">Approved</SelectItem>
                <SelectItem value="closed">Closed</SelectItem>
                <SelectItem value="rejected">Rejected</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {errorMsg && (
          <Alert variant="destructive">
            <AlertDescription>{errorMsg}</AlertDescription>
          </Alert>
        )}
        {notice && (
          <Alert variant="info">
            <AlertDescription>{notice}</AlertDescription>
          </Alert>
        )}

        <DataState
          isLoading={ticketsQuery.isLoading}
          error={ticketsQuery.error}
          isEmpty={tickets.length === 0}
          emptyLabel="No work orders match the current filter."
          onRetry={() => ticketsQuery.refetch()}
        >
          <div className="flex flex-col gap-3">
            {tickets.map((rec) => (
              <div
                key={rec.ticket_ref}
                className="flex flex-col gap-2.5 rounded-md border border-hairline bg-subtle p-4 text-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold text-dutchOrange">
                        {rec.ticket_ref}
                      </span>
                      <span className="font-semibold text-primary">{rec.title}</span>
                      <Badge variant={ticketStatusVariant(rec.status)}>{rec.status}</Badge>
                      {rec.priority && rec.priority !== "normal" && (
                        <Badge variant="warning">{rec.priority}</Badge>
                      )}
                    </div>
                    <span className="text-[11px] text-muted">
                      Requested by {rec.requester} · Machine:{" "}
                      {rec.asset_id ? (assetNameMap.get(rec.asset_id) ?? rec.asset_id) : "General"} ·{" "}
                      {friendlySiteName(rec.zone)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {rec.status !== "closed" && (
                      <>
                        {rec.asset_id && (
                          <Button asChild size="sm" variant="outline">
                            <Link
                              href={`/workspace?asset=${encodeURIComponent(rec.asset_id)}`}
                              className="cursor-pointer"
                            >
                              <MonitorPlay className="size-3.5" data-icon="inline-start" />
                              Open Machine
                            </Link>
                          </Button>
                        )}
                        <Button asChild size="sm" variant="outline">
                          <Link href="/requests" className="cursor-pointer">
                            <ClipboardCheck className="size-3.5" data-icon="inline-start" />
                            Request Access
                          </Link>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="cursor-pointer"
                          onClick={() => {
                            setClosingRef(rec.ticket_ref);
                            setCloseComment("");
                          }}
                        >
                          <CheckCircle2 className="size-3.5" data-icon="inline-start" />
                          Close Order
                        </Button>
                      </>
                    )}
                  </div>
                </div>

                {rec.notes && rec.notes.length > 0 && (
                  <div className="flex flex-col gap-1 rounded border border-hairline bg-surface p-2.5 text-[11px] text-secondary">
                    {rec.notes.slice(-3).map((note, idx) => (
                      <span key={idx}>{note}</span>
                    ))}
                  </div>
                )}

                {closingRef === rec.ticket_ref && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-hairline pt-2.5">
                    <Input
                      value={closeComment}
                      onChange={(e) => setCloseComment(e.target.value)}
                      placeholder="Closing summary (e.g. Firmware verified, breaker normal)"
                      className="flex-1"
                    />
                    <Button
                      type="button"
                      size="sm"
                      className="cursor-pointer"
                      disabled={closeTicket.isPending}
                      onClick={() => void handleCloseTicket(rec)}
                    >
                      Confirm Close
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setClosingRef(null)}
                    >
                      <XCircle className="size-3.5" />
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </DataState>
      </div>
    </AirlockPanel>
  );
}
