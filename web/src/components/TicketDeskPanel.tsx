"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ClipboardCheck,
  MonitorPlay,
  Plus,
  Ticket,
  XCircle,
} from "lucide-react";
import { AirlockPanel } from "@/components/shared/AirlockPanel";
import { CollectionExplorer } from "@/components/shared/CollectionExplorer";
import type {
  CollectionFacet,
  CollectionKanbanColumn,
  CollectionSortOption,
} from "@/components/shared/collectionModel";
import { DataState } from "@/components/shared/DataState";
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

function ticketColumnId(status: string): string {
  const s = status.toLowerCase();
  if (s === "approved") return "approved";
  if (s === "closed") return "closed";
  if (s === "rejected" || s === "cancelled") return "rejected";
  return "open";
}

function priorityRank(priority?: string): number {
  switch ((priority || "normal").toLowerCase()) {
    case "emergency":
      return 0;
    case "high":
      return 1;
    default:
      return 2;
  }
}

const TICKET_KANBAN_COLUMNS: CollectionKanbanColumn[] = [
  { id: "open", label: "Open / New", accentClass: "bg-sky-500" },
  { id: "approved", label: "Approved & Active", accentClass: "bg-emerald-500" },
  { id: "closed", label: "Closed & Audit-Linked", accentClass: "bg-slate-400" },
  { id: "rejected", label: "Rejected / Cancelled", accentClass: "bg-red-500" },
];

