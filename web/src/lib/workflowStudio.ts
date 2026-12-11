import type { WorkflowDefinition } from "@/lib/api";

export type WorkflowStageId = "entry" | "approvals" | "session" | "exit";

export interface FourStageWorkflowDraft {
  id: string;
  name: string;
  zone: string;
  require_ticket: boolean;
  require_mfa_step_up: boolean;
  require_dual_approval: boolean;
  chatops_channel: string;
  ttl_minutes: number;
  break_glass_auto_rotate: boolean;
}

export interface WorkflowTemplatePreset {
  key: string;
  label: string;
  badge: string;
  summary: string;
  draft: Omit<FourStageWorkflowDraft, "id">;
}

export interface DryRunSimulationStep {
  stage: WorkflowStageId;
  stageNumber: 1 | 2 | 3 | 4;
  title: string;
  outcome: string;
  enforcement: "enforced" | "optional" | "automatic";
}

export const WORKFLOW_TEMPLATES: WorkflowTemplatePreset[] = [
  {
    key: "ot-4eyes",
    label: "Standard OT Maintenance (4-Eyes)",
    badge: "Recommended",
    summary: "Requires a valid work order, 2-person approval, MFA confirmation, and credential rotation on exit.",
    draft: {
      name: "OT Maintenance 4-Eyes",
      zone: "ot-scada",
      require_ticket: true,
      require_mfa_step_up: true,
      require_dual_approval: true,
      chatops_channel: "#ot-approvals",
      ttl_minutes: 60,
      break_glass_auto_rotate: true,
    },
  },
  {
    key: "emergency-breakglass",
    label: "Emergency Break-Glass",
    badge: "Urgent",
    summary: "Fast 15-minute access window for active incidents with single-approver escalation and forced rotation.",
    draft: {
      name: "Emergency Plant Recovery",
      zone: "ot-scada",
      require_ticket: true,
      require_mfa_step_up: true,
      require_dual_approval: false,
      chatops_channel: "#ot-incidents",
      ttl_minutes: 15,
      break_glass_auto_rotate: true,
    },
  },
  {
    key: "vendor-escort",
    label: "Vendor Escort Pass",
    badge: "External",
    summary: "Supervised third-party window tied to a service work order, 2-approver sign-off, and immediate exit cleanup.",
    draft: {
      name: "Supervised Vendor Pass",
      zone: "ot-scada",
      require_ticket: true,
      require_mfa_step_up: false,
      require_dual_approval: true,
      chatops_channel: "#vendor-escorts",
      ttl_minutes: 90,
      break_glass_auto_rotate: true,
    },
  },
  {
    key: "readonly-audit",
    label: "Read-Only Inspection",
    badge: "Low Risk",
    summary: "Lightweight single-sign-off inspection window with ticket tracking for compliance and telemetry reviews.",
    draft: {
      name: "Read-Only Telemetry Review",
      zone: "corp-it",
      require_ticket: false,
      require_mfa_step_up: false,
      require_dual_approval: false,
      chatops_channel: "#ops-visibility",
      ttl_minutes: 120,
      break_glass_auto_rotate: false,
    },
  },
];

/**
 * Compile a clean 4-stage workflow draft into the backend WorkflowDefinition contract.
 */
