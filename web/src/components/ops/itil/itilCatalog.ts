import { type Edge, MarkerType, type Node } from "@xyflow/react";

export type ItilCategory =
  | "initiation"
  | "approval"
  | "window"
  | "delivery"
  | "target"
  | "provisioning"
  | "notification"
  | "closeout";

export type AccessMode =
  | "read_only"
  | "guarded_l7"
  | "interactive"
  | "recorded_ssh"
  | "supervised_rdp";

export type SentinelMode = "observe" | "soft_freeze" | "block";

export interface TargetAssetBinding {
  asset_id: string;
  asset_name: string;
  zone: string;
  protocol: string;
  access_mode: AccessMode;
}

export interface ItilNodeData extends Record<string, unknown> {
  category: ItilCategory;
  blockType: string;
  label: string;
  description?: string;
  config: Record<string, unknown>;
  /** Populated transiently in Watch Live mode */
  liveState?: {
    status:
      | "pending"
      | "waiting"
      | "active"
      | "completed"
      | "escalated"
      | "blocked"
      | "denied"
      | "skipped";
    badge: string;
    detail: string;
    timestamp?: string | null;
    available_actions?: string[];
  };
}

export interface ItilCategoryMeta {
  id: ItilCategory;
  stepNumber: number;
  label: string;
  shortLabel: string;
  description: string;
  headerBg: string;
  borderClass: string;
  dotClass: string;
  badgeClass: string;
}

export interface ItilBlockDefinition {
  blockType: string;
  category: ItilCategory;
  label: string;
  description: string;
  hasDenyHandle?: boolean;
  defaultConfig: Record<string, unknown>;
}

export interface ItilStarterTemplate {
  id: string;
  name: string;
  shortLabel: string;
  zone: string;
  description: string;
  nodes: Node<ItilNodeData>[];
  edges: Edge[];
}

export const ITIL_CATEGORIES: readonly ItilCategoryMeta[] = [
  {
    id: "initiation",
    stepNumber: 1,
    label: "1. Initiation & Intake",
    shortLabel: "Initiation",
    description: "How a maintenance access request starts",
    headerBg: "bg-sky-500/15",
    borderClass: "border-sky-500/55",
    dotClass: "bg-sky-500",
    badgeClass: "bg-sky-500/15 text-sky-600 dark:text-sky-400",
  },
  {
    id: "approval",
    stepNumber: 2,
    label: "2. Authorization & Routing",
    shortLabel: "Approvals",
    description: "Approval groups, 4-eyes, escalation & criticality",
    headerBg: "bg-amber-500/15",
    borderClass: "border-amber-500/60",
    dotClass: "bg-amber-500",
    badgeClass: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  },
  {
    id: "window",
    stepNumber: 3,
    label: "3. Access Window & TTL",
    shortLabel: "Window",
    description: "Duration cap & soft-freeze safety",
    headerBg: "bg-emerald-500/15",
    borderClass: "border-emerald-500/55",
    dotClass: "bg-emerald-500",
    badgeClass: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  },
  {
    id: "delivery",
    stepNumber: 4,
    label: "4. Credential & Pass Delivery",
    shortLabel: "Delivery",
    description: "Email, SMS, 6-digit PIN, Portal link & ChatOps",
    headerBg: "bg-indigo-500/15",
    borderClass: "border-indigo-500/55",
    dotClass: "bg-indigo-500",
    badgeClass: "bg-indigo-500/15 text-indigo-600 dark:text-indigo-400",
  },
  {
    id: "target",
    stepNumber: 5,
    label: "5. Target Assets & Protocol",
    shortLabel: "Assets",
    description: "One or multiple PLCs/HMIs with per-device access mode",
    headerBg: "bg-rose-500/15",
    borderClass: "border-rose-500/55",
    dotClass: "bg-rose-500",
    badgeClass: "bg-rose-500/15 text-rose-600 dark:text-rose-400",
  },
  {
    id: "provisioning",
    stepNumber: 6,
    label: "6. Provisioning & Guardrails",
    shortLabel: "Guardrails",
    description: "6-Gate readiness check & Layer-7 Sentinel mode",
    headerBg: "bg-violet-500/15",
    borderClass: "border-violet-500/55",
    dotClass: "bg-violet-500",
    badgeClass: "bg-violet-500/15 text-violet-600 dark:text-violet-400",
  },
  {
    id: "notification",
    stepNumber: 7,
    label: "7. Notifications & SIEM",
    shortLabel: "Notify",
    description: "Email, Slack/Teams, Ops banner & Malcolm Syslog",
    headerBg: "bg-cyan-500/15",
    borderClass: "border-cyan-500/55",
    dotClass: "bg-cyan-500",
    badgeClass: "bg-cyan-500/15 text-cyan-600 dark:text-cyan-400",
  },
  {
    id: "closeout",
    stepNumber: 8,
    label: "8. Close-Out & Audit Seal",
    shortLabel: "Close-Out",
    description: "Auto-kill, rotate creds, close ticket & Merkle seal",
    headerBg: "bg-teal-500/15",
    borderClass: "border-teal-500/55",
    dotClass: "bg-teal-500",
    badgeClass: "bg-teal-500/15 text-teal-600 dark:text-teal-400",
  },
];

