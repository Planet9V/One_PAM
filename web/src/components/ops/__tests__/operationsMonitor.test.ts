import { describe, expect, it } from "vitest";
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
import {
  buildGovernanceChainSteps,
  buildLiveActivityFeed,
  canCurrentUserDecideRequest,
  computePlantSecurityPulse,
  humanizeAuditEventSummary,
  matchSessionToTicket,
  summarizeActiveLabConnectivity,
  summarizeLabConnectivity,
} from "../operationsMonitorModel";

const baseSession: ActiveSessionGuardItem = {
  session_id: "vendor-shr-101",
  operator: "hach.dosing@vendor.example",
  asset_id: "ast:water-wtp-hmi",
  asset_name: "Water Treatment SCADA HMI",
  zone: "ot-water-wtp",
  protocol: "HTTPS",
  state: "OBSERVE",
  countdown_seconds: 1800,
  remaining_seconds: 1800,
  window_extensions: 0,
  frozen: false,
  frozen_reason: "",
  activity_ticker: [
    {
      ts: "2026-12-16T10:00:00Z",
      summary: "Modbus FC03 Read Holding Registers (ALLOW)",
      posture: "allow",
      severity: "info",
    },
    {
      ts: "2026-12-16T10:01:00Z",
      summary: "Modbus FC05 Write Coil blocked by L7 guard",
      posture: "block",
      severity: "critical",
    },
  ],
};

