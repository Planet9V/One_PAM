"use client";

import React, { memo } from "react";
import { Handle, type Node, type NodeProps, Position } from "@xyflow/react";
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Clock,
  KeyRound,
  Send,
  Server,
  ShieldCheck,
  Ticket,
  UserCheck,
  XCircle,
} from "lucide-react";
import {
  CATEGORY_META_MAP,
  getBlockDefinition,
  type ItilCategory,
  type ItilNodeData,
  summarizeItilNode,
} from "./itilCatalog";

export function ItilCategoryIcon({
  category,
  className = "size-4",
}: {
  category: ItilCategory;
  className?: string;
}) {
  switch (category) {
    case "initiation":
      return <Ticket className={className} />;
    case "approval":
      return <UserCheck className={className} />;
    case "window":
      return <Clock className={className} />;
    case "delivery":
      return <Send className={className} />;
    case "target":
      return <Server className={className} />;
    case "provisioning":
      return <ShieldCheck className={className} />;
    case "notification":
      return <Bell className={className} />;
    case "closeout":
      return <KeyRound className={className} />;
  }
}

function liveBorderClass(status?: string): string {
  switch (status) {
    case "completed":
      return "border-emerald-500 ring-2 ring-emerald-500/25";
    case "active":
    case "waiting":
      return "border-dutchOrange ring-2 ring-dutchOrange/35 shadow-md";
    case "escalated":
      return "border-amber-500 ring-2 ring-amber-500/35";
    case "blocked":
    case "denied":
      return "border-red-500 ring-2 ring-red-500/30";
    case "skipped":
      return "border-hairline opacity-60";
    default:
      return "";
  }
}

function livePillClass(status?: string): string {
  switch (status) {
    case "completed":
      return "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400";
    case "active":
    case "waiting":
      return "bg-dutchOrange/15 text-dutchOrange";
    case "escalated":
      return "bg-amber-500/15 text-amber-600 dark:text-amber-400";
    case "blocked":
    case "denied":
      return "bg-red-500/15 text-red-600 dark:text-red-400";
    default:
      return "bg-subtle text-muted";
  }
}

export const ItilNodeCard = memo(({ data, selected }: NodeProps<Node<ItilNodeData>>) => {
  const meta = CATEGORY_META_MAP[data.category] ?? CATEGORY_META_MAP.initiation;
  const def = getBlockDefinition(data.blockType);
  const rows = summarizeItilNode(data);
  const live = data.liveState;
  const hasDenyHandle = Boolean(def?.hasDenyHandle || data.category === "approval");

  const borderCls = live
    ? liveBorderClass(live.status) || meta.borderClass
    : selected
      ? "border-dutchOrange ring-2 ring-dutchOrange/35"
      : meta.borderClass;

  return (
    <div
      data-testid={`itil-node-${data.category}`}
      className={`w-[290px] overflow-hidden rounded-xl border-2 bg-surface text-left shadow-card transition-all ${borderCls}`}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!size-3 !border-2 !border-surface !bg-dutchOrange"
      />

      {/* Colored 32px Category Header Bar */}
      <div
        className={`flex h-8 items-center justify-between gap-2 border-b border-hairline/70 px-3 ${meta.headerBg}`}
      >
        <div className="flex min-w-0 items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-primary">
          <span className={`size-2 shrink-0 rounded-full ${meta.dotClass}`} />
          <ItilCategoryIcon category={data.category} className="size-3.5 shrink-0" />
          <span className="truncate">
            {meta.stepNumber}. {meta.shortLabel}
          </span>
        </div>

        {live ? (
          <span
            className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${livePillClass(live.status)}`}
          >
            {live.status === "completed" && <CheckCircle2 className="size-3" />}
            {(live.status === "blocked" || live.status === "denied") && (
              <XCircle className="size-3" />
            )}
            {live.status === "escalated" && <AlertTriangle className="size-3" />}
            {(live.status === "active" || live.status === "waiting") && (
              <span className="size-1.5 animate-pulse rounded-full bg-dutchOrange" />
            )}
            <span>{live.badge}</span>
          </span>
        ) : (
          <span
            className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${meta.badgeClass}`}
          >
            ITIL
          </span>
        )}
      </div>

      {/* Readable 14px Title + 12px Structured Summary Rows */}
      <div className="space-y-2 px-3.5 py-3">
        <div className="truncate text-sm font-semibold leading-snug text-primary">
          {data.label}
        </div>

        <div className="space-y-1">
          {rows.map((row, idx) => (
            <div
              key={`${row.label}-${idx}`}
              className="flex items-baseline justify-between gap-2 text-xs leading-snug"
            >
              <span className="shrink-0 font-medium text-muted">{row.label}:</span>
              <span className="truncate text-right font-medium text-secondary">{row.value}</span>
            </div>
          ))}
        </div>

        {live?.detail && (
          <div className="rounded-md border border-hairline bg-subtle px-2 py-1 text-[11px] font-medium text-primary">
            {live.detail}
          </div>
        )}
      </div>

      <Handle
        type="source"
        position={Position.Right}
        className="!size-3 !border-2 !border-surface !bg-dutchOrange"
      />

      {hasDenyHandle && (
        <Handle
          id="deny"
          type="source"
          position={Position.Bottom}
          title="Route On Deny / Escalation"
          className="!size-3 !border-2 !border-surface !bg-red-500"
        />
      )}
    </div>
  );
});

ItilNodeCard.displayName = "ItilNodeCard";
