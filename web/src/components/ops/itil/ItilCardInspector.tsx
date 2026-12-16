"use client";

import React from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ChevronRight,
  Copy,
  CopyPlus,
  ExternalLink,
  Mail,
  PauseCircle,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  XCircle,
} from "lucide-react";
import type { Node } from "@xyflow/react";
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
import type { AssetItem, WorkflowRunStateOut } from "@/lib/api";
import {
  ACCESS_MODE_OPTIONS,
  type AccessMode,
  APPROVAL_GROUP_OPTIONS,
  CATEGORY_META_MAP,
  type ItilNodeData,
  type TargetAssetBinding,
} from "./itilCatalog";
import { defaultAccessModeForAsset } from "./itilFlowModel";
import { ItilCategoryIcon } from "./ItilNodeCard";

interface ItilCardInspectorProps {
  mode: "design" | "watch";
  collapsed: boolean;
  onToggleCollapse: () => void;
  selectedNode: Node<ItilNodeData> | null;
  assets: readonly AssetItem[];
  onUpdateNode: (nodeId: string, updater: (prev: ItilNodeData) => ItilNodeData) => void;
  onDuplicateNode: (nodeId: string) => void;
  onDeleteNode: (nodeId: string) => void;
  // Watch Live callbacks
  runState?: WorkflowRunStateOut | null;
  busyAction?: boolean;
  onApprove?: () => void;
  onDeny?: () => void;
  onRetryProvisioning?: () => void;
  onCloseout?: () => void;
  onPauseSession?: (sessionId: string) => void;
  onSwitchDemoApprover?: (username: "priya" | "elena") => void;
  isDemoMode?: boolean;
}