describe("Operations Monitor model (ticket matching, live feed, connectivity, 4-eyes)", () => {
  it("matches an active session to its authorization Work Ticket and flags unmatched sessions honestly", () => {
    const tickets: TicketRecord[] = [
      {
        ticket_ref: "WO-2026-8841",
        provider: "airlock_native",
        title: "Clearwell dosing telemetry check",
        requester: "admin",
        asset_id: "ast:water-wtp-hmi",
        zone: "ot-water-wtp",
        priority: "high",
        status: "open",
        created_at: "2026-12-16T09:55:00Z",
        updated_at: "2026-12-16T09:55:00Z",
      },
    ];
    const shares: GuestShareStatus[] = [
      {
        share_id: "shr-101",
        session_id: "ast:water-wtp-hmi",
        host_username: "admin",
        vendor_email: "hach.dosing@vendor.example",
        verification_code: "482910",
        expires_at: Math.floor(Date.now() / 1000) + 1800,
        consumed: true,
        revoked: false,
      },
    ];

    const matched = matchSessionToTicket(baseSession, tickets, [], shares);
    expect(matched.matched).toBe(true);
    expect(matched.ticket?.ticket_ref).toBe("WO-2026-8841");
    expect(matched.share?.share_id).toBe("shr-101");

    const unmatched = matchSessionToTicket(baseSession, [], [], []);
    expect(unmatched.matched).toBe(false);
    expect(unmatched.ticket).toBeNull();

    // Closed tickets must NOT falsely authorize an open session
    const closedOnly: TicketRecord[] = [
      { ...tickets[0], status: "closed" },
    ];
    expect(matchSessionToTicket(baseSession, closedOnly, [], []).matched).toBe(false);

    // An explicit unmatched session.ticket_ref must NOT be masked by a different open ticket on the same asset
    const sessionWithUnknownRef: ActiveSessionGuardItem = {
      ...baseSession,
      ticket_ref: "WO-UNKNOWN-999",
    };
    expect(matchSessionToTicket(sessionWithUnknownRef, tickets, [], []).matched).toBe(false);

    // An explicit matching session.ticket_ref matches the exact ticket even when multiple open tickets exist on the asset
    const secondTicket: TicketRecord = {
      ...tickets[0],
      ticket_ref: "WO-2026-9902",
      title: "Second work order on same HMI",
    };
    const sessionWithExactRef: ActiveSessionGuardItem = {
      ...baseSession,
      ticket_ref: "WO-2026-9902",
    };
    const exactMatch = matchSessionToTicket(
      sessionWithExactRef,
      [tickets[0], secondTicket],
      [],
      shares
    );
    expect(exactMatch.matched).toBe(true);
    expect(exactMatch.ticket?.ticket_ref).toBe("WO-2026-9902");

    // Explicit ticket_ref on the GuestShare is also honored when session.ticket_ref is absent
    const shareWithTicket: GuestShareStatus[] = [
      { ...shares[0], ticket_ref: "WO-2026-9902" },
    ];
    const shareRefMatch = matchSessionToTicket(
      baseSession,
      [tickets[0], secondTicket],
      [],
      shareWithTicket
    );
    expect(shareRefMatch.matched).toBe(true);
    expect(shareRefMatch.ticket?.ticket_ref).toBe("WO-2026-9902");

    const shareWithUnknownTicket: GuestShareStatus[] = [
      { ...shares[0], ticket_ref: "WO-MISSING-000" },
    ];
    expect(
      matchSessionToTicket(baseSession, [tickets[0], secondTicket], [], shareWithUnknownTicket)
        .matched
    ).toBe(false);
  });

  it("merges session activity ticker and audit events with accurate risk tones", () => {
    const audits: AuditEventItem[] = [
      {
        id: "ev-1",
        occurred_at: "2026-12-16T10:02:00Z",
        event_category: "session",
        actor: "admin",
        zone: "ot-water-wtp",
        action: "session.soft_freeze",
        target: "vendor-shr-101",
        payload: { reason: "Paused safely by facility supervisor" },
        prev_hash: "a",
        event_hash: "b",
      },
    ];

    const feed = buildLiveActivityFeed(baseSession, audits);
    expect(feed.length).toBeGreaterThanOrEqual(3);
    expect(feed[0].tone).toBe("warn");
    expect(feed.some((f) => f.tone === "block")).toBe(true);
    expect(feed[0].summary).not.toContain("session.soft_freeze:");
    expect(humanizeAuditEventSummary("LIVE_GLASS_DEMO_STARTED", { reason: "LIVE_GLASS_DEMO_STARTED" })).toBe(
      "Supervised live access window opened"
    );

    const pulse = computePlantSecurityPulse({
      sessions: [baseSession],
      tickets: [],
      jitRequests: [],
      guestShares: [],
      auditEvents: audits,
      offlineLabAssets: 1,
    });
    expect(pulse.status).toBe("attention");
    expect(pulse.unlinkedWindows).toBe(1);
    expect(pulse.offlineLabAssets).toBe(1);

    const chain = buildGovernanceChainSteps(
      baseSession,
      matchSessionToTicket(baseSession, [], [], []),
      []
    );
    expect(chain.steps).toHaveLength(5);
    expect(chain.steps[0].status).toBe("warn");
    expect(chain.steps[4].status).toBe("active");
    expect(feed.some((f) => f.tone === "allow")).toBe(true);
  });

  it("reports offline/unreachable assets honestly without faking green connectivity", () => {
    const assets: Pick<AssetItem, "id" | "zone">[] = [
      { id: "ast:water-wtp-hmi", zone: "ot-water-wtp" },
      { id: "ast:water-openplc-modbus", zone: "ot-water-wtp" },
    ];
    const reach: Record<string, AssetReachabilityItem> = {
      "ast:water-wtp-hmi": {
        asset_id: "ast:water-wtp-hmi",
        reachable: true,
        latency_ms: 8,
        resolved_host: "lab-water-wtp",
        resolved_port: 8080,
        primary_kind: "hmi",
        supported_kinds: ["hmi"],
        protocol_label: "HTTPS HMI",
        gateway_route: "/api/v1/proxy/ot/ast:water-wtp-hmi",
        status_detail: "ok",
      },
      "ast:water-openplc-modbus": {
        asset_id: "ast:water-openplc-modbus",
        reachable: false,
        latency_ms: null,
        resolved_host: "lab-water-wtp",
        resolved_port: 5020,
        primary_kind: "ot_l7",
        supported_kinds: ["ot_l7"],
        protocol_label: "Modbus TCP",
        gateway_route: "15022",
        status_detail: "Connection refused",
      },
    };

    const summary = summarizeLabConnectivity(assets, reach);
    expect(summary.total).toBe(2);
    expect(summary.online).toBe(1);
    expect(summary.offline).toBe(1);
    expect(summary.allHealthy).toBe(false);
  });

  it("separates active virtual lab connectivity from static configured inventory", () => {
    const labs: Pick<
      LabEnvironment,
      "id" | "active" | "zone" | "primary_hmi_asset_id" | "primary_plc_asset_id"
    >[] = [
      {
        id: "water_treatment_wtp",
        active: true,
        zone: "ot-water-wtp",
        primary_hmi_asset_id: "ast:water-wtp-hmi",
        primary_plc_asset_id: "ast:water-openplc-modbus",
      },
      {
        id: "electric_coop_scada",
        active: true,
        zone: "ot-scada",
        primary_hmi_asset_id: "ast-lab-hmi",
        primary_plc_asset_id: "ast-lab-plc",
      },
      {
        id: "energy_substation_ems",
        active: false,
        zone: "ot-energy-ems",
        primary_hmi_asset_id: "ast:energy-ems-hmi",
        primary_plc_asset_id: "ast:energy-substation-ied",
      },
    ];

    const assets: Pick<AssetItem, "id" | "zone">[] = [
      { id: "ast:water-wtp-hmi", zone: "ot-water-wtp" },
      { id: "ast:water-openplc-modbus", zone: "ot-water-wtp" },
      { id: "ast-lab-hmi", zone: "ot-scada" },
      { id: "ast-lab-plc", zone: "ot-scada" },
      { id: "ast-lab-rtac", zone: "ot-scada" },
      // Static/non-lab inventory (offline in sandbox)
      { id: "ast:scada-hmi", zone: "ot-scada" },
      { id: "ast:pg-core", zone: "eu-prod" },
      // Inactive lab asset counts as static inventory when its lab is inactive
      { id: "ast:energy-ems-hmi", zone: "ot-energy-ems" },
    ];

    const makeProbe = (id: string, reachable: boolean): AssetReachabilityItem => ({
      asset_id: id,
      reachable,
      latency_ms: reachable ? 4 : null,
      resolved_host: "lab-host",
      resolved_port: 8080,
      primary_kind: "hmi",
      supported_kinds: ["hmi"],
      protocol_label: "HTTPS HMI",
      gateway_route: `/api/v1/proxy/ot/${id}`,
      status_detail: reachable ? "ok" : "Offline",
    });

    const reachAllLabOnline: Record<string, AssetReachabilityItem> = {
      "ast:water-wtp-hmi": makeProbe("ast:water-wtp-hmi", true),
      "ast:water-openplc-modbus": makeProbe("ast:water-openplc-modbus", true),
      "ast-lab-hmi": makeProbe("ast-lab-hmi", true),
      "ast-lab-plc": makeProbe("ast-lab-plc", true),
      "ast-lab-rtac": makeProbe("ast-lab-rtac", true),
      "ast:scada-hmi": makeProbe("ast:scada-hmi", false),
      "ast:pg-core": makeProbe("ast:pg-core", false),
      "ast:energy-ems-hmi": makeProbe("ast:energy-ems-hmi", false),
    };

    const healthy = summarizeActiveLabConnectivity(labs, assets, reachAllLabOnline);
    expect(healthy.activeLabCount).toBe(2);
    expect(healthy.activeLab.total).toBe(5);
    expect(healthy.activeLab.online).toBe(5);
    expect(healthy.activeLab.offline).toBe(0);
    expect(healthy.activeLab.allHealthy).toBe(true);
    expect(healthy.staticInventoryCount).toBe(3);
    expect(healthy.overall.total).toBe(8);
    expect(healthy.overall.online).toBe(5);

    // If an active lab asset goes offline, activeLab.allHealthy MUST honestly become false
    const degraded = summarizeActiveLabConnectivity(labs, assets, {
      ...reachAllLabOnline,
      "ast-lab-plc": makeProbe("ast-lab-plc", false),
    });
    expect(degraded.activeLab.online).toBe(4);
    expect(degraded.activeLab.offline).toBe(1);
    expect(degraded.activeLab.allHealthy).toBe(false);
  });

  it("enforces separation-of-duties self-approval guard in the UI", () => {
    const req: Pick<JITRequestOut, "requester" | "approvers" | "status"> = {
      requester: "admin",
      approvers: [],
      status: "pending",
    };
    expect(canCurrentUserDecideRequest(req, "admin").allowed).toBe(false);
    expect(canCurrentUserDecideRequest(req, "elena").allowed).toBe(true);
  });
});
