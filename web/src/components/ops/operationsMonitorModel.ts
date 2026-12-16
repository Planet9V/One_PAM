import type {
  ActiveSessionGuardItem,
  AssetItem,
  AssetReachabilityItem,
  AuditEventItem,
  GuestShareStatus,
  JITRequestOut,
  LabEnvironment,
  TicketRecord,
} from "@/lib/api";

export interface SessionTicketMatch {
  ticket: TicketRecord | null;
  share: GuestShareStatus | null;
  matched: boolean;
  approverSummary: string;
}

export interface LiveActivityFeedItem {
  id: string;
  ts: string;
  actor: string;
  summary: string;
  source: "live_guard" | "audit_chain";
  tone: "allow" | "warn" | "block";
}

export interface LabConnectivitySummary {
  total: number;
  online: number;
  offline: number;
  unknown: number;
  allHealthy: boolean;
}

export interface ActiveLabConnectivitySummary {
  activeLabCount: number;
  activeLab: LabConnectivitySummary;
  staticInventoryCount: number;
  staticOnline: number;
  overall: LabConnectivitySummary;
}

const VIRTUAL_LAB_ZONES: Record<string, readonly string[]> = {
  energy_substation_ems: ["ot-energy-ems", "ot-energy-dmz"],
  water_treatment_wtp: ["ot-water-wtp", "ot-water-dmz"],
  transit_rail_depot: ["ot-transit-rail", "ot-transit-dmz"],
  grfics_chemical_plant: ["ot-grfics-plant"],
};

function assetBelongsToLab(
  asset: Pick<AssetItem, "id" | "zone">,
  lab: Pick<LabEnvironment, "id" | "zone" | "primary_hmi_asset_id" | "primary_plc_asset_id">
): boolean {
  if (asset.id === lab.primary_hmi_asset_id || asset.id === lab.primary_plc_asset_id) {
    return true;
  }
  if (lab.id === "electric_coop_scada") {
    return asset.id.startsWith("ast-lab-");
  }
  const zones = VIRTUAL_LAB_ZONES[lab.id];
  if (zones) {
    return zones.includes(asset.zone);
  }
  return Boolean(lab.zone) && asset.zone === lab.zone;
}

export function matchSessionToTicket(
  session: ActiveSessionGuardItem,
  tickets: readonly TicketRecord[],
  jitRequests: readonly JITRequestOut[],
  guestShares: readonly GuestShareStatus[]
): SessionTicketMatch {
  const shareId = session.session_id.startsWith("vendor-")
    ? session.session_id.slice("vendor-".length)
    : "";

  const share =
    guestShares.find((s) => shareId && s.share_id === shareId) ??
    guestShares.find(
      (s) =>
        !s.revoked &&
        s.session_id === session.asset_id &&
        s.vendor_email.toLowerCase() === session.operator.toLowerCase()
    ) ??
    null;

  let ticket: TicketRecord | null = null;
  const explicitTicketRef = (session.ticket_ref || share?.ticket_ref || "").trim();
  if (explicitTicketRef) {
    // Explicit ticket reference: require an exact non-closed match (never mask a mismatch)
    const exact = tickets.find(
      (t) => t.ticket_ref === explicitTicketRef && t.status !== "closed"
    );
    ticket = exact ?? null;
  } else {
    ticket =
      tickets.find((t) => t.asset_id === session.asset_id && t.status !== "closed") ?? null;
  }

  const matchingJit = jitRequests.find(
    (r) =>
      r.asset_id === session.asset_id &&
      (r.status === "approved" || (ticket && r.ticket_ref === ticket.ticket_ref))
  );

  const approverSummary =
    matchingJit && matchingJit.approvers.length > 0
      ? `Approved by ${matchingJit.approvers.join(", ")}`
      : share
        ? `Issued by ${share.host_username}`
        : ticket
          ? `Requested by ${ticket.requester}`
          : "Direct operator session";

  return {
    ticket,
    share,
    matched: Boolean(ticket),
    approverSummary,
  };
}