export function buildFourStageWorkflowPayload(
  draft: FourStageWorkflowDraft
): WorkflowDefinition {
  const safeId = draft.id.trim() || `wf-${Date.now()}`;
  const cleanChannel = draft.chatops_channel.trim() || "#ot-approvals";
  const safeTtl = Math.max(5, Math.min(1440, Number(draft.ttl_minutes) || 60));

  const nodes = [
    {
      id: "stage-1-entry",
      type: "stage",
      position: { x: 40, y: 80 },
      data: {
        stage: "entry",
        label: draft.require_ticket ? "Work Order + MFA Entry" : "Standard Access Entry",
        require_ticket: draft.require_ticket,
        require_mfa_step_up: draft.require_mfa_step_up,
      },
    },
    {
      id: "stage-2-approvals",
      type: "stage",
      position: { x: 300, y: 80 },
      data: {
        stage: "approvals",
        label: draft.require_dual_approval ? "Dual Approver Quorum" : "Single Approver Sign-Off",
        require_dual_approval: draft.require_dual_approval,
        chatops_channel: cleanChannel,
      },
    },
    {
      id: "stage-3-session",
      type: "stage",
      position: { x: 560, y: 80 },
      data: {
        stage: "session",
        label: `${safeTtl}m Supervised Window`,
        ttl_minutes: safeTtl,
        zone: draft.zone,
      },
    },
    {
      id: "stage-4-exit",
      type: "stage",
      position: { x: 820, y: 80 },
      data: {
        stage: "exit",
        label: draft.break_glass_auto_rotate ? "Auto-Rotate Credentials" : "Standard Close & Seal",
        break_glass_auto_rotate: draft.break_glass_auto_rotate,
      },
    },
  ];

  const edges = [
    { id: "e-entry-approvals", source: "stage-1-entry", target: "stage-2-approvals", label: "Validated" },
    { id: "e-approvals-session", source: "stage-2-approvals", target: "stage-3-session", label: "Approved" },
    { id: "e-session-exit", source: "stage-3-session", target: "stage-4-exit", label: "Closed" },
  ];

  return {
    id: safeId,
    name: draft.name.trim() || "Untitled Workflow",
    zone: draft.zone.trim() || "ot-scada",
    ttl_minutes: safeTtl,
    require_dual_approval: draft.require_dual_approval,
    require_ticket: draft.require_ticket,
    require_mfa_step_up: draft.require_mfa_step_up,
    break_glass_auto_rotate: draft.break_glass_auto_rotate,
    chatops_channel: cleanChannel,
    nodes,
    edges,
  };
}

/**
 * Convert a backend WorkflowDefinition back into an editable 4-stage draft.
 */
export function workflowToFourStageDraft(wf: WorkflowDefinition): FourStageWorkflowDraft {
  return {
    id: wf.id,
    name: wf.name,
    zone: wf.zone,
    require_ticket: wf.require_ticket ?? wf.zone.toLowerCase().includes("ot"),
    require_mfa_step_up: wf.require_mfa_step_up ?? wf.zone.toLowerCase().includes("ot"),
    require_dual_approval: wf.require_dual_approval,
    chatops_channel: wf.chatops_channel || "#ot-approvals",
    ttl_minutes: wf.ttl_minutes || 60,
    break_glass_auto_rotate: wf.break_glass_auto_rotate,
  };
}

/**
 * Produce plain-English step-by-step enforcement preview before saving a workflow.
 */
export function simulateWorkflowSteps(draft: FourStageWorkflowDraft): DryRunSimulationStep[] {
  const zoneLabel = draft.zone.toLowerCase().includes("ot") ? "OT / Plant Control" : draft.zone || "Managed Zone";
  return [
    {
      stage: "entry",
      stageNumber: 1,
      title: "1. Entry & Work Order",
      outcome: draft.require_ticket
        ? `User must link a verified open Work Order before requesting ${zoneLabel} access${draft.require_mfa_step_up ? " and complete MFA verification." : "."}`
        : `Requests can enter without an external work order${draft.require_mfa_step_up ? ", with mandatory MFA step-up verification." : "."}`,
      enforcement: draft.require_ticket || draft.require_mfa_step_up ? "enforced" : "optional",
    },
    {
      stage: "approvals",
      stageNumber: 2,
      title: "2. Approvals & Notification",
      outcome: `${draft.require_dual_approval ? "Two distinct approvers" : "One authorized approver"} must approve the request. Alerts route to ${draft.chatops_channel || "#ot-approvals"} and configured email recipients.`,
      enforcement: "enforced",
    },
    {
      stage: "session",
      stageNumber: 3,
      title: "3. Session Window & Recording",
      outcome: `Approved access stays open for ${Math.max(5, Number(draft.ttl_minutes) || 60)} minutes inside zone "${draft.zone || "ot-scada"}" with continuous command guardrails and video/cast capture.`,
      enforcement: "enforced",
    },
    {
      stage: "exit",
      stageNumber: 4,
      title: "4. Exit & Credential Rotation",
      outcome: draft.break_glass_auto_rotate
        ? "Closing or expiring the session immediately flags target credentials for rotation and seals the tamper-evident audit entry."
        : "Closing or expiring the session revokes the temporary lease and seals the tamper-evident audit entry.",
      enforcement: draft.break_glass_auto_rotate ? "automatic" : "enforced",
    },
  ];
}