export function TicketDeskPanel() {
  const { principal } = useAuth();
  const [showCreateForm, setShowCreateForm] = useState(false);

  const ticketsQuery = useTicketsQuery("all", "");
  const assetsQuery = useAssetsQuery();
  const createTicket = useCreateTicketMutation();
  const closeTicket = useCloseTicketMutation();

  const assets = useMemo(() => assetsQuery.data ?? [], [assetsQuery.data]);
  const tickets = useMemo(() => ticketsQuery.data ?? [], [ticketsQuery.data]);

  const [title, setTitle] = useState("");
  const [assetId, setAssetId] = useState("ast:scada-hmi");
  const [priority, setPriority] = useState("normal");
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [closingTicket, setClosingTicket] = useState<TicketRecord | null>(null);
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

  const facets = useMemo<CollectionFacet<TicketRecord>[]>(() => {
    return [
      {
        id: "status",
        label: "Stage",
        options: [
          { id: "all", label: "All", count: tickets.length },
          {
            id: "open",
            label: "Open",
            count: tickets.filter((t) => ticketColumnId(t.status) === "open").length,
          },
          {
            id: "approved",
            label: "Approved",
            count: tickets.filter((t) => ticketColumnId(t.status) === "approved").length,
          },
          {
            id: "closed",
            label: "Closed",
            count: tickets.filter((t) => ticketColumnId(t.status) === "closed").length,
          },
        ],
        matches: (t, val) => ticketColumnId(t.status) === val,
      },
      {
        id: "priority",
        label: "Priority",
        options: [
          { id: "all", label: "All" },
          { id: "emergency", label: "Emergency" },
          { id: "high", label: "High" },
          { id: "normal", label: "Normal" },
        ],
        matches: (t, val) => (t.priority || "normal").toLowerCase() === val,
      },
    ];
  }, [tickets]);

  const sortOptions = useMemo<CollectionSortOption<TicketRecord>[]>(
    () => [
      { id: "ref", label: "Ticket #", getValue: (t) => t.ticket_ref },
      { id: "priority", label: "Priority", getValue: (t) => priorityRank(t.priority) },
      { id: "status", label: "Stage", getValue: (t) => t.status },
      { id: "title", label: "Summary", getValue: (t) => t.title },
      {
        id: "asset",
        label: "Equipment",
        getValue: (t) => (t.asset_id ? (assetNameMap.get(t.asset_id) ?? t.asset_id) : "General"),
      },
    ],
    [assetNameMap]
  );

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
      setClosingTicket(null);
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
      description="Track work orders in Kanban, Cards, Sortable List, Small Icons, or Large Icons — drag an open card into Closed to complete it."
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
      <div className="flex flex-col gap-4">
        {showCreateForm && (
          <Card className="border-dutchOrange/40 bg-surface">
            <CardHeader>
              <CardTitle className="text-sm">Create Work Order Ticket</CardTitle>
              <CardDescription>
                Generates an audited Airlock work-order reference ready for access requests and
                vendor links.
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
                  <Button
                    type="submit"
                    size="sm"
                    className="cursor-pointer"
                    disabled={createTicket.isPending}
                  >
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
          onRetry={() => ticketsQuery.refetch()}
        >
          <CollectionExplorer
            storageKey="work-orders"
            defaultViewMode="kanban"
            items={tickets}
            itemNoun="work orders"
            searchPlaceholder="Search by Ticket #, requester, equipment, or site..."
            getKey={(t) => t.ticket_ref}
            getSearchText={(t) =>
              `${t.ticket_ref} ${t.title} ${t.requester} ${t.status} ${t.priority} ${t.asset_id ? (assetNameMap.get(t.asset_id) ?? t.asset_id) : ""} ${friendlySiteName(t.zone)}`
            }
            facets={facets}
            sortOptions={sortOptions}
            defaultSortId="priority"
            kanbanColumns={TICKET_KANBAN_COLUMNS}
            getKanbanColumnId={(t) => ticketColumnId(t.status)}
            onMoveKanbanItem={(rec, targetCol) => {
              if (targetCol === "closed" && rec.status !== "closed") {
                setClosingTicket(rec);
                setCloseComment("");
              }
            }}
            listColumns={[
              {
                id: "ref",
                label: "Ticket #",
                sortId: "ref",
                render: (t) => (
                  <span className="font-mono font-semibold text-dutchOrange">{t.ticket_ref}</span>
                ),
              },
              {
                id: "title",
                label: "Summary",
                sortId: "title",
                render: (t) => (
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-primary">{t.title}</div>
                    <div className="truncate text-[10px] text-muted">by {t.requester}</div>
                  </div>
                ),
              },
              {
                id: "asset",
                label: "Equipment",
                sortId: "asset",
                render: (t) => (
                  <span className="text-secondary">
                    {t.asset_id ? (assetNameMap.get(t.asset_id) ?? t.asset_id) : "General"}
                  </span>
                ),
              },
              {
                id: "priority",
                label: "Priority",
                sortId: "priority",
                render: (t) => (
                  <Badge variant={t.priority && t.priority !== "normal" ? "warning" : "default"}>
                    {t.priority || "normal"}
                  </Badge>
                ),
              },
              {
                id: "status",
                label: "Stage",
                sortId: "status",
                render: (t) => <Badge variant={ticketStatusVariant(t.status)}>{t.status}</Badge>,
              },
            ]}
            getVisual={(rec) => {
              const assetLabel = rec.asset_id
                ? (assetNameMap.get(rec.asset_id) ?? rec.asset_id)
                : "General";
              const colId = ticketColumnId(rec.status);
              return {
                title: rec.title,
                subtitle: `${rec.ticket_ref} · ${assetLabel}`,
                meta: `${rec.requester} · ${friendlySiteName(rec.zone)}`,
                icon: <Ticket className="size-4" />,
                iconBgClass:
                  colId === "approved"
                    ? "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                    : colId === "open"
                      ? "bg-sky-500/12 text-sky-600 dark:text-sky-400"
                      : colId === "rejected"
                        ? "bg-red-500/12 text-red-500"
                        : "bg-subtle text-muted",
                statusLabel: rec.status,
                statusVariant: ticketStatusVariant(rec.status),
                statusDotClass:
                  colId === "approved"
                    ? "bg-emerald-500"
                    : colId === "open"
                      ? "bg-sky-500"
                      : colId === "rejected"
                        ? "bg-red-500"
                        : "bg-slate-400",
                badges:
                  rec.priority && rec.priority !== "normal" ? (
                    <Badge variant="warning">{rec.priority}</Badge>
                  ) : undefined,
                actions:
                  rec.status !== "closed" ? (
                    <>
                      {rec.asset_id && (
                        <Button asChild size="sm" variant="outline" className="h-7 px-2 text-[11px]">
                          <Link href={`/workspace?asset=${encodeURIComponent(rec.asset_id)}`}>
                            <MonitorPlay className="mr-1 size-3 text-dutchOrange" />
                            Machine
                          </Link>
                        </Button>
                      )}
                      <Button asChild size="sm" variant="outline" className="h-7 px-2 text-[11px]">
                        <Link href="/requests">
                          <ClipboardCheck className="mr-1 size-3" />
                          Access
                        </Link>
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 cursor-pointer px-2 text-[11px]"
                        onClick={() => {
                          setClosingTicket(rec);
                          setCloseComment("");
                        }}
                      >
                        <CheckCircle2 className="mr-1 size-3 text-emerald-500" />
                        Close
                      </Button>
                    </>
                  ) : undefined,
              };
            }}
          />
        </DataState>
      </div>

      <Dialog open={Boolean(closingTicket)} onOpenChange={(o) => !o && setClosingTicket(null)}>
        <DialogContent className="max-w-md rounded-xl border border-hairline bg-surface p-6">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <CheckCircle2 className="size-4 text-emerald-500" />
              Close Work Order {closingTicket?.ticket_ref}
            </DialogTitle>
            <DialogDescription className="text-xs text-secondary">
              {closingTicket?.title} — record a verification summary for the compliance evidence
              chain.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <Field>
              <FieldLabel>Closing Summary</FieldLabel>
              <Input
                value={closeComment}
                onChange={(e) => setCloseComment(e.target.value)}
                placeholder="e.g. Firmware verified, breaker returned to normal"
              />
            </Field>
          </div>
          <DialogFooter>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setClosingTicket(null)}
            >
              <XCircle className="mr-1 size-3.5" />
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={closeTicket.isPending || !closingTicket}
              onClick={() => closingTicket && void handleCloseTicket(closingTicket)}
            >
              Confirm Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AirlockPanel>
  );
}
