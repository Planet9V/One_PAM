"use client";

import React, { useEffect, useState } from "react";
import { Play, Radio, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { JITRequestOut, TicketRecord } from "@/lib/api";

interface ItilWatchLiveBarProps {
  workflowName: string;
  runs: readonly JITRequestOut[];
  selectedRunId: string;
  onSelectRun: (runId: string) => void;
  openTickets: readonly TicketRecord[];
  defaultTtlMinutes: number;
  maxTtlMinutes: number;
  allowTtlChoice: boolean;
  defaultAssetLabel: string;
  launching: boolean;
  onLaunchRun: (input: {
    ticketRef: string;
    vendorEmail: string;
    vendorPhone: string;
    ttlMinutes: number;
    reason: string;
  }) => Promise<void>;
}

export function ItilWatchLiveBar({
  workflowName,
  runs,
  selectedRunId,
  onSelectRun,
  openTickets,
  defaultTtlMinutes,
  maxTtlMinutes,
  allowTtlChoice,
  defaultAssetLabel,
  launching,
  onLaunchRun,
}: ItilWatchLiveBarProps) {
  const [launchOpen, setLaunchOpen] = useState(runs.length === 0);
  const [ticketRef, setTicketRef] = useState(openTickets[0]?.ticket_ref ?? "");
  const [vendorEmail, setVendorEmail] = useState("vendor.field@siemens-demo.example");
  const [vendorPhone, setVendorPhone] = useState("+1-555-0199");
  const [ttlMinutes, setTtlMinutes] = useState(String(defaultTtlMinutes));
  const [reason, setReason] = useState(`Scheduled OT maintenance via ${workflowName}`);

  useEffect(() => {
    setTtlMinutes(String(defaultTtlMinutes));
  }, [defaultTtlMinutes]);

  useEffect(() => {
    setReason(`Scheduled OT maintenance via ${workflowName}`);
  }, [workflowName]);

  useEffect(() => {
    if (!ticketRef && openTickets[0]?.ticket_ref) {
      setTicketRef(openTickets[0].ticket_ref);
    }
  }, [openTickets, ticketRef]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clampedTtl = Math.max(5, Math.min(maxTtlMinutes, Number(ttlMinutes) || defaultTtlMinutes));
    await onLaunchRun({
      ticketRef: ticketRef.trim(),
      vendorEmail: vendorEmail.trim(),
      vendorPhone: vendorPhone.trim(),
      ttlMinutes: allowTtlChoice ? clampedTtl : defaultTtlMinutes,
      reason: reason.trim() || `Maintenance access via ${workflowName}`,
    });
    setLaunchOpen(false);
  };

  return (
    <div className="space-y-2 border-b border-hairline bg-subtle px-4 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-600 dark:text-emerald-400">
            <Radio className="size-3.5 animate-pulse" />
            Watch Live Mode
          </span>
          <Select value={selectedRunId || "__none__"} onValueChange={(v) => v !== "__none__" && onSelectRun(v)}>
            <SelectTrigger className="h-8 w-[320px] bg-surface text-xs" aria-label="Select live run">
              <SelectValue placeholder="Choose a live or recent run..." />
            </SelectTrigger>
            <SelectContent>
              {runs.length === 0 ? (
                <SelectItem value="__none__">No runs yet — launch one to watch live</SelectItem>
              ) : (
                runs.slice(0, 20).map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    [{r.status.toUpperCase()}] {r.requester} → {r.asset_id}
                    {r.ticket_ref ? ` (${r.ticket_ref})` : ""}
                  </SelectItem>
                ))
              )}
            </SelectContent>
          </Select>
          <Badge variant="info">{runs.length} Run(s)</Badge>
        </div>

        <Button
          type="button"
          size="sm"
          className="h-8 cursor-pointer text-xs font-semibold"
          onClick={() => setLaunchOpen((o) => !o)}
        >
          {launchOpen ? <X className="mr-1 size-3.5" /> : <Play className="mr-1 size-3.5" />}
          {launchOpen ? "Hide Launch Form" : "Launch Live Run"}
        </Button>
      </div>

      {launchOpen && (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="grid gap-3 rounded-lg border border-dutchOrange/40 bg-surface p-3 text-xs md:grid-cols-6"
        >
          <Field className="flex min-w-0 flex-col gap-1">
            <FieldLabel className="truncate">Work Ticket</FieldLabel>
            <Select
              value={ticketRef || "__auto__"}
              onValueChange={(v) => setTicketRef(v === "__auto__" ? "" : v)}
            >
              <SelectTrigger className="h-8 w-full min-w-0 truncate text-xs">
                <SelectValue placeholder="Optional ticket..." />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__auto__">No ticket / Break-Glass</SelectItem>
                {openTickets.map((t) => (
                  <SelectItem key={t.ticket_ref} value={t.ticket_ref}>
                    {t.ticket_ref} — {t.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          <Field className="flex min-w-0 flex-col gap-1">
            <FieldLabel className="truncate">Vendor Email</FieldLabel>
            <Input
              value={vendorEmail}
              onChange={(e) => setVendorEmail(e.target.value)}
              placeholder="vendor@partner.example"
              className="h-8 w-full text-xs"
            />
          </Field>

          <Field className="flex min-w-0 flex-col gap-1">
            <FieldLabel className="truncate">Vendor Phone (SMS)</FieldLabel>
            <Input
              value={vendorPhone}
              onChange={(e) => setVendorPhone(e.target.value)}
              placeholder="+1-555-0199"
              className="h-8 w-full text-xs"
            />
          </Field>

          <Field className="flex min-w-0 flex-col gap-1">
            <FieldLabel className="truncate">Duration (max {maxTtlMinutes}m)</FieldLabel>
            <Input
              type="number"
              min={5}
              max={maxTtlMinutes}
              disabled={!allowTtlChoice}
              value={allowTtlChoice ? ttlMinutes : String(defaultTtlMinutes)}
              onChange={(e) => setTtlMinutes(e.target.value)}
              className="h-8 w-full text-xs"
            />
          </Field>

          <Field className="flex min-w-0 flex-col gap-1 md:col-span-2">
            <FieldLabel className="truncate">Reason ({defaultAssetLabel})</FieldLabel>
            <div className="flex gap-1.5">
              <Input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                required
                className="h-8 min-w-0 flex-1 text-xs"
              />
              <Button
                type="submit"
                size="sm"
                className="h-8 shrink-0 cursor-pointer px-3 text-xs font-semibold"
                disabled={launching}
              >
                <Play className="mr-1 size-3.5" />
                {launching ? "Starting..." : "Run Now"}
              </Button>
            </div>
          </Field>
        </form>
      )}
    </div>
  );
}