export type GuardrailEngineKey =
  | "command-safety"
  | "access-requirements"
  | "network-hours"
  | "clipboard"
  | "file-transfers"
  | "scope-rules";

export const GUARDRAIL_ENGINE_LABELS: Record<
  GuardrailEngineKey,
  { title: string; subtitle: string; emptyHint: string }
> = {
  "command-safety": {
    title: "Command Safety",
    subtitle: "Block destructive commands or require live supervisor approval before they run.",
    emptyHint: "No command safety rules yet. Use a plant preset or add one above.",
  },
  "access-requirements": {
    title: "Access Requirements",
    subtitle: "Decide when zones require a work order, MFA verification, or two-person approval.",
    emptyHint: "No zone entry rules yet.",
  },
  "network-hours": {
    title: "Network & Hours",
    subtitle: "Restrict sessions to approved plant subnets and allowed maintenance hours.",
    emptyHint: "No network or maintenance window restrictions defined yet.",
  },
  clipboard: {
    title: "Clipboard Protection",
    subtitle: "Control copy and paste limits inside browser terminals and SCADA desktops.",
    emptyHint: "No clipboard protection rules defined yet.",
  },
  "file-transfers": {
    title: "File Transfers",
    subtitle: "Allow or block SFTP uploads and downloads with clear maximum file size limits.",
    emptyHint: "No file transfer limits defined yet.",
  },
  "scope-rules": {
    title: "Scope Rules",
    subtitle: "Assign which teams and asset groups can connect, request access, or approve.",
    emptyHint: "No asset scope rules defined yet.",
  },
};

export interface CommandSafetyPreset {
  id: string;
  label: string;
  name: string;
  pattern: string;
  zone: string;
  decision: "deny" | "require_approval" | "allow";
}

export const COMMAND_SAFETY_PRESETS: CommandSafetyPreset[] = [
  {
    id: "preset-block-reboot",
    label: "Block Reboot / Shutdown",
    name: "Block System Reboot or Poweroff",
    pattern: "\\b(reboot|shutdown|poweroff|halt)\\b",
    zone: "ot-scada",
    decision: "deny",
  },
  {
    id: "preset-approve-firmware",
    label: "Supervisor Approval for Firmware",
    name: "Require Approval for PLC Flash or Restart",
    pattern: "\\b(flash|firmware|plc_reset|systemctl\\s+restart)\\b",
    zone: "ot-scada",
    decision: "require_approval",
  },
  {
    id: "preset-block-rm",
    label: "Block Destructive Erase",
    name: "Block Recursive File Deletion",
    pattern: "rm\\s+-rf\\s+/",
    zone: "*",
    decision: "deny",
  },
];

export type PersonaId =
  | "controls_engineer"
  | "facility_manager"
  | "dispatcher"
  | "security_manager"
  | "tech_support"
  | "executive"
  | "auditor"
  | "vendor_preview";

export interface PersonaQuickAction {
  label: string;
  href: string;
  tone: "primary" | "secondary" | "warning";
}

export interface PersonaWorkspaceSpec {
  id: PersonaId;
  backendRole: string;
  title: string;
  badge: string;
  tagline: string;
  checklist: string[];
  quickActions: PersonaQuickAction[];
  recommendedTabs: string[];
}