function classifyTone(text: string, posture?: string, severity?: string): "allow" | "warn" | "block" {
  const lower = `${text} ${posture ?? ""} ${severity ?? ""}`.toLowerCase();
  if (
    lower.includes("block") ||
    lower.includes("deny") ||
    lower.includes("kill") ||
    lower.includes("emergency") ||
    lower.includes("critical") ||
    lower.includes("quarantine")
  ) {
    return "block";
  }
  if (
    lower.includes("freeze") ||
    lower.includes("pause") ||
    lower.includes("warn") ||
    lower.includes("step_up") ||
    lower.includes("extend")
  ) {
    return "warn";
  }
  return "allow";
}

export interface PlantSecurityPulseItem {
  id: string;
  label: string;
  href: string;
  tone: "ok" | "warn" | "alert";
}

export interface PlantSecurityPulse {
  status: "quiet" | "attention" | "alert";
  headline: string;
  blockedEvents: number;
  unlinkedWindows: number;
  pendingApprovals: number;
  frozenWindows: number;
  offlineLabAssets: number;
  items: PlantSecurityPulseItem[];
}

export interface GovernanceChainStep {
  id: string;
  label: string;
  status: "done" | "warn" | "active" | "pending";
}

const HUMAN_ACTION_LABELS: Record<string, string> = {
  LIVE_GLASS_DEMO_STARTED: "Supervised live access window opened",
  DEMO_SANDBOX_WINDOW_ISSUED: "Timed vendor access pass issued",
  "session.soft_freeze": "Paused safely (OT Soft-Freeze — outputs held steady)",
  "session.unlock": "Supervised session resumed by approver",
  "session.extend": "Maintenance window extended",
  "session.emergency_stop": "Access window closed immediately",
  "jit.submitted": "Maintenance access request submitted",
  "jit.approved": "Access stage approved",
  "jit.denied": "Access request denied",
  "jit.closeout": "Close-out sealed into Merkle audit chain",
  "share.issued": "Single-use vendor portal link minted",
  "share.joined": "Contractor unlocked vendor portal with 6-digit PIN",
  "share.revoked": "Vendor portal link revoked",
};

export function humanizeAuditEventSummary(
  action: string,
  payload?: Record<string, unknown> | null
): string {
  const rawAction = (action || "").trim();
  const baseLabel =
    HUMAN_ACTION_LABELS[rawAction] ||
    HUMAN_ACTION_LABELS[rawAction.toLowerCase()] ||
    rawAction
      .replace(/[._]+/g, " ")
      .toLowerCase()
      .replace(/\b\w/g, (c) => c.toUpperCase());

  const reason = typeof payload?.reason === "string" ? payload.reason.trim() : "";
  const command = typeof payload?.command === "string" ? payload.command.trim() : "";
  const detail = reason || command;

  if (
    detail &&
    detail.toLowerCase() !== rawAction.toLowerCase() &&
    detail.toLowerCase() !== baseLabel.toLowerCase()
  ) {
    return `${baseLabel} — ${detail}`;
  }
  return baseLabel || "Supervised activity recorded";
}

