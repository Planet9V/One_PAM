"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Copy,
  ExternalLink,
  KeyRound,
  ShieldCheck,
  Ticket,
  UserCheck,
} from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import { useDemoOps } from "@/context/DemoOpsContext";
import {
  useAssetsQuery,
  useAssetsReachabilityQuery,
  useCreateGuestShareMutation,
  useCreateTicketMutation,
  useSubmitJitMutation,
  useTicketsQuery,
  useWorkflowsQuery,
} from "@/hooks/useAirlockQueries";
import type { GuestShareStatus } from "@/lib/api";
import { friendlySiteName } from "@/lib/workflowStudio";

export function GrantVendorAccessDrawer() {
  const { principal } = useAuth();
  const { grantDrawerOpen, grantPrefill, closeGrantDrawer } = useDemoOps();

  const assetsQuery = useAssetsQuery();
  const reachQuery = useAssetsReachabilityQuery();
  const ticketsQuery = useTicketsQuery("open");
  const workflowsQuery = useWorkflowsQuery();

  const createTicket = useCreateTicketMutation();
  const createShare = useCreateGuestShareMutation();
  const submitJit = useSubmitJitMutation();

  const allAssets = assetsQuery.data ?? [];
  const reachMap = reachQuery.data ?? {};
  const openTickets = ticketsQuery.data ?? [];
  const workflows = workflowsQuery.data ?? [];

  const sortedAssets = useMemo(() => {
    return [...allAssets].sort((a, b) => {
      const aReach = reachMap[a.id]?.reachable ? 1 : 0;
      const bReach = reachMap[b.id]?.reachable ? 1 : 0;
      if (aReach !== bReach) return bReach - aReach;
      return a.name.localeCompare(b.name);
    });
  }, [allAssets, reachMap]);

  const [mode, setMode] = useState<"direct" | "approval">("direct");
  const [assetId, setAssetId] = useState("");
  const [vendorEmail, setVendorEmail] = useState("");
  const [durationMinutes, setDurationMinutes] = useState("45");
  const [existingTicketRef, setExistingTicketRef] = useState("__new__");
  const [reason, setReason] = useState("");
  const [workflowId, setWorkflowId] = useState("wf-ot-4eyes");

  const [issuedShare, setIssuedShare] = useState<GuestShareStatus | null>(null);
  const [linkedTicketRef, setLinkedTicketRef] = useState<string>("");
  const [submittedJitId, setSubmittedJitId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!grantDrawerOpen) return;
    setErrorMsg(null);
    setIssuedShare(null);
    setSubmittedJitId(null);
    setCopied(false);
    setMode(grantPrefill.mode ?? "direct");
    if (grantPrefill.assetId && sortedAssets.some((a) => a.id === grantPrefill.assetId)) {
      setAssetId(grantPrefill.assetId);
    } else if (sortedAssets[0]) {
      setAssetId(sortedAssets[0].id);
    }
    setVendorEmail(grantPrefill.vendorEmail ?? "");
    setReason(grantPrefill.reason ?? "");
    setExistingTicketRef("__new__");
    if (workflows[0]) {
      setWorkflowId(workflows[0].id);
    }
  }, [grantDrawerOpen, grantPrefill, sortedAssets, workflows]);

  const selectedAsset = sortedAssets.find((a) => a.id === assetId) ?? sortedAssets[0] ?? null;

  useEffect(() => {
    if (!selectedAsset || workflows.length === 0) return;
    const compatible =
      workflows.find((w) => w.zone === selectedAsset.zone) ??
      workflows.find((w) => w.zone === "*") ??
      workflows[0];
    if (compatible) setWorkflowId(compatible.id);
  }, [selectedAsset, workflows]);

  const busy = createTicket.isPending || createShare.isPending || submitJit.isPending;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setCopied(false);

    if (!selectedAsset) {
      setErrorMsg("Select an OT equipment asset first.");
      return;
    }
    if (mode === "direct" && !vendorEmail.trim()) {
      setErrorMsg("Enter the external vendor or supplier email address.");
      return;
    }

    const mins = Math.max(15, Math.min(240, Number(durationMinutes) || 45));
    const summary =
      reason.trim() || `Supervised ${mins}m maintenance on ${selectedAsset.name}`;

    try {
      let ticketRef = existingTicketRef !== "__new__" ? existingTicketRef : "";
      if (!ticketRef) {
        const createdTicket = await createTicket.mutateAsync({
          title: summary,
          requester: principal?.username || "ops-manager",
          asset_id: selectedAsset.id,
          zone: selectedAsset.zone,
          reason: summary,
          priority: "high",
        });
        ticketRef = createdTicket.ticket_ref;
      }
      setLinkedTicketRef(ticketRef);

      if (mode === "direct") {
        const share = await createShare.mutateAsync({
          session_id: selectedAsset.id,
          host_username: principal?.username || "ops-manager",
          vendor_email: vendorEmail.trim(),
          ttl_seconds: mins * 60,
          ticket_ref: ticketRef,
        });
        setIssuedShare(share);
      } else {
        const jit = await submitJit.mutateAsync({
          requester: principal?.username || "ops-manager",
          asset_id: selectedAsset.id,
          zone: selectedAsset.zone,
          workflow_id: workflowId,
          ticket_ref: ticketRef,
          reason: `${summary}${vendorEmail.trim() ? ` (Vendor: ${vendorEmail.trim()})` : ""}`,
          vendor_email: vendorEmail.trim(),
          ttl_minutes: mins,
        });
        setSubmittedJitId(jit.id);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to provision access.");
    }
  };

  const handleCopyInvite = () => {
    if (!issuedShare) return;
    const url = `${window.location.origin}/share/${issuedShare.share_id}`;
    void navigator.clipboard?.writeText(
      `Eigenia Airlock Supervised Maintenance Pass\nWork Ticket: ${linkedTicketRef}\nEquipment: ${selectedAsset?.name ?? issuedShare.session_id}\nPortal Link: ${url}\n6-Digit Verification PIN: ${issuedShare.verification_code}`
    );
    setCopied(true);
  };

  return (
    <Dialog open={grantDrawerOpen} onOpenChange={(open) => !open && closeGrantDrawer()}>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto rounded-xl border border-hairline bg-surface p-6">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg font-semibold text-primary">
            <KeyRound className="size-4 text-dutchOrange" />
            Grant On-Demand Vendor Access
          </DialogTitle>
          <DialogDescription className="text-xs text-secondary">
            Tie contractor access to an authorization Work Ticket with a strict timeout, live
            monitoring, and automatic audit sealing — zero VPN or standing passwords.
          </DialogDescription>
        </DialogHeader>

        {errorMsg && (
          <Alert variant="destructive">
            <AlertDescription>{errorMsg}</AlertDescription>
          </Alert>
        )}

        {issuedShare ? (
          <div className="space-y-4">
            <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="size-4" />
                Supervised Vendor Pass Issued &amp; Linked to Work Ticket
              </div>
              <p className="mt-1 text-xs text-secondary">
                Share this single-use link and 6-digit PIN with{" "}
                <span className="font-semibold text-primary">{issuedShare.vendor_email}</span>.
                Once they unlock it, the window lights up live on your Operations Monitor.
              </p>

              <div className="mt-3 grid gap-2 rounded-md border border-hairline bg-surface p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted">Authorization Ticket</span>
                  <Badge variant="info" className="font-mono">
                    <Ticket className="mr-1 size-3" />
                    {linkedTicketRef}
                  </Badge>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted">Protected Equipment</span>
                  <span className="font-medium text-primary">
                    {selectedAsset?.name ?? issuedShare.session_id}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted">Single-Use Portal URL</span>
                  <span className="font-mono font-semibold text-dutchOrange">
                    /share/{issuedShare.share_id}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted">6-Digit Verification PIN</span>
                  <span className="rounded bg-subtle px-2 py-0.5 font-mono text-sm font-bold tracking-widest text-primary">
                    {issuedShare.verification_code}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" size="sm" variant="outline" onClick={handleCopyInvite}>
                  <Copy className="size-3.5" data-icon="inline-start" />
                  {copied ? "Invite Copied" : "Copy Invite + PIN"}
                </Button>
                <Button asChild size="sm">
                  <a
                    href={`/share/${issuedShare.share_id}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <ExternalLink className="size-3.5" data-icon="inline-start" />
                    Open Vendor Portal (Demo)
                  </a>
                </Button>
              </div>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setIssuedShare(null);
                  closeGrantDrawer();
                }}
              >
                Done
              </Button>
            </div>
          </div>
        ) : submittedJitId ? (
          <div className="space-y-4">
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-amber-700 dark:text-amber-300">
                <UserCheck className="size-4" />
                4-Eyes Authorization Request Queued
              </div>
              <p className="mt-1 text-xs text-secondary">
                Request <span className="font-mono font-semibold text-primary">{submittedJitId}</span>{" "}
                is linked to Work Ticket{" "}
                <span className="font-mono font-semibold text-primary">{linkedTicketRef}</span> and
                awaits sign-off from a second authorized approver (separation of duties enforced).
                {vendorEmail.trim()
                  ? ` Upon approval, a single-use vendor pass and 6-digit PIN will be minted automatically for ${vendorEmail.trim()}.`
                  : ""}
              </p>
            </div>

            <div className="flex items-center justify-end gap-2">
              <Button asChild size="sm" variant="outline" onClick={closeGrantDrawer}>
                <Link href="/approvals">Go to 4-Eyes Approvals →</Link>
              </Button>
              <Button type="button" size="sm" onClick={closeGrantDrawer}>
                Close
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div className="grid grid-cols-2 gap-2 rounded-lg border border-hairline bg-subtle p-1 text-xs">
              <button
                type="button"
                onClick={() => setMode("direct")}
                className={`cursor-pointer rounded-md px-3 py-2 text-left transition-colors ${
                  mode === "direct"
                    ? "bg-surface font-semibold text-primary shadow-sm"
                    : "text-secondary hover:text-primary"
                }`}
              >
                <div>Direct Supervised Pass</div>
                <div className="text-[10px] font-normal text-muted">
                  Work Ticket + single-use link &amp; PIN now
                </div>
              </button>
              <button
                type="button"
                onClick={() => setMode("approval")}
                className={`cursor-pointer rounded-md px-3 py-2 text-left transition-colors ${
                  mode === "approval"
                    ? "bg-surface font-semibold text-primary shadow-sm"
                    : "text-secondary hover:text-primary"
                }`}
              >
                <div>Require 4-Eyes Approval</div>
                <div className="text-[10px] font-normal text-muted">
                  Queue dual-approver authorization first
                </div>
              </button>
            </div>

            <Field>
              <FieldLabel>Target OT Equipment</FieldLabel>
              <Select value={selectedAsset?.id ?? ""} onValueChange={setAssetId}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Choose protected equipment..." />
                </SelectTrigger>
                <SelectContent>
                  {sortedAssets.map((asset) => {
                    const probe = reachMap[asset.id];
                    const statusLabel = probe?.reachable
                      ? `Online${probe.latency_ms != null ? ` · ${probe.latency_ms}ms` : ""}`
                      : "Configured";
                    return (
                      <SelectItem key={asset.id} value={asset.id}>
                        {asset.name} — {friendlySiteName(asset.zone)} ({statusLabel})
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </Field>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field>
                <FieldLabel>Vendor / Supplier Email</FieldLabel>
                <Input
                  type="email"
                  value={vendorEmail}
                  onChange={(e) => setVendorEmail(e.target.value)}
                  placeholder="field.engineer@oem-vendor.example"
                  required={mode === "direct"}
                />
              </Field>

              <Field>
                <FieldLabel>Access Window Timeout</FieldLabel>
                <Select value={durationMinutes} onValueChange={setDurationMinutes}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="15">15 minutes (quick check)</SelectItem>
                    <SelectItem value="30">30 minutes</SelectItem>
                    <SelectItem value="45">45 minutes (recommended)</SelectItem>
                    <SelectItem value="60">60 minutes</SelectItem>
                    <SelectItem value="120">2 hours</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field>
                <FieldLabel>Authorization Work Ticket</FieldLabel>
                <Select value={existingTicketRef} onValueChange={setExistingTicketRef}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__new__">+ Auto-create new Work Ticket (WO-...)</SelectItem>
                    {openTickets.map((tk) => (
                      <SelectItem key={tk.ticket_ref} value={tk.ticket_ref}>
                        {tk.ticket_ref} — {tk.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>

              {mode === "approval" ? (
                <Field>
                  <FieldLabel>Approval Workflow</FieldLabel>
                  <Select value={workflowId} onValueChange={setWorkflowId}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {workflows.map((wf) => (
                        <SelectItem key={wf.id} value={wf.id}>
                          {wf.name} ({wf.ttl_minutes}m)
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              ) : (
                <div className="flex flex-col justify-end pb-1">
                  <div className="flex items-center gap-1.5 rounded-md border border-hairline bg-subtle px-2.5 py-2 text-[11px] text-secondary">
                    <ShieldCheck className="size-3.5 shrink-0 text-emerald-500" />
                    Recorded, Pauseable &amp; Auto-Expires
                  </div>
                </div>
              )}
            </div>

            <Field>
              <FieldLabel>Maintenance Scope / Reason</FieldLabel>
              <Input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Calibrate protection relay or inspect PLC diagnostics"
              />
            </Field>

            <div className="flex items-center justify-end gap-2 border-t border-hairline pt-3">
              <Button type="button" variant="outline" size="sm" onClick={closeGrantDrawer}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={busy || !selectedAsset}>
                {mode === "direct" ? "Issue Work Ticket & Vendor Pass" : "Submit for 4-Eyes Approval"}
                <ArrowRight className="ml-1.5 size-3.5" />
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