export const PERSONA_WORKSPACES: PersonaWorkspaceSpec[] = [
  {
    id: "controls_engineer",
    backendRole: "Operator",
    title: "Controls Engineer",
    badge: "Field Operations",
    tagline: "Request timed maintenance windows, connect cleanly to HMIs/PLCs, and issue supervised vendor passes.",
    checklist: [
      "Open or pick an active Work Order before requesting OT access.",
      "Connect to approved systems in one click from Live Console.",
      "Share a time-boxed Vendor Airlock invite only when field supervision is active.",
    ],
    quickActions: [
      { label: "Request OT Access", href: "/requests", tone: "primary" },
      { label: "Open Live Console", href: "/workspace", tone: "secondary" },
      { label: "Invite External Vendor", href: "/workspace", tone: "warning" },
    ],
    recommendedTabs: ["overview", "workspace", "requests", "tickets", "fleet", "concierge"],
  },
  {
    id: "facility_manager",
    backendRole: "Approver",
    title: "Facility Manager",
    badge: "Plant Sign-Off",
    tagline: "Review pending maintenance windows, watch active vendor sessions live, and freeze anomalies immediately.",
    checklist: [
      "Verify ticket reason and duration before granting OT sign-off.",
      "Monitor active sessions and pause any risky command on demand.",
      "Extend legitimate maintenance windows without forcing disconnects.",
    ],
    quickActions: [
      { label: "Review Approval Queue", href: "/approvals", tone: "primary" },
      { label: "Check Work Orders", href: "/tickets", tone: "secondary" },
      { label: "Ask Concierge Crew", href: "/concierge", tone: "warning" },
    ],
    recommendedTabs: ["overview", "approvals", "requests", "tickets", "sessions", "concierge"],
  },
  {
    id: "dispatcher",
    backendRole: "Dispatcher",
    title: "Ticket Desk / Dispatcher",
    badge: "Work Orders & Vendor Escorts",
    tagline: "Coordinate work orders, validate service requests, and issue time-boxed vendor escort passes cleanly.",
    checklist: [
      "Log incoming contractor or maintenance calls as verified Work Orders.",
      "Confirm work order reference and contact email before dispatching.",
      "Close completed work orders with session summaries.",
    ],
    quickActions: [
      { label: "Open Work Order Desk", href: "/tickets", tone: "primary" },
      { label: "Issue Vendor Pass", href: "/workspace", tone: "secondary" },
      { label: "Track Access Requests", href: "/requests", tone: "warning" },
    ],
    recommendedTabs: ["overview", "tickets", "requests", "workspace", "fleet", "concierge"],
  },
  {
    id: "security_manager",
    backendRole: "Admin",
    title: "IT Security Manager",
    badge: "Policy & Identity",
    tagline: "Design 4-stage approval workflows, enforce plain-English safety guardrails, and configure mail/AI gateways.",
    checklist: [
      "Verify every OT zone requires a work order, dual approval, and exit rotation.",
      "Configure SMTP or Resend delivery for instant approval & vendor alerts.",
      "Test AI Concierge Crew on OpenRouter or local Ollama models.",
    ],
    quickActions: [
      { label: "Open Workflow Studio", href: "/workflows", tone: "primary" },
      { label: "Manage Guardrails", href: "/policies", tone: "secondary" },
      { label: "Email & System Settings", href: "/admin/settings", tone: "warning" },
    ],
    recommendedTabs: ["overview", "workflows", "policies", "admin", "approvals", "concierge"],
  },
  {
    id: "tech_support",
    backendRole: "TechSupport",
    title: "Technical Support",
    badge: "Troubleshooting & Escorts",
    tagline: "Inspect plant asset reachability, run diagnostics on blocked sessions, and coordinate ticket handoffs.",
    checklist: [
      "Confirm asset health and gateway connectivity before escalating.",
      "Review flagged command blocks and recent session transcripts.",
      "Close verified support tickets once service is restored.",
    ],
    quickActions: [
      { label: "Open Fleet Health", href: "/fleet", tone: "primary" },
      { label: "Review Session Alerts", href: "/sessions", tone: "secondary" },
      { label: "Open Work Orders", href: "/tickets", tone: "warning" },
    ],
    recommendedTabs: ["overview", "fleet", "sessions", "tickets", "gateways", "concierge"],
  },
  {
    id: "executive",
    backendRole: "Executive",
    title: "General Manager",
    badge: "Plant Readiness Overview",
    tagline: "Clear executive visibility into active contractor windows, open risk alerts, and compliance posture.",
    checklist: [
      "Monitor currently active remote sessions across plant zones.",
      "Check open emergency or high-risk work orders.",
      "Review audit readiness for plant insurance and regulatory reviews.",
    ],
    quickActions: [
      { label: "View Audit Evidence", href: "/audits", tone: "primary" },
      { label: "Inspect Session History", href: "/sessions", tone: "secondary" },
      { label: "Open Work Orders", href: "/tickets", tone: "warning" },
    ],
    recommendedTabs: ["overview", "sessions", "audits", "tickets", "concierge"],
  },
  {
    id: "auditor",
    backendRole: "Auditor",
    title: "Auditor",
    badge: "Read-Only Evidence",
    tagline: "Verify tamper-evident approval trails, export session transcripts, and prove dual-control compliance.",
    checklist: [
      "Search recorded terminal and HMI sessions by operator, command, or ticket.",
      "Verify continuous integrity across approval and exit events.",
      "Export compliance packages for external assessors.",
    ],
    quickActions: [
      { label: "Verify Audit Trail", href: "/audits", tone: "primary" },
      { label: "Search Recorded Sessions", href: "/sessions", tone: "secondary" },
      { label: "Inspect Guardrails", href: "/policies", tone: "warning" },
    ],
    recommendedTabs: ["overview", "audits", "sessions", "policies", "concierge"],
  },
  {
    id: "vendor_preview",
    backendRole: "VendorGuest",
    title: "Vendor Airlock Preview",
    badge: "Isolated Guest Experience",
    tagline: "Preview exactly what an invited OEM vendor sees: zero menus, single target, countdown timer, and safety rules.",
    checklist: [
      "Vendors never see internal dashboards, directories, or other assets.",
      "Every command and screen is recorded and revocable in one click.",
      "Sessions terminate cleanly when the countdown reaches zero.",
    ],
    quickActions: [
      { label: "Create Vendor Invite", href: "/workspace", tone: "primary" },
      { label: "Open Work Orders", href: "/tickets", tone: "secondary" },
      { label: "Review Exit Rotation Rules", href: "/workflows", tone: "warning" },
    ],
    recommendedTabs: ["overview", "workspace", "tickets", "workflows"],
  },
];