export function computePlantSecurityPulse(input: {
  sessions: readonly ActiveSessionGuardItem[];
  tickets: readonly TicketRecord[];
  jitRequests: readonly JITRequestOut[];
  guestShares: readonly GuestShareStatus[];
  auditEvents: readonly AuditEventItem[];
  offlineLabAssets?: number;
}): PlantSecurityPulse {
  const pendingApprovals = input.jitRequests.filter((r) => r.status === "pending").length;
  const frozenWindows = input.sessions.filter((s) => s.frozen).length;
  let unlinkedWindows = 0;
  for (const s of input.sessions) {
    const m = matchSessionToTicket(s, input.tickets, input.jitRequests, input.guestShares);
    if (!m.matched) unlinkedWindows += 1;
  }
  const blockedEvents = input.auditEvents.filter(
    (e) => classifyTone(`${e.action} ${String(e.payload?.reason ?? "")}`) === "block"
  ).length;
  const offlineLabAssets = input.offlineLabAssets ?? 0;

  const items: PlantSecurityPulseItem[] = [];
  if (blockedEvents > 0) {
    items.push({
      id: "blocked",
      label: `${blockedEvents} Guardrail Block${blockedEvents === 1 ? "" : "s"}`,
      href: "/sentinel",
      tone: "alert",
    });
  }
  if (frozenWindows > 0) {
    items.push({
      id: "frozen",
      label: `${frozenWindows} Soft-Frozen Window${frozenWindows === 1 ? "" : "s"}`,
      href: "/approvals",
      tone: "warn",
    });
  }
  if (unlinkedWindows > 0) {
    items.push({
      id: "unlinked",
      label: `${unlinkedWindows} Unlinked Window${unlinkedWindows === 1 ? "" : "s"}`,
      href: "/tickets",
      tone: "warn",
    });
  }
  if (pendingApprovals > 0) {
    items.push({
      id: "pending",
      label: `${pendingApprovals} Pending Approval${pendingApprovals === 1 ? "" : "s"}`,
      href: "/approvals",
      tone: "warn",
    });
  }
  if (offlineLabAssets > 0) {
    items.push({
      id: "offline",
      label: `${offlineLabAssets} Equipment Offline`,
      href: "/admin/labs",
      tone: "warn",
    });
  }

  const status: PlantSecurityPulse["status"] =
    blockedEvents > 0
      ? "alert"
      : frozenWindows > 0 || unlinkedWindows > 0 || pendingApprovals > 0
        ? "attention"
        : "quiet";

  const headline =
    status === "alert"
      ? "Sentinel Guardrail Triggered — Review Blocked Actions"
      : status === "attention"
        ? "Active Facility Attention Items"
        : "Plant Security Pulse: All Quiet · 0 Blocked Writes · 0 Unlinked Windows";

  return {
    status,
    headline,
    blockedEvents,
    unlinkedWindows,
    pendingApprovals,
    frozenWindows,
    offlineLabAssets,
    items,
  };
}

export function buildGovernanceChainSteps(
  session: ActiveSessionGuardItem,
  match: SessionTicketMatch,
  jitRequests: readonly JITRequestOut[]
): { steps: GovernanceChainStep[]; watchHref: string } {
  const matchingJit =
    jitRequests.find(
      (r) =>
        (match.share && r.issued_share_id === match.share.share_id) ||
        (r.asset_id === session.asset_id && r.status === "approved")
    ) ?? null;

  const approverCount = matchingJit?.approvers.length ?? (match.share ? 1 : 0);
  const stage1Done = approverCount >= 1 || Boolean(match.share);
  const stage2Done = approverCount >= 2 || matchingJit?.status === "approved";
  const gatesDone =
    matchingJit?.provisioning_status === "passed" ||
    Boolean(match.share) ||
    !session.frozen;

  const steps: GovernanceChainStep[] = [
    {
      id: "ticket",
      label: match.matched && match.ticket ? match.ticket.ticket_ref : "Ticket",
      status: match.matched ? "done" : "warn",
    },
    {
      id: "stage1",
      label: matchingJit?.approvers[0] ? `S1: ${matchingJit.approvers[0]}` : "Stage 1",
      status: stage1Done ? "done" : "pending",
    },
    {
      id: "stage2",
      label: matchingJit?.approvers[1] ? `S2: ${matchingJit.approvers[1]}` : "Stage 2",
      status: stage2Done ? "done" : stage1Done ? "active" : "pending",
    },
    {
      id: "gates",
      label: "6/6 Gates",
      status: gatesDone ? "done" : "warn",
    },
    {
      id: "live",
      label: session.frozen ? "Soft-Frozen" : "Live",
      status: session.frozen ? "warn" : "active",
    },
  ];

  const watchHref = matchingJit
    ? `/workflows?mode=watch&run=${encodeURIComponent(matchingJit.id)}${
        matchingJit.workflow_id ? `&workflow=${encodeURIComponent(matchingJit.workflow_id)}` : ""
      }`
    : "/workflows?mode=watch";

  return { steps, watchHref };
}