export const CATEGORY_META_MAP: Record<ItilCategory, ItilCategoryMeta> = Object.fromEntries(
  ITIL_CATEGORIES.map((c) => [c.id, c])
) as Record<ItilCategory, ItilCategoryMeta>;

export const APPROVAL_GROUP_OPTIONS = [
  { id: "ot-lead", label: "OT Lead (Stage 1)" },
  { id: "facility-manager", label: "Facility Manager" },
  { id: "ot-security", label: "OT Security / Escalation" },
] as const;

export const ACCESS_MODE_OPTIONS: ReadonlyArray<{ id: AccessMode; label: string; shortLabel: string }> = [
  { id: "read_only", label: "Read-Only (Safe Observe)", shortLabel: "Read-Only" },
  { id: "guarded_l7", label: "Guarded L7 (Modbus/DNP3)", shortLabel: "Guarded L7" },
  { id: "interactive", label: "Interactive Supervised", shortLabel: "Interactive" },
  { id: "recorded_ssh", label: "Recorded SSH / PTY", shortLabel: "SSH Recorded" },
  { id: "supervised_rdp", label: "Supervised HTML5 RDP", shortLabel: "RDP Supervised" },
];

export const ITIL_BLOCK_CATALOG: readonly ItilBlockDefinition[] = [
  // 1. Initiation
  {
    blockType: "intake_work_order",
    category: "initiation",
    label: "Work-Order Trigger (WO-...)",
    description: "Requires verified open maintenance ticket + MFA step-up",
    defaultConfig: { channel: "work_order", require_ticket: true, require_mfa: true, break_glass: false },
  },
  {
    blockType: "intake_vendor_portal",
    category: "initiation",
    label: "Vendor Portal Request",
    description: "External supplier maintenance intake bound to work ticket",
    defaultConfig: { channel: "vendor_portal", require_ticket: true, require_mfa: true, break_glass: false },
  },
  {
    blockType: "intake_operator",
    category: "initiation",
    label: "Operator / Dispatcher Intake",
    description: "Internal engineer or dispatcher opens access request",
    defaultConfig: { channel: "operator", require_ticket: false, require_mfa: true, break_glass: false },
  },
  {
    blockType: "intake_break_glass",
    category: "initiation",
    label: "Emergency Break-Glass",
    description: "Fault bypass for ticket with mandatory credential rotation",
    defaultConfig: { channel: "break_glass", require_ticket: false, require_mfa: true, break_glass: true },
  },

  // 2. Authorization & Routing
  {
    blockType: "approval_group_gate",
    category: "approval",
    label: "Approval Group Gate",
    description: "Route sign-off to a specific OT approval group",
    hasDenyHandle: true,
    defaultConfig: {
      approval_groups: ["ot-lead"],
      quorum: 1,
      stage_order: 1,
      escalation_minutes: 0,
      escalation_group: "",
    },
  },
  {
    blockType: "approval_4eyes",
    category: "approval",
    label: "4-Eyes Dual Approver Quorum",
    description: "Two distinct approvers must independently approve",
    hasDenyHandle: true,
    defaultConfig: {
      approval_groups: ["facility-manager", "ot-lead"],
      quorum: 2,
      stage_order: 1,
      escalation_minutes: 15,
      escalation_group: "ot-security",
    },
  },
  {
    blockType: "approval_sequential",
    category: "approval",
    label: "Sequential Stage 2 Approver",
    description: "Second-tier sign-off after Stage 1 passes",
    hasDenyHandle: true,
    defaultConfig: {
      approval_groups: ["facility-manager"],
      quorum: 1,
      stage_order: 2,
      escalation_minutes: 15,
      escalation_group: "ot-security",
    },
  },
  {
    blockType: "approval_escalation",
    category: "approval",
    label: "Pending Escalation Timer",
    description: "Auto-escalate overdue pending approval to fallback group",
    defaultConfig: { escalation_minutes: 15, escalation_group: "ot-security" },
  },
  {
    blockType: "condition_criticality",
    category: "approval",
    label: "Criticality Condition (>= X)",
    description: "Only require downstream approval when asset criticality >= threshold",
    hasDenyHandle: true,
    defaultConfig: { min_criticality: 80 },
  },

  // 3. Access Window & Duration
  {
    blockType: "window_fixed_ttl",
    category: "window",
    label: "Fixed Timed Lease",
    description: "Enforce exact auto-expiring maintenance duration",
    defaultConfig: {
      default_ttl_minutes: 30,
      max_ttl_minutes: 30,
      allow_requester_choice: false,
      soft_freeze_on_anomaly: true,
    },
  },
  {
    blockType: "window_selectable_ttl",
    category: "window",
    label: "Selectable Window (Max Cap)",
    description: "Requester picks duration up to a hard safety ceiling",
    defaultConfig: {
      default_ttl_minutes: 45,
      max_ttl_minutes: 120,
      allow_requester_choice: true,
      soft_freeze_on_anomaly: true,
    },
  },
  {
    blockType: "window_soft_freeze",
    category: "window",
    label: "Soft-Freeze Safety Window",
    description: "Pause input safely on anomaly without dropping PLC link",
    defaultConfig: {
      default_ttl_minutes: 60,
      max_ttl_minutes: 180,
      allow_requester_choice: true,
      soft_freeze_on_anomaly: true,
    },
  },

  // 4. Credential & Pass Delivery
  {
    blockType: "delivery_email_pin",
    category: "delivery",
    label: "Email Invite + 6-Digit PIN",
    description: "Dispatch portal invite via Email bus + out-of-band PIN",
    defaultConfig: {
      channels: ["email", "portal_link"],
      require_pin: true,
      embed_pin_in_email: false,
      recipient_source: "vendor_email",
      sms_webhook_url: "",
    },
  },
  {
    blockType: "delivery_sms_code",
    category: "delivery",
    label: "SMS / Text Code Delivery",
    description: "Send 6-digit PIN via SMS webhook (captured in Outbox offline)",
    defaultConfig: {
      channels: ["sms", "portal_link"],
      require_pin: true,
      embed_pin_in_email: false,
      recipient_source: "vendor_email",
      sms_webhook_url: "",
    },
  },
  {
    blockType: "delivery_portal_link",
    category: "delivery",
    label: "Single-Use Portal Link (/share/)",
    description: "Zero-VPN browser portal with bundled equipment switcher",
    defaultConfig: {
      channels: ["portal_link"],
      require_pin: true,
      embed_pin_in_email: false,
      recipient_source: "vendor_email",
      sms_webhook_url: "",
    },
  },
  {
    blockType: "delivery_ephemeral_token",
    category: "delivery",
    label: "Ephemeral Access Token",
    description: "Short-lived single-use access token for break-glass/CLI",
    defaultConfig: {
      channels: ["ephemeral_token", "portal_link"],
      require_pin: true,
      embed_pin_in_email: false,
      recipient_source: "requester",
      sms_webhook_url: "",
    },
  },
  {
    blockType: "delivery_chatops",
    category: "delivery",
    label: "ChatOps Slack / Teams DM",
    description: "Deliver access card to configured Slack or Teams channel",
    defaultConfig: {
      channels: ["chatops", "portal_link"],
      require_pin: true,
      embed_pin_in_email: false,
      recipient_source: "vendor_email",
      sms_webhook_url: "",
    },
  },

  // 5. Target Assets & Protocol Scope
  {
    blockType: "target_asset_group",
    category: "target",
    label: "Target Equipment Bundle",
    description: "Attach 1 or more PLCs/HMIs with per-device protocol & mode",
    defaultConfig: { targets: [] },
  },

  // 6. Provisioning Confirmation & Guardrails
  {
    blockType: "prov_6gate_check",
    category: "provisioning",
    label: "6-Gate Readiness Precheck",
    description: "Verify policy, vault, reachability & proxy before opening",
    defaultConfig: {
      run_6gate_precheck: true,
      fail_closed_on_gate_error: false,
      sentinel_mode: "soft_freeze",
      require_live_monitor: false,
    },
  },
  {
    blockType: "prov_sentinel_guard",
    category: "provisioning",
    label: "Layer-7 OT & AI Sentinel",
    description: "Inspect Modbus/DNP3/SSH live (Observe / Soft-Freeze / Block)",
    defaultConfig: {
      run_6gate_precheck: false,
      fail_closed_on_gate_error: false,
      sentinel_mode: "soft_freeze",
      require_live_monitor: true,
    },
  },
  {
    blockType: "prov_live_watch",
    category: "provisioning",
    label: "Live Operator Co-Pilot Watch",
    description: "Stream live vendor commands & HMI actions to Ops Monitor",
    defaultConfig: {
      run_6gate_precheck: false,
      fail_closed_on_gate_error: false,
      sentinel_mode: "soft_freeze",
      require_live_monitor: true,
    },
  },

  // 7. Notifications & SIEM
  {
    blockType: "notify_email",
    category: "notification",
    label: "Email Notification",
    description: "Notify facility leads on requested, approved, or closed",
    defaultConfig: { channel: "email", target: "ops@facility.local", events: ["requested", "approved", "closed"] },
  },
  {
    blockType: "notify_chatops",
    category: "notification",
    label: "Slack / Teams Alert",
    description: "Post signed approval & status cards to ChatOps channel",
    defaultConfig: { channel: "slack_teams", target: "#ot-approvals", events: ["requested", "approved", "denied"] },
  },
  {
    blockType: "notify_ops_alert",
    category: "notification",
    label: "On-Screen Ops Alert",
    description: "Surface real-time banner in Operations Monitor",
    defaultConfig: { channel: "ops_banner", target: "Operations Monitor", events: ["opened", "blocked", "escalated"] },
  },
  {
    blockType: "notify_siem_malcolm",
    category: "notification",
    label: "Malcolm / SIEM Syslog",
    description: "Forward RFC-5424 structured audit event to Malcolm SIEM",
    defaultConfig: { channel: "siem_syslog", target: "malcolm-syslog:5514", events: ["denied", "blocked", "closed"] },
  },

  // 8. Close-Out & Audit
  {
    blockType: "closeout_auto_kill",
    category: "closeout",
    label: "Auto-Close & Kill Session",
    description: "Terminate active session cleanly on expiry or manual close",
    defaultConfig: {
      terminate_on_expiry: true,
      rotate_credentials: false,
      auto_close_ticket: false,
      seal_merkle_audit: true,
    },
  },
  {
    blockType: "closeout_rotate_creds",
    category: "closeout",
    label: "Auto-Rotate Target Creds",
    description: "Rotate target password/key immediately after vendor exits",
    defaultConfig: {
      terminate_on_expiry: true,
      rotate_credentials: true,
      auto_close_ticket: false,
      seal_merkle_audit: true,
    },
  },
  {
    blockType: "closeout_close_ticket",
    category: "closeout",
    label: "Auto-Close Work Order",
    description: "Close linked WO-... ticket with audit summary on exit",
    defaultConfig: {
      terminate_on_expiry: true,
      rotate_credentials: false,
      auto_close_ticket: true,
      seal_merkle_audit: true,
    },
  },
  {
    blockType: "closeout_audit_seal",
    category: "closeout",
    label: "Seal Compliance Evidence",
    description: "Append tamper-proof Merkle audit hash for NERC/IEC 62443",
    defaultConfig: {
      terminate_on_expiry: true,
      rotate_credentials: true,
      auto_close_ticket: true,
      seal_merkle_audit: true,
    },
  },
];