/**
 * Resolve the matching 8-persona workspace definition for a backend role or explicit preview selection.
 */
export function resolvePersonaWorkspace(
  role?: string | null,
  explicitPersona?: string | null
): PersonaWorkspaceSpec {
  if (explicitPersona) {
    const byExplicit = PERSONA_WORKSPACES.find(
      (p) => p.id === explicitPersona || p.backendRole.toLowerCase() === explicitPersona.toLowerCase()
    );
    if (byExplicit) return byExplicit;
  }
  const normalized = (role ?? "Operator").toLowerCase();
  const aliasMap: Record<string, PersonaId> = {
    systemadmin: "security_manager",
    admin: "security_manager",
    securityauditor: "auditor",
    auditor: "auditor",
    operator: "controls_engineer",
    approver: "facility_manager",
    dispatcher: "dispatcher",
    techsupport: "tech_support",
    executive: "executive",
    vendorguest: "vendor_preview",
  };
  const mappedId = aliasMap[normalized];
  if (mappedId) {
    const found = PERSONA_WORKSPACES.find((p) => p.id === mappedId);
    if (found) return found;
  }
  const byRole = PERSONA_WORKSPACES.find((p) => p.backendRole.toLowerCase() === normalized);
  return byRole ?? PERSONA_WORKSPACES[0];
}

/**
 * Format remaining seconds cleanly as MM:SS (or HH:MM:SS when >= 1 hour).
 */