export function ItilCardInspector({
  mode,
  collapsed,
  onToggleCollapse,
  selectedNode,
  assets,
  onUpdateNode,
  onDuplicateNode,
  onDeleteNode,
  runState,
  busyAction,
  onApprove,
  onDeny,
  onRetryProvisioning,
  onCloseout,
  onPauseSession,
  onSwitchDemoApprover,
  isDemoMode,
}: ItilCardInspectorProps) {
  if (collapsed) {
    return (
      <div className="flex w-10 shrink-0 flex-col items-center gap-3 border-l border-hairline bg-surface py-3">
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Expand Card Inspector"
          aria-label="Expand Card Inspector"
          className="cursor-pointer rounded-md p-1.5 text-muted hover:bg-subtle hover:text-primary"
        >
          <SlidersHorizontal className="size-4 text-dutchOrange" />
        </button>
      </div>
    );
  }

  // WATCH LIVE INSPECTOR
  if (mode === "watch") {
    const req = runState?.request;
    const receipts = runState?.delivery_receipts ?? [];
    const activeSessions = runState?.active_sessions ?? [];
    const activeStage =
      req?.stage_approvals && req.current_stage_index !== undefined
        ? req.stage_approvals[req.current_stage_index]
        : undefined;

    return (
      <aside
        data-testid="itil-watch-inspector"
        className="flex w-[340px] shrink-0 flex-col border-l border-hairline bg-surface"
      >
        <div className="flex items-center justify-between gap-2 border-b border-hairline px-3 py-2.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-primary">
            <ShieldCheck className="size-4 text-emerald-500" />
            <span>Live Execution &amp; Outbox</span>
          </div>
          <button
            type="button"
            onClick={onToggleCollapse}
            className="cursor-pointer rounded p-1 text-muted hover:bg-subtle hover:text-primary"
          >
            <ChevronRight className="size-3.5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-3 text-xs">
          {!req ? (
            <div className="rounded-lg border border-dashed border-hairline bg-subtle p-4 text-secondary">
              Select a recent run above or click <strong>Launch Live Run</strong> to watch every
              ITIL stage execute in real time.
            </div>
          ) : (
            <>
              {/* Current Run Status */}
              <div className="space-y-2 rounded-lg border border-hairline bg-subtle p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-primary">{req.requester}</span>
                  <Badge
                    variant={
                      req.status === "approved"
                        ? "success"
                        : req.status === "pending"
                          ? "warning"
                          : "danger"
                    }
                  >
                    {req.status}
                  </Badge>
                </div>
                <div className="font-mono text-[11px] text-secondary">
                  {req.ticket_ref ? `Ticket: ${req.ticket_ref} · ` : ""}
                  {req.ttl_minutes ?? 45}m · {req.target_assets?.length || 1} asset(s)
                </div>
                <p className="text-[11px] text-muted">{req.reason}</p>
              </div>

              {/* Pending Approval Stage Action Card */}
              {req.status === "pending" && (
                <div className="space-y-2.5 rounded-lg border border-amber-500/40 bg-amber-500/8 p-3">
                  <div className="font-semibold text-primary">
                    Active Gate: {activeStage?.label || "Approval Required"}
                  </div>
                  <div className="text-[11px] text-secondary">
                    Groups:{" "}
                    <strong>
                      {activeStage?.approval_groups?.length
                        ? activeStage.approval_groups.join(", ")
                        : "Any Approver"}
                    </strong>{" "}
                    · Signed: {(activeStage?.approvers ?? []).length}/{activeStage?.quorum ?? 1}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      className="h-8 cursor-pointer text-xs"
                      disabled={busyAction}
                      onClick={onApprove}
                    >
                      <CheckCircle2 className="mr-1 size-3.5" />
                      Approve Stage
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      className="h-8 cursor-pointer text-xs"
                      disabled={busyAction}
                      onClick={onDeny}
                    >
                      <XCircle className="mr-1 size-3.5" />
                      Deny
                    </Button>
                  </div>
                  {isDemoMode && onSwitchDemoApprover && (
                    <div className="flex flex-wrap gap-1.5 border-t border-hairline/70 pt-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 cursor-pointer text-[11px]"
                        onClick={() => onSwitchDemoApprover("priya")}
                      >
                        Switch to Priya (OT Lead)
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 cursor-pointer text-[11px]"
                        onClick={() => onSwitchDemoApprover("elena")}
                      >
                        Switch to Elena (Facility Mgr)
                      </Button>
                    </div>
                  )}
                </div>
              )}

              {/* Blocked Provisioning Retry */}
              {req.provisioning_status === "blocked" && (
                <div className="space-y-2 rounded-lg border border-red-500/40 bg-red-500/8 p-3">
                  <div className="font-semibold text-red-500">Provisioning Blocked (6-Gate)</div>
                  <p className="text-[11px] text-secondary">
                    {String(req.provisioning_report?.summary ?? "Precheck failed closed.")}
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 cursor-pointer text-xs"
                    disabled={busyAction}
                    onClick={onRetryProvisioning}
                  >
                    <RefreshCw className="mr-1 size-3.5" />
                    Retry Provisioning
                  </Button>
                </div>
              )}

              {/* Bundled Vendor Pass & Delivery Outbox */}
              {(req.issued_share_id || receipts.length > 0) && (
                <div className="space-y-2 rounded-lg border border-emerald-500/40 bg-emerald-500/8 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 font-semibold text-primary">
                      <Mail className="size-3.5 text-emerald-500" />
                      Delivery Outbox ({receipts.length})
                    </span>
                    {req.issued_verification_code && (
                      <Badge variant="success" className="font-mono">
                        PIN: {req.issued_verification_code}
                      </Badge>
                    )}
                  </div>

                  {req.issued_share_id && (
                    <div className="flex flex-wrap gap-1.5">
                      <Button asChild size="sm" className="h-7 text-[11px]">
                        <Link href={`/share/${req.issued_share_id}`} target="_blank">
                          <ExternalLink className="mr-1 size-3" />
                          Open Bundled Portal
                        </Link>
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 cursor-pointer text-[11px]"
                        onClick={() => {
                          const url = `${window.location.origin}/share/${req.issued_share_id}`;
                          void navigator.clipboard?.writeText(
                            `Airlock Bundled Pass\nPortal: ${url}\nPIN: ${req.issued_verification_code || ""}\nTicket: ${req.ticket_ref || ""}`
                          );
                        }}
                      >
                        <Copy className="mr-1 size-3" />
                        Copy Invite
                      </Button>
                    </div>
                  )}

                  <div className="space-y-1.5 pt-1">
                    {receipts.map((rcpt, idx) => (
                      <div
                        key={`${rcpt.channel}-${idx}`}
                        className="rounded border border-hairline bg-surface p-2 text-[11px]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold uppercase text-primary">
                            {rcpt.channel} → {rcpt.recipient}
                          </span>
                          <Badge variant={rcpt.status === "delivered" ? "success" : "info"}>
                            {rcpt.status === "delivered" ? "Sent" : "Outbox"}
                          </Badge>
                        </div>
                        <div className="mt-0.5 truncate font-mono text-[10px] text-secondary">
                          {rcpt.preview}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Live Active Sessions */}
              {activeSessions.length > 0 && (
                <div className="space-y-2 rounded-lg border border-hairline bg-subtle p-3">
                  <div className="font-semibold text-primary">Active Live Session</div>
                  {activeSessions.map((s) => (
                    <div key={s.session_id} className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-medium text-primary">{s.asset_name}</span>
                        <Badge variant={s.phase === "STEP_UP_FREEZE" ? "warning" : "success"}>
                          {s.phase} · {Math.floor(s.remaining_seconds / 60)}m left
                        </Badge>
                      </div>
                      {onPauseSession && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 cursor-pointer text-[11px]"
                          onClick={() => onPauseSession(s.session_id)}
                        >
                          <PauseCircle className="mr-1 size-3 text-amber-500" />
                          Pause Safely (Soft-Freeze)
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Complete Close-Out */}
              {req.status === "approved" && !req.closeout_report && (
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  className="w-full cursor-pointer"
                  disabled={busyAction}
                  onClick={onCloseout}
                >
                  Complete Close-Out (Kill, Rotate, Close Ticket &amp; Seal)
                </Button>
              )}

              {req.closeout_report && (
                <div className="space-y-1 rounded-lg border border-teal-500/40 bg-teal-500/8 p-3 text-[11px]">
                  <div className="font-semibold text-teal-600 dark:text-teal-400">
                    Close-Out Sealed
                  </div>
                  <div className="text-secondary">
                    Ticket closed: {req.closeout_report.ticket_closed ? "Yes" : "No"} · Sessions
                    closed: {Number(req.closeout_report.sessions_closed ?? 0)}
                  </div>
                  {Boolean(req.closeout_report.audit_event_hash) && (
                    <div className="truncate font-mono text-[10px] text-muted">
                      Merkle: {String(req.closeout_report.audit_event_hash)}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </aside>
    );
  }

  // DESIGN MODE CARD INSPECTOR
  const meta = selectedNode ? CATEGORY_META_MAP[selectedNode.data.category] : null;
  const cfg = selectedNode?.data.config ?? {};

  const patchConfig = (patch: Record<string, unknown>) => {
    if (!selectedNode) return;
    onUpdateNode(selectedNode.id, (prev) => ({
      ...prev,
      config: { ...prev.config, ...patch },
    }));
  };

  return (
    <aside
      data-testid="itil-card-inspector"
      className="flex w-[340px] shrink-0 flex-col border-l border-hairline bg-surface"
    >
      <div className="flex items-center justify-between gap-2 border-b border-hairline px-3 py-2.5">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-primary">
          <SlidersHorizontal className="size-4 text-dutchOrange" />
          <span>Card Inspector</span>
        </div>
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Collapse Inspector"
          aria-label="Collapse Inspector"
          className="cursor-pointer rounded p-1 text-muted hover:bg-subtle hover:text-primary"
        >
          <ChevronRight className="size-3.5" />
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-3 text-xs">
        {!selectedNode || !meta ? (
          <div className="rounded-lg border border-dashed border-hairline bg-subtle p-4 text-secondary">
            Click any card on the canvas to configure its ITIL rules, approval groups, delivery
            channels, or target PLCs/HMIs.
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2 rounded-lg border border-hairline bg-subtle px-2.5 py-2">
              <div className="flex items-center gap-2 font-semibold text-primary">
                <ItilCategoryIcon category={selectedNode.data.category} className="size-4" />
                <span>{meta.label}</span>
              </div>
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="size-7 cursor-pointer p-0"
                  title="Duplicate card"
                  onClick={() => onDuplicateNode(selectedNode.id)}
                >
                  <CopyPlus className="size-3.5" />
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="size-7 cursor-pointer p-0 text-red-500 hover:text-red-500"
                  title="Delete card"
                  onClick={() => onDeleteNode(selectedNode.id)}
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
            </div>

            <Field>
              <FieldLabel>Card Title</FieldLabel>
              <Input
                value={selectedNode.data.label}
                onChange={(e) =>
                  onUpdateNode(selectedNode.id, (prev) => ({ ...prev, label: e.target.value }))
                }
                className="h-8 text-xs"
              />
            </Field>

            {/* 1. Initiation */}
            {selectedNode.data.category === "initiation" && (
              <div className="space-y-3">
                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-hairline bg-subtle px-3 py-2">
                  <span>Require Open Work Order (WO-...)</span>
                  <input
                    type="checkbox"
                    checked={Boolean(cfg.require_ticket)}
                    onChange={(e) => patchConfig({ require_ticket: e.target.checked })}
                  />
                </label>
                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-hairline bg-subtle px-3 py-2">
                  <span>Require MFA Step-Up</span>
                  <input
                    type="checkbox"
                    checked={cfg.require_mfa !== false}
                    onChange={(e) => patchConfig({ require_mfa: e.target.checked })}
                  />
                </label>
                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-hairline bg-subtle px-3 py-2">
                  <span>Emergency Break-Glass Mode</span>
                  <input
                    type="checkbox"
                    checked={Boolean(cfg.break_glass)}
                    onChange={(e) => patchConfig({ break_glass: e.target.checked })}
                  />
                </label>
              </div>
            )}

            {/* 2. Authorization & Routing */}
            {selectedNode.data.category === "approval" &&
              selectedNode.data.blockType === "condition_criticality" && (
                <Field>
                  <FieldLabel>Minimum Asset Criticality (0–100)</FieldLabel>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={Number(cfg.min_criticality ?? 80)}
                    onChange={(e) =>
                      patchConfig({ min_criticality: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })
                    }
                    className="h-8 text-xs"
                  />
                </Field>
              )}

            {selectedNode.data.category === "approval" &&
              selectedNode.data.blockType !== "condition_criticality" && (
                <div className="space-y-3">
                  {selectedNode.data.blockType !== "approval_escalation" && (
                    <>
                      <div className="space-y-1.5">
                        <FieldLabel>Authorized Approval Groups</FieldLabel>
                        {APPROVAL_GROUP_OPTIONS.map((grp) => {
                          const current = Array.isArray(cfg.approval_groups)
                            ? (cfg.approval_groups as string[])
                            : [];
                          const checked = current.includes(grp.id);
                          return (
                            <label
                              key={grp.id}
                              className="flex cursor-pointer items-center justify-between rounded-lg border border-hairline bg-subtle px-3 py-1.5"
                            >
                              <span>{grp.label}</span>
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  const next = e.target.checked
                                    ? [...current, grp.id]
                                    : current.filter((g) => g !== grp.id);
                                  patchConfig({ approval_groups: next });
                                }}
                              />
                            </label>
                          );
                        })}
                      </div>

                      <Field>
                        <FieldLabel>Required Distinct Approvals (Quorum)</FieldLabel>
                        <Select
                          value={String(cfg.quorum ?? 1)}
                          onValueChange={(v) => patchConfig({ quorum: Number(v) })}
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="1">1 Approver</SelectItem>
                            <SelectItem value="2">2 Approvers (4-Eyes)</SelectItem>
                            <SelectItem value="3">3 Approvers (High Criticality)</SelectItem>
                          </SelectContent>
                        </Select>
                      </Field>
                    </>
                  )}

                  <Field>
                    <FieldLabel>Pending Escalation Timer (minutes, 0 = off)</FieldLabel>
                    <Input
                      type="number"
                      min={0}
                      max={1440}
                      value={Number(cfg.escalation_minutes ?? 0)}
                      onChange={(e) =>
                        patchConfig({ escalation_minutes: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className="h-8 text-xs"
                    />
                  </Field>

                  <Field>
                    <FieldLabel>Escalation Group</FieldLabel>
                    <Select
                      value={String(cfg.escalation_group || "__none__")}
                      onValueChange={(v) =>
                        patchConfig({ escalation_group: v === "__none__" ? "" : v })
                      }
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__">None (SystemAdmin fallback)</SelectItem>
                        {APPROVAL_GROUP_OPTIONS.map((grp) => (
                          <SelectItem key={grp.id} value={grp.id}>
                            {grp.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                </div>
              )}

            {/* 3. Window */}
            {selectedNode.data.category === "window" && (
              <div className="space-y-3">
                <Field>
                  <FieldLabel>Default Access Window (minutes)</FieldLabel>
                  <Input
                    type="number"
                    min={5}
                    max={1440}
                    value={Number(cfg.default_ttl_minutes ?? 45)}
                    onChange={(e) =>
                      patchConfig({ default_ttl_minutes: Math.max(5, Number(e.target.value) || 30) })
                    }
                    className="h-8 text-xs"
                  />
                </Field>
                <Field>
                  <FieldLabel>Hard Max Duration Cap (minutes)</FieldLabel>
                  <Input
                    type="number"
                    min={5}
                    max={1440}
                    value={Number(cfg.max_ttl_minutes ?? 120)}
                    onChange={(e) =>
                      patchConfig({ max_ttl_minutes: Math.max(5, Number(e.target.value) || 60) })
                    }
                    className="h-8 text-xs"
                  />
                </Field>
                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-hairline bg-subtle px-3 py-2">
                  <span>Allow Requester TTL Selection</span>
                  <input
                    type="checkbox"
                    checked={Boolean(cfg.allow_requester_choice)}
                    onChange={(e) => patchConfig({ allow_requester_choice: e.target.checked })}
                  />
                </label>
                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-hairline bg-subtle px-3 py-2">
                  <span>Soft-Freeze on Anomaly</span>
                  <input
                    type="checkbox"
                    checked={cfg.soft_freeze_on_anomaly !== false}
                    onChange={(e) => patchConfig({ soft_freeze_on_anomaly: e.target.checked })}
                  />
                </label>
              </div>
            )}

            {/* 4. Delivery */}
            {selectedNode.data.category === "delivery" && (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <FieldLabel>Delivery Channels</FieldLabel>
                  {(
                    [
                      ["email", "Email Invite (SMTP / Outbox)"],
                      ["sms", "SMS / Text Code (Webhook / Outbox)"],
                      ["portal_link", "Single-Use Portal Link (/share/)"],
                      ["ephemeral_token", "Ephemeral Access Token"],
                      ["chatops", "Slack / Teams ChatOps DM"],
                    ] as const
                  ).map(([chId, chLabel]) => {
                    const current = Array.isArray(cfg.channels)
                      ? (cfg.channels as string[])
                      : ["portal_link"];
                    const checked = current.includes(chId);
                    return (
                      <label
                        key={chId}
                        className="flex cursor-pointer items-center justify-between rounded-lg border border-hairline bg-subtle px-3 py-1.5"
                      >
                        <span>{chLabel}</span>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? [...current, chId]
                              : current.filter((c) => c !== chId);
                            patchConfig({ channels: next.length ? next : ["portal_link"] });
                          }}
                        />
                      </label>
                    );
                  })}
                </div>

                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-hairline bg-subtle px-3 py-2">
                  <span>Require 6-Digit Verification PIN</span>
                  <input
                    type="checkbox"
                    checked={cfg.require_pin !== false}
                    onChange={(e) => patchConfig({ require_pin: e.target.checked })}
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-hairline bg-subtle px-3 py-2">
                  <span>Embed PIN Inside Email (Non-OOB)</span>
                  <input
                    type="checkbox"
                    checked={Boolean(cfg.embed_pin_in_email)}
                    onChange={(e) => patchConfig({ embed_pin_in_email: e.target.checked })}
                  />
                </label>

                <Field>
                  <FieldLabel>Recipient Source</FieldLabel>
                  <Select
                    value={String(cfg.recipient_source ?? "requester_input")}
                    onValueChange={(v) => patchConfig({ recipient_source: v })}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="requester_input">Vendor / Requester Intake Form</SelectItem>
                      <SelectItem value="requester_profile">Requester Profile Email</SelectItem>
                      <SelectItem value="approver_override">Approver Override</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>

                <Field>
                  <FieldLabel>Optional SMS Webhook URL (HTTPS in prod)</FieldLabel>
                  <Input
                    value={String(cfg.sms_webhook_url ?? "")}
                    onChange={(e) => patchConfig({ sms_webhook_url: e.target.value })}
                    placeholder="https://sms-gateway.example/send"
                    className="h-8 font-mono text-xs"
                  />
                </Field>
              </div>
            )}

            {/* 5. Target Assets & Protocol Scope */}
            {selectedNode.data.category === "target" && (
              <div className="space-y-3">
                <Field>
                  <FieldLabel>Add OT Equipment to Bundle</FieldLabel>
                  <Select
                    value="__pick__"
                    onValueChange={(aid) => {
                      if (aid === "__pick__") return;
                      const found = assets.find((a) => a.id === aid);
                      if (!found) return;
                      const existing = Array.isArray(cfg.targets)
                        ? ([...(cfg.targets as TargetAssetBinding[])] as TargetAssetBinding[])
                        : [];
                      if (existing.some((t) => t.asset_id === found.id)) return;
                      existing.push({
                        asset_id: found.id,
                        asset_name: found.name,
                        zone: found.zone,
                        protocol: found.protocols[0] || "OT",
                        access_mode: defaultAccessModeForAsset(found),
                      });
                      patchConfig({ targets: existing });
                    }}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue placeholder="Choose PLC / HMI / Gateway..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__pick__">+ Add equipment asset...</SelectItem>
                      {assets.map((a) => (
                        <SelectItem key={a.id} value={a.id}>
                          {a.name} ({a.protocols[0] || "OT"})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>

                <div className="space-y-2">
                  {(Array.isArray(cfg.targets) ? (cfg.targets as TargetAssetBinding[]) : []).map(
                    (tgt) => (
                      <div
                        key={tgt.asset_id}
                        className="space-y-1.5 rounded-lg border border-hairline bg-subtle p-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-semibold text-primary">
                            {tgt.asset_name || tgt.asset_id}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const current = (cfg.targets as TargetAssetBinding[]) ?? [];
                              patchConfig({
                                targets: current.filter((x) => x.asset_id !== tgt.asset_id),
                              });
                            }}
                            className="cursor-pointer text-red-500 hover:opacity-80"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                        <Select
                          value={tgt.access_mode}
                          onValueChange={(v) => {
                            const current = (cfg.targets as TargetAssetBinding[]) ?? [];
                            patchConfig({
                              targets: current.map((x) =>
                                x.asset_id === tgt.asset_id
                                  ? { ...x, access_mode: v as AccessMode }
                                  : x
                              ),
                            });
                          }}
                        >
                          <SelectTrigger className="h-7 bg-surface text-[11px]">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {ACCESS_MODE_OPTIONS.map((opt) => (
                              <SelectItem key={opt.id} value={opt.id}>
                                {opt.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )
                  )}
                </div>
              </div>
            )}

            {/* 6. Provisioning */}
            {selectedNode.data.category === "provisioning" && (
              <div className="space-y-3">
                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-hairline bg-subtle px-3 py-2">
                  <span>Run 6-Gate Precheck Before Opening</span>
                  <input
                    type="checkbox"
                    checked={Boolean(cfg.run_6gate_precheck)}
                    onChange={(e) => patchConfig({ run_6gate_precheck: e.target.checked })}
                  />
                </label>
                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-hairline bg-subtle px-3 py-2">
                  <span>Fail-Closed if a Gate Fails</span>
                  <input
                    type="checkbox"
                    checked={Boolean(cfg.fail_closed_on_gate_error)}
                    onChange={(e) => patchConfig({ fail_closed_on_gate_error: e.target.checked })}
                  />
                </label>
                <Field>
                  <FieldLabel>Layer-7 AI / Protocol Sentinel Mode</FieldLabel>
                  <Select
                    value={String(cfg.sentinel_mode ?? "soft_freeze")}
                    onValueChange={(v) => patchConfig({ sentinel_mode: v })}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="observe">Observe Only (Log)</SelectItem>
                      <SelectItem value="soft_freeze">Soft-Freeze (Safe OT Hold)</SelectItem>
                      <SelectItem value="block">Block (Hard Terminate)</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
              </div>
            )}

            {/* 7. Notification */}
            {selectedNode.data.category === "notification" && (
              <div className="space-y-3">
                <Field>
                  <FieldLabel>Notification Target (Channel / Email / SIEM)</FieldLabel>
                  <Input
                    value={String(cfg.target ?? "")}
                    onChange={(e) => patchConfig({ target: e.target.value })}
                    className="h-8 text-xs"
                  />
                </Field>

                <div className="space-y-1.5">
                  <FieldLabel>Trigger Events</FieldLabel>
                  {(
                    [
                      ["submitted", "Request Submitted"],
                      ["approved", "Access Approved"],
                      ["denied", "Access Denied (On Deny)"],
                      ["escalated", "Approval Escalated"],
                      ["opened", "Session Opened"],
                      ["closed", "Close-Out Sealed"],
                    ] as const
                  ).map(([evId, evLabel]) => {
                    const current = Array.isArray(cfg.events)
                      ? (cfg.events as string[])
                      : ["approved", "denied", "closed"];
                    const checked = current.includes(evId);
                    return (
                      <label
                        key={evId}
                        className="flex cursor-pointer items-center justify-between rounded-lg border border-hairline bg-subtle px-3 py-1.5"
                      >
                        <span>{evLabel}</span>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? [...current, evId]
                              : current.filter((x) => x !== evId);
                            patchConfig({ events: next.length ? next : ["approved"] });
                          }}
                        />
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 8. Close-Out */}
            {selectedNode.data.category === "closeout" && (
              <div className="space-y-3">
                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-hairline bg-subtle px-3 py-2">
                  <span>Auto-Rotate Target Credentials</span>
                  <input
                    type="checkbox"
                    checked={Boolean(cfg.rotate_credentials)}
                    onChange={(e) => patchConfig({ rotate_credentials: e.target.checked })}
                  />
                </label>
                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-hairline bg-subtle px-3 py-2">
                  <span>Auto-Close Linked Work Order</span>
                  <input
                    type="checkbox"
                    checked={Boolean(cfg.auto_close_ticket)}
                    onChange={(e) => patchConfig({ auto_close_ticket: e.target.checked })}
                  />
                </label>
                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-hairline bg-subtle px-3 py-2">
                  <span>Seal Signed Merkle Audit Chain</span>
                  <input
                    type="checkbox"
                    checked={cfg.seal_merkle_audit !== false}
                    onChange={(e) => patchConfig({ seal_merkle_audit: e.target.checked })}
                  />
                </label>
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