export function getBlockDefinition(blockType: string): ItilBlockDefinition | undefined {
  return ITIL_BLOCK_CATALOG.find((b) => b.blockType === blockType);
}

export function summarizeItilNode(data: ItilNodeData): Array<{ label: string; value: string }> {
  const cfg = data.config ?? {};
  switch (data.category) {
    case "initiation":
      return [
        { label: "Channel", value: String(cfg.channel ?? "operator").replace("_", " ") },
        {
          label: "Controls",
          value: [
            cfg.require_ticket ? "Ticket Req" : "Ticket Opt",
            cfg.require_mfa ? "MFA" : "No MFA",
            cfg.break_glass ? "Break-Glass" : null,
          ]
            .filter(Boolean)
            .join(" · "),
        },
      ];
    case "approval": {
      if (data.blockType === "condition_criticality") {
        return [{ label: "Rule", value: `If criticality >= ${Number(cfg.min_criticality ?? 80)}` }];
      }
      if (data.blockType === "approval_escalation") {
        return [
          { label: "After", value: `${Number(cfg.escalation_minutes ?? 15)} min` },
          { label: "Escalate To", value: String(cfg.escalation_group || "ot-security") },
        ];
      }
      const groups = Array.isArray(cfg.approval_groups) ? (cfg.approval_groups as string[]) : [];
      const rows: Array<{ label: string; value: string }> = [
        { label: "Groups", value: groups.length > 0 ? groups.join(", ") : "Any Approver" },
        { label: "Quorum", value: `${Number(cfg.quorum ?? 1)} distinct sign-off(s)` },
      ];
      if (Number(cfg.escalation_minutes ?? 0) > 0) {
        rows.push({
          label: "Escalate",
          value: `${Number(cfg.escalation_minutes)}m -> ${String(cfg.escalation_group || "ot-security")}`,
        });
      }
      return rows;
    }
    case "window":
      return [
        {
          label: "Duration",
          value: cfg.allow_requester_choice
            ? `${Number(cfg.default_ttl_minutes ?? 45)}m (max ${Number(cfg.max_ttl_minutes ?? 120)}m)`
            : `Fixed ${Number(cfg.default_ttl_minutes ?? 30)}m`,
        },
        { label: "Soft-Freeze", value: cfg.soft_freeze_on_anomaly !== false ? "Enabled" : "Disabled" },
      ];
    case "delivery": {
      const channels = Array.isArray(cfg.channels) ? (cfg.channels as string[]) : ["portal_link"];
      return [
        { label: "Channels", value: channels.map((c) => c.replace("_", " ")).join(" + ") },
        {
          label: "PIN",
          value: cfg.require_pin !== false ? "6-digit PIN (out-of-band)" : "No PIN",
        },
      ];
    }
    case "target": {
      const targets = Array.isArray(cfg.targets) ? (cfg.targets as TargetAssetBinding[]) : [];
      if (targets.length === 0) {
        return [{ label: "Equipment", value: "Drag OT assets onto this card" }];
      }
      return targets.slice(0, 3).map((t) => ({
        label: t.access_mode.replace("_", " "),
        value: t.asset_name || t.asset_id,
      }));
    }
    case "provisioning":
      return [
        {
          label: "6-Gate Check",
          value: cfg.run_6gate_precheck
            ? cfg.fail_closed_on_gate_error
              ? "Required (Fail-Closed)"
              : "Verify & Log"
            : "Skipped",
        },
        { label: "Sentinel", value: String(cfg.sentinel_mode ?? "soft_freeze").replace("_", "-") },
      ];
    case "notification": {
      const events = Array.isArray(cfg.events) ? (cfg.events as string[]) : [];
      return [
        { label: "Target", value: String(cfg.target || cfg.channel || "Ops") },
        { label: "On", value: events.slice(0, 3).join(", ") || "all" },
      ];
    }
    case "closeout":
      return [
        {
          label: "Actions",
          value: [
            cfg.rotate_credentials ? "Rotate Creds" : null,
            cfg.auto_close_ticket ? "Close Ticket" : null,
            cfg.seal_merkle_audit !== false ? "Merkle Seal" : null,
          ]
            .filter(Boolean)
            .join(" · ") || "Close Session",
        },
      ];
  }
}