export function buildLiveActivityFeed(
  session: ActiveSessionGuardItem,
  auditEvents: readonly AuditEventItem[]
): LiveActivityFeedItem[] {
  const items: LiveActivityFeedItem[] = [];

  for (let i = 0; i < (session.activity_ticker ?? []).length; i += 1) {
    const entry = session.activity_ticker![i];
    items.push({
      id: `ticker-${i}-${entry.ts}`,
      ts: entry.ts,
      actor: session.operator,
      summary: entry.summary,
      source: "live_guard",
      tone: classifyTone(entry.summary, entry.posture, entry.severity),
    });
  }

  const shareId = session.session_id.startsWith("vendor-")
    ? session.session_id.slice("vendor-".length)
    : "";

  for (const ev of auditEvents) {
    const matchesTarget =
      ev.target === session.session_id ||
      ev.target === session.asset_id ||
      (shareId && ev.target.includes(shareId)) ||
      ev.actor.toLowerCase() === session.operator.toLowerCase();
    if (!matchesTarget) continue;

    const humanized = humanizeAuditEventSummary(ev.action, ev.payload);
    items.push({
      id: `audit-${ev.id}`,
      ts: ev.occurred_at,
      actor: ev.actor,
      summary: humanized,
      source: "audit_chain",
      tone: classifyTone(`${ev.action} ${humanized}`),
    });
  }

  return items
    .sort((a, b) => Date.parse(b.ts || "0") - Date.parse(a.ts || "0"))
    .slice(0, 25);
}

export function summarizeLabConnectivity(
  assets: readonly Pick<AssetItem, "id" | "zone">[],
  reachMap: Readonly<Record<string, AssetReachabilityItem>>
): LabConnectivitySummary {
  let online = 0;
  let offline = 0;
  let unknown = 0;
  for (const asset of assets) {
    const probe = reachMap[asset.id];
    if (!probe) {
      unknown += 1;
    } else if (probe.reachable) {
      online += 1;
    } else {
      offline += 1;
    }
  }
  return {
    total: assets.length,
    online,
    offline,
    unknown,
    allHealthy: assets.length > 0 && offline === 0 && unknown === 0,
  };
}

export function summarizeActiveLabConnectivity(
  labs: readonly Pick<
    LabEnvironment,
    "id" | "active" | "zone" | "primary_hmi_asset_id" | "primary_plc_asset_id"
  >[],
  assets: readonly Pick<AssetItem, "id" | "zone">[],
  reachMap: Readonly<Record<string, AssetReachabilityItem>>
): ActiveLabConnectivitySummary {
  const activeLabs = labs.filter((l) => l.active);
  const activeLabAssets: Pick<AssetItem, "id" | "zone">[] = [];
  const staticAssets: Pick<AssetItem, "id" | "zone">[] = [];

  for (const asset of assets) {
    const inActiveLab = activeLabs.some((lab) => assetBelongsToLab(asset, lab));
    if (inActiveLab) {
      activeLabAssets.push(asset);
    } else {
      staticAssets.push(asset);
    }
  }

  const activeLab = summarizeLabConnectivity(activeLabAssets, reachMap);
  const staticSummary = summarizeLabConnectivity(staticAssets, reachMap);
  const overall = summarizeLabConnectivity(assets, reachMap);

  return {
    activeLabCount: activeLabs.length,
    activeLab,
    staticInventoryCount: staticAssets.length,
    staticOnline: staticSummary.online,
    overall,
  };
}

export function canCurrentUserDecideRequest(
  req: Pick<JITRequestOut, "requester" | "approvers" | "status">,
  currentUsername: string | undefined
): { allowed: boolean; reason?: string } {
  if (req.status !== "pending") {
    return { allowed: false, reason: `Request is already ${req.status}.` };
  }
  const actor = (currentUsername || "").trim().toLowerCase();
  if (!actor) {
    return { allowed: false, reason: "Sign in to approve requests." };
  }
  if (req.requester.trim().toLowerCase() === actor) {
    return {
      allowed: false,
      reason: "Separation of duties: requester cannot approve their own access request.",
    };
  }
  if (req.approvers.some((a) => a.trim().toLowerCase() === actor)) {
    return {
      allowed: false,
      reason: "You have already signed off; a second approver is required.",
    };
  }
  return { allowed: true };
}