export function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  if (hrs > 0) {
    return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

/**
 * Silently route a plain-English Spotlight Command Bar prompt to the best Airlock specialist.
 */
export function classifySpotlightIntent(
  prompt: string
): "field_concierge" | "dispatch_coordinator" | "policy_architect" | "audit_investigator" {
  const q = prompt.toLowerCase();
  if (/\b(audit|evidence|chain|compliance|replay|session history|report|summarize)\b/.test(q)) {
    return "audit_investigator";
  }
  if (/\b(workflow|guardrail|policy|acl|rule|block|protect|4-eyes|four-eyes)\b/.test(q)) {
    return "policy_architect";
  }
  if (/\b(invite|vendor|pass|approve|deny|freeze|extend|dispatch|escort)\b/.test(q)) {
    return "dispatch_coordinator";
  }
  return "field_concierge";
}

/**
 * Convert technical ltree paths or zone IDs into crisp human-readable plant/site labels.
 */
export function friendlySiteName(zoneOrPath: string): string {
  const z = (zoneOrPath || "").toLowerCase();
  if (z.includes("water") || z.includes("wtp")) return "Water Treatment Plant";
  if (z.includes("energy") || z.includes("ems")) return "Energy Substation EMS";
  if (z.includes("transit") || z.includes("rail")) return "Metro Rail & EV Depot";
  if (z.includes("grfics") || z.includes("chem")) return "Chemical Reactor Plant";
  if (z.includes("substation") || z.includes("l1-sis")) return "Substation North";
  if (z.includes("scada") || z.includes("ot")) return "Plant & OT Operations";
  if (z.includes("dmz")) return "DMZ Airlock";
  if (z.includes("eu") || z.includes("prod") || z.includes("corp")) return "Enterprise Systems";
  return zoneOrPath || "Protected Site";
}

const AUDIT_ACTION_LABELS: Record<
  string,
  { label: string; tone: "success" | "warning" | "danger" | "info" }
> = {
  LIVE_GLASS_SOFT_FREEZE: {
    label: "Session Paused Safely (Outputs Held)",
    tone: "warning",
  },
  LIVE_GLASS_EXTEND_WINDOW: {
    label: "Access Window Extended (+15 Min)",
    tone: "info",
  },
  LIVE_GLASS_DEMO_STARTED: {
    label: "Live Vendor Session Opened",
    tone: "info",
  },
  UNLOCK_SESSION: {
    label: "Session Resumed After Approval",
    tone: "success",
  },
  EMERGENCY_STOP: {
    label: "Emergency Stop Executed",
    tone: "danger",
  },
  PAUSE_SOFT_EXIT: {
    label: "Safe-Exit Grace Countdown Extended",
    tone: "warning",
  },
  JIT_REQUESTED: {
    label: "Temporary Access Requested",
    tone: "info",
  },
  JIT_APPROVED: {
    label: "Access Request Approved",
    tone: "success",
  },
  JIT_DENIED: {
    label: "Access Request Declined",
    tone: "warning",
  },
  JIT_REVOKED: {
    label: "Access Pass Revoked Early",
    tone: "danger",
  },
  TICKET_CREATED: {
    label: "Work Order Opened",
    tone: "info",
  },
  TICKET_CLOSED: {
    label: "Work Order Closed & Linked",
    tone: "success",
  },
  LOGIN_SUCCESS: {
    label: "Operator Signed In",
    tone: "success",
  },
  LOGIN_FAILED: {
    label: "Sign-In Attempt Rejected",
    tone: "warning",
  },
  WORKFLOW_SAVED: {
    label: "Approval Rule Saved",
    tone: "info",
  },
  ASSET_CREATED: {
    label: "Protected Machine Registered",
    tone: "info",
  },
  GUEST_SHARE_ISSUED: {
    label: "Single-Use Vendor Invite Issued",
    tone: "info",
  },
};

/**
 * Translate raw backend audit action codes into plain-English Evidence Binder headlines.
 */
export function formatAuditEventHuman(action: string): {
  label: string;
  tone: "success" | "warning" | "danger" | "info";
} {
  const key = (action || "").trim().toUpperCase();
  if (key in AUDIT_ACTION_LABELS) {
    return AUDIT_ACTION_LABELS[key];
  }
  const readable = (action || "Platform Event")
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
  const tone =
    key.includes("FAIL") || key.includes("DENY") || key.includes("BLOCK") || key.includes("KILL")
      ? "danger"
      : key.includes("FREEZE") || key.includes("PAUSE") || key.includes("WARN")
        ? "warning"
        : key.includes("APPROV") || key.includes("UNLOCK") || key.includes("SUCCESS")
          ? "success"
          : "info";
  return { label: readable, tone };
}

/**
 * Format an ISO-8601 timestamp into a crisp human-readable local date/time string.
 */
export function formatHumanTimestamp(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso;
  return new Date(ms).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}