export function buildItilEdge(params: {
  id: string;
  source: string;
  target: string;
  label?: string;
  sourceHandle?: string;
  status?: "default" | "completed" | "active" | "denied";
}): Edge {
  const isDeny = params.sourceHandle === "deny";
  const stroke =
    params.status === "completed"
      ? "#10B981"
      : params.status === "active"
        ? "#E05A10"
        : params.status === "denied" || isDeny
          ? "#EF4444"
          : "#94A3B8";
  return {
    id: params.id,
    source: params.source,
    target: params.target,
    sourceHandle: params.sourceHandle,
    type: "smoothstep",
    label: params.label,
    animated: params.status === "active" || (!params.status && !isDeny),
    markerEnd: {
      type: MarkerType.ArrowClosed,
      width: 18,
      height: 18,
      color: stroke,
    },
    style: {
      stroke,
      strokeWidth: params.status === "active" || params.status === "completed" ? 2.5 : 1.75,
      strokeDasharray: isDeny ? "5 4" : undefined,
    },
    labelStyle: {
      fill: "var(--text-primary)",
      fontSize: 11,
      fontWeight: 600,
    },
    labelBgPadding: [8, 4],
    labelBgBorderRadius: 6,
    labelBgStyle: {
      fill: "var(--bg-surface)",
      fillOpacity: 0.96,
      stroke: "var(--border-hairline)",
      strokeWidth: 1,
    },
  };
}

