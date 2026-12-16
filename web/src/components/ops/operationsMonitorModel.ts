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

    const detail =
      typeof ev.payload?.reason === "string"
        ? ev.payload.reason
        : typeof ev.payload?.command === "string"
          ? ev.payload.command
          : ev.action;

    items.push({
      id: `audit-${ev.id}`,
      ts: ev.occurred_at,
      actor: ev.actor,
      summary: `${ev.action}: ${detail}`,
      source: "audit_chain",
      tone: classifyTone(`${ev.action} ${detail}`),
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