export const ITIL_STARTER_TEMPLATES: readonly ItilStarterTemplate[] = [
  {
    id: "wf-itil-plc-2stage",
    name: "PLC Vendor Maintenance (Full ITIL 2-Stage)",
    shortLabel: "PLC 2-Stage ITIL",
    zone: "ot-energy-ems",
    description:
      "Work-order intake -> Stage 1 OT Lead -> Stage 2 Facility Manager -> Email+PIN -> Bundled HMI+PLC -> 6-Gate -> Auto-Rotate & Ticket Close.",
    nodes: [
      {
        id: "t1-intake",
        type: "itilNode",
        position: { x: 0, y: 0 },
        data: {
          category: "initiation",
          blockType: "intake_work_order",
          label: "Work-Order Trigger (WO-...)",
          config: { channel: "work_order", require_ticket: true, require_mfa: true, break_glass: false },
        },
      },
      {
        id: "t1-stage1",
        type: "itilNode",
        position: { x: 400, y: 0 },
        data: {
          category: "approval",
          blockType: "approval_group_gate",
          label: "Stage 1: OT Lead (Priya)",
          config: {
            approval_groups: ["ot-lead"],
            quorum: 1,
            stage_order: 1,
            escalation_minutes: 15,
            escalation_group: "ot-security",
          },
        },
      },
      {
        id: "t1-stage2",
        type: "itilNode",
        position: { x: 800, y: 0 },
        data: {
          category: "approval",
          blockType: "approval_sequential",
          label: "Stage 2: Facility Mgr (Elena)",
          config: {
            approval_groups: ["facility-manager"],
            quorum: 1,
            stage_order: 2,
            escalation_minutes: 15,
            escalation_group: "ot-security",
          },
        },
      },
      {
        id: "t1-window",
        type: "itilNode",
        position: { x: 1200, y: 0 },
        data: {
          category: "window",
          blockType: "window_selectable_ttl",
          label: "45m Selectable Window",
          config: {
            default_ttl_minutes: 45,
            max_ttl_minutes: 120,
            allow_requester_choice: true,
            soft_freeze_on_anomaly: true,
          },
        },
      },
      {
        id: "t1-delivery",
        type: "itilNode",
        position: { x: 1600, y: 0 },
        data: {
          category: "delivery",
          blockType: "delivery_email_pin",
          label: "Email + SMS + 6-Digit PIN",
          config: {
            channels: ["email", "sms", "portal_link"],
            require_pin: true,
            embed_pin_in_email: false,
            recipient_source: "vendor_email",
            sms_webhook_url: "",
          },
        },
      },
      {
        id: "t1-targets",
        type: "itilNode",
        position: { x: 2000, y: 0 },
        data: {
          category: "target",
          blockType: "target_asset_group",
          label: "Substation Maintenance Bundle",
          config: {
            targets: [
              {
                asset_id: "ast:energy-ems-hmi",
                asset_name: "Energy Substation EMS HMI (Level 2)",
                zone: "ot-energy-ems",
                protocol: "HTTPS",
                access_mode: "read_only",
              },
              {
                asset_id: "ast:energy-feeder-plc",
                asset_name: "Substation Feeder RTU / PLC",
                zone: "ot-energy-ems",
                protocol: "Modbus/TCP",
                access_mode: "guarded_l7",
              },
            ],
          },
        },
      },
      {
        id: "t1-prov",
        type: "itilNode",
        position: { x: 2400, y: 0 },
        data: {
          category: "provisioning",
          blockType: "prov_6gate_check",
          label: "6-Gate Check + Soft-Freeze",
          config: {
            run_6gate_precheck: true,
            fail_closed_on_gate_error: false,
            sentinel_mode: "soft_freeze",
            require_live_monitor: true,
          },
        },
      },
      {
        id: "t1-notify",
        type: "itilNode",
        position: { x: 400, y: 240 },
        data: {
          category: "notification",
          blockType: "notify_siem_malcolm",
          label: "SIEM & Ops Deny Alert",
          config: {
            channel: "siem_syslog",
            target: "malcolm-syslog:5514",
            events: ["denied", "escalated", "closed"],
          },
        },
      },
      {
        id: "t1-closeout",
        type: "itilNode",
        position: { x: 2800, y: 0 },
        data: {
          category: "closeout",
          blockType: "closeout_audit_seal",
          label: "Rotate, Close Ticket & Seal",
          config: {
            terminate_on_expiry: true,
            rotate_credentials: true,
            auto_close_ticket: true,
            seal_merkle_audit: true,
          },
        },
      },
    ],
    edges: [
      buildItilEdge({ id: "t1-e1", source: "t1-intake", target: "t1-stage1", label: "WO Verified" }),
      buildItilEdge({ id: "t1-e2", source: "t1-stage1", target: "t1-stage2", label: "Stage 1 OK" }),
      buildItilEdge({ id: "t1-e3", source: "t1-stage2", target: "t1-window", label: "2/2 Approved" }),
      buildItilEdge({ id: "t1-e4", source: "t1-window", target: "t1-delivery", label: "45m Cap" }),
      buildItilEdge({ id: "t1-e5", source: "t1-delivery", target: "t1-targets", label: "Bundled PIN" }),
      buildItilEdge({ id: "t1-e6", source: "t1-targets", target: "t1-prov", label: "2 Devices" }),
      buildItilEdge({ id: "t1-e7", source: "t1-prov", target: "t1-closeout", label: "On Exit" }),
      buildItilEdge({
        id: "t1-edeny",
        source: "t1-stage1",
        target: "t1-notify",
        sourceHandle: "deny",
        label: "On Deny",
      }),
    ],
  },
  {
    id: "wf-itil-readonly-diag",
    name: "Substation Read-Only Diagnostic (Fast 1-Approver)",
    shortLabel: "Fast Read-Only",
    zone: "ot-energy-ems",
    description: "Fast single-approver read-only HMI diagnostic with portal link + audit seal.",
    nodes: [
      {
        id: "t2-intake",
        type: "itilNode",
        position: { x: 0, y: 0 },
        data: {
          category: "initiation",
          blockType: "intake_operator",
          label: "Operator Diagnostic Intake",
          config: { channel: "operator", require_ticket: true, require_mfa: true, break_glass: false },
        },
      },
      {
        id: "t2-approve",
        type: "itilNode",
        position: { x: 400, y: 0 },
        data: {
          category: "approval",
          blockType: "approval_group_gate",
          label: "Facility Manager Approval",
          config: { approval_groups: ["facility-manager"], quorum: 1, stage_order: 1 },
        },
      },
      {
        id: "t2-window",
        type: "itilNode",
        position: { x: 800, y: 0 },
        data: {
          category: "window",
          blockType: "window_fixed_ttl",
          label: "30m Fixed Lease",
          config: { default_ttl_minutes: 30, max_ttl_minutes: 30, allow_requester_choice: false, soft_freeze_on_anomaly: true },
        },
      },
      {
        id: "t2-delivery",
        type: "itilNode",
        position: { x: 1200, y: 0 },
        data: {
          category: "delivery",
          blockType: "delivery_portal_link",
          label: "Portal Link + PIN",
          config: { channels: ["portal_link"], require_pin: true, recipient_source: "vendor_email" },
        },
      },
      {
        id: "t2-targets",
        type: "itilNode",
        position: { x: 1600, y: 0 },
        data: {
          category: "target",
          blockType: "target_asset_group",
          label: "Substation EMS HMI (RO)",
          config: {
            targets: [
              {
                asset_id: "ast:energy-ems-hmi",
                asset_name: "Energy Substation EMS HMI (Level 2)",
                zone: "ot-energy-ems",
                protocol: "HTTPS",
                access_mode: "read_only",
              },
            ],
          },
        },
      },
      {
        id: "t2-closeout",
        type: "itilNode",
        position: { x: 2000, y: 0 },
        data: {
          category: "closeout",
          blockType: "closeout_audit_seal",
          label: "Seal Audit Proof",
          config: { terminate_on_expiry: true, rotate_credentials: false, auto_close_ticket: true, seal_merkle_audit: true },
        },
      },
    ],
    edges: [
      buildItilEdge({ id: "t2-e1", source: "t2-intake", target: "t2-approve" }),
      buildItilEdge({ id: "t2-e2", source: "t2-approve", target: "t2-window" }),
      buildItilEdge({ id: "t2-e3", source: "t2-window", target: "t2-delivery" }),
      buildItilEdge({ id: "t2-e4", source: "t2-delivery", target: "t2-targets" }),
      buildItilEdge({ id: "t2-e5", source: "t2-targets", target: "t2-closeout" }),
    ],
  },
  {
    id: "wf-itil-break-glass",
    name: "Emergency Break-Glass Fault Response",
    shortLabel: "Break-Glass",
    zone: "*",
    description: "Rapid 15m emergency fault response with criticality guard, SIEM alert & mandatory rotation.",
    nodes: [
      {
        id: "t3-intake",
        type: "itilNode",
        position: { x: 0, y: 0 },
        data: {
          category: "initiation",
          blockType: "intake_break_glass",
          label: "Emergency Break-Glass",
          config: { channel: "break_glass", require_ticket: false, require_mfa: true, break_glass: true },
        },
      },
      {
        id: "t3-cond",
        type: "itilNode",
        position: { x: 400, y: 0 },
        data: {
          category: "approval",
          blockType: "condition_criticality",
          label: "Criticality >= 80 Check",
          config: { min_criticality: 80 },
        },
      },
      {
        id: "t3-approve",
        type: "itilNode",
        position: { x: 800, y: 0 },
        data: {
          category: "approval",
          blockType: "approval_group_gate",
          label: "On-Call Approver (10m Esc)",
          config: {
            approval_groups: ["facility-manager", "ot-lead"],
            quorum: 1,
            stage_order: 1,
            escalation_minutes: 10,
            escalation_group: "ot-security",
          },
        },
      },
      {
        id: "t3-window",
        type: "itilNode",
        position: { x: 1200, y: 0 },
        data: {
          category: "window",
          blockType: "window_fixed_ttl",
          label: "15m Emergency Cap",
          config: { default_ttl_minutes: 15, max_ttl_minutes: 15, allow_requester_choice: false, soft_freeze_on_anomaly: true },
        },
      },
      {
        id: "t3-delivery",
        type: "itilNode",
        position: { x: 1600, y: 0 },
        data: {
          category: "delivery",
          blockType: "delivery_ephemeral_token",
          label: "Ephemeral Token + Portal",
          config: { channels: ["ephemeral_token", "portal_link"], require_pin: true, recipient_source: "requester" },
        },
      },
      {
        id: "t3-closeout",
        type: "itilNode",
        position: { x: 2000, y: 0 },
        data: {
          category: "closeout",
          blockType: "closeout_rotate_creds",
          label: "Mandatory Rotate & Seal",
          config: { terminate_on_expiry: true, rotate_credentials: true, auto_close_ticket: false, seal_merkle_audit: true },
        },
      },
    ],
    edges: [
      buildItilEdge({ id: "t3-e1", source: "t3-intake", target: "t3-cond" }),
      buildItilEdge({ id: "t3-e2", source: "t3-cond", target: "t3-approve" }),
      buildItilEdge({ id: "t3-e3", source: "t3-approve", target: "t3-window" }),
      buildItilEdge({ id: "t3-e4", source: "t3-window", target: "t3-delivery" }),
      buildItilEdge({ id: "t3-e5", source: "t3-delivery", target: "t3-closeout" }),
    ],
  },
  {
    id: "wf-itil-turnaround",
    name: "Multi-Asset Plant Turnaround Bundle",
    shortLabel: "Multi-Asset Plant",
    zone: "*",
    description: "Scheduled multi-device maintenance bundle with 4-eyes approval, ChatOps & 120m window.",
    nodes: [
      {
        id: "t4-intake",
        type: "itilNode",
        position: { x: 0, y: 0 },
        data: {
          category: "initiation",
          blockType: "intake_vendor_portal",
          label: "Vendor Turnaround Intake",
          config: { channel: "vendor_portal", require_ticket: true, require_mfa: true, break_glass: false },
        },
      },
      {
        id: "t4-approve",
        type: "itilNode",
        position: { x: 400, y: 0 },
        data: {
          category: "approval",
          blockType: "approval_4eyes",
          label: "4-Eyes Dual Approver",
          config: { approval_groups: [], quorum: 2, stage_order: 1, escalation_minutes: 30, escalation_group: "ot-security" },
        },
      },
      {
        id: "t4-window",
        type: "itilNode",
        position: { x: 800, y: 0 },
        data: {
          category: "window",
          blockType: "window_selectable_ttl",
          label: "120m Turnaround Window",
          config: { default_ttl_minutes: 120, max_ttl_minutes: 240, allow_requester_choice: true, soft_freeze_on_anomaly: true },
        },
      },
      {
        id: "t4-delivery",
        type: "itilNode",
        position: { x: 1200, y: 0 },
        data: {
          category: "delivery",
          blockType: "delivery_chatops",
          label: "Email + ChatOps + Portal",
          config: { channels: ["email", "chatops", "portal_link"], require_pin: true, recipient_source: "vendor_email" },
        },
      },
      {
        id: "t4-targets",
        type: "itilNode",
        position: { x: 1600, y: 0 },
        data: {
          category: "target",
          blockType: "target_asset_group",
          label: "Plant 3-Asset Bundle",
          config: {
            targets: [
              {
                asset_id: "ast:water-scada-hmi",
                asset_name: "Municipal Water SCADA HMI",
                zone: "ot-water-wtp",
                protocol: "HTTPS",
                access_mode: "read_only",
              },
              {
                asset_id: "ast:energy-ems-hmi",
                asset_name: "Energy Substation EMS HMI (Level 2)",
                zone: "ot-energy-ems",
                protocol: "HTTPS",
                access_mode: "read_only",
              },
            ],
          },
        },
      },
      {
        id: "t4-prov",
        type: "itilNode",
        position: { x: 2000, y: 0 },
        data: {
          category: "provisioning",
          blockType: "prov_sentinel_guard",
          label: "L7 Sentinel Guard",
          config: { run_6gate_precheck: true, fail_closed_on_gate_error: false, sentinel_mode: "soft_freeze", require_live_monitor: true },
        },
      },
      {
        id: "t4-closeout",
        type: "itilNode",
        position: { x: 2400, y: 0 },
        data: {
          category: "closeout",
          blockType: "closeout_audit_seal",
          label: "Rotate, Close & Seal",
          config: { terminate_on_expiry: true, rotate_credentials: true, auto_close_ticket: true, seal_merkle_audit: true },
        },
      },
    ],
    edges: [
      buildItilEdge({ id: "t4-e1", source: "t4-intake", target: "t4-approve" }),
      buildItilEdge({ id: "t4-e2", source: "t4-approve", target: "t4-window" }),
      buildItilEdge({ id: "t4-e3", source: "t4-window", target: "t4-delivery" }),
      buildItilEdge({ id: "t4-e4", source: "t4-delivery", target: "t4-targets" }),
      buildItilEdge({ id: "t4-e5", source: "t4-targets", target: "t4-prov" }),
      buildItilEdge({ id: "t4-e6", source: "t4-prov", target: "t4-closeout" }),
    ],
  },
];
