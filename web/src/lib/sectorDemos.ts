import type { ComplianceFramework, LabEnvironment } from "@/lib/api";

export type ClientSectorKey =
  | "energy"
  | "water"
  | "manufacturing"
  | "transit"
  | "multi_sector";

export type SectorTourActionKind =
  | "verify_labs"
  | "open_flow_designer"
  | "grant_vendor_pass"
  | "open_approvals"
  | "open_live_monitor"
  | "open_audit_export";

export interface SectorDemoStep {
  id: string;
  title: string;
  route: string;
  talkingPoint: string;
  actionLabel: string;
  actionKind: SectorTourActionKind;
  defaultVendorEmail?: string;
  defaultAssetId?: string;
  defaultReason?: string;
}

export interface ClientSectorDemoConfig {
  key: ClientSectorKey;
  profileId: string;
  title: string;
  shortLabel: string;
  subtitle: string;
  complianceFramework: ComplianceFramework;
  labIds: string[];
  primaryAssetId: string;
  defaultVendorEmail: string;
  defaultWorkSummary: string;
  steps: SectorDemoStep[];
}

export interface TourLiveState {
  activeLabsCount: number;
  reachableAssetsCount: number;
  workflowsCount: number;
  activeSharesCount: number;
  openTicketsCount: number;
  activeSessionsCount: number;
  hasPausedOrExtendedSession: boolean;
  auditChainVerified: boolean;
  auditEventsCount: number;
  visitedRoutes: ReadonlySet<string>;
}

export const CLIENT_SECTOR_DEMOS: readonly ClientSectorDemoConfig[] = [
  {
    key: "energy",
    profileId: "energy_utility_briefing",
    title: "Energy & Electric Co-op",
    shortLabel: "Energy & Co-op",
    subtitle: "Substation EMS, RTAC SSH, SEL-451 Relay & Co-op SCADA under NERC CIP",
    complianceFramework: "NERC_CIP",
    labIds: ["energy_substation_ems", "electric_coop_scada"],
    primaryAssetId: "ast:energy-ems-hmi",
    defaultVendorEmail: "sel.protection@vendor.example",
    defaultWorkSummary: "Substation Feeder 2 protection relay calibration",
    steps: [
      {
        id: "energy-1-verify",
        title: "Verify Live Substation Labs & Connections",
        route: "/",
        talkingPoint:
          "Confirm both the Energy Substation EMS and Electric Co-op SCADA labs are live and reachable with zero standing passwords.",
        actionLabel: "Inspect Live Lab Connections",
        actionKind: "verify_labs",
      },
      {
        id: "energy-2-flow",
        title: "Design Substation Access Flow & Add Equipment",
        route: "/workflows",
        talkingPoint:
          "Show how plant leads visually drag-and-drop Work Ticket, 4-Eyes Approval, Layer-7 Modbus guardrails, and OT equipment onto the access flow.",
        actionLabel: "Open Visual Flow Designer",
        actionKind: "open_flow_designer",
      },
      {
        id: "energy-3-grant",
        title: "Match Work Ticket & Grant Timed Vendor Pass",
        route: "/",
        talkingPoint:
          "Issue a 45-minute supervised pass tied directly to a Substation Work Ticket — generating a single-use link and 6-digit PIN without creating an AD account.",
        actionLabel: "Grant Substation Vendor Pass",
        actionKind: "grant_vendor_pass",
        defaultAssetId: "ast:energy-ems-hmi",
        defaultVendorEmail: "sel.protection@vendor.example",
        defaultReason: "Substation Feeder 2 protection relay calibration",
      },
      {
        id: "energy-4-approve",
        title: "Review 4-Eyes Sign-Off & Vendor Portal",
        route: "/approvals",
        talkingPoint:
          "Show dual-person authorization matched to the Work Ticket, and open the vendor link to demonstrate the zero-VPN supplier portal and live proxied HMI.",
        actionLabel: "Open 4-Eyes Approvals",
        actionKind: "open_approvals",
      },
      {
        id: "energy-5-monitor",
        title: "Watch Open Access, Live Activity & Pause Safely",
        route: "/graph",
        talkingPoint:
          "See the open substation path light up with its ticking timeout, live vendor command stream, and instant Pause Safely / Close controls.",
        actionLabel: "View Live Open Access Map",
        actionKind: "open_live_monitor",
      },
      {
        id: "energy-6-audit",
        title: "Export Sealed NERC CIP Compliance Proof",
        route: "/audits",
        talkingPoint:
          "Show the verified tamper-evident audit chain linking Work Ticket, approver, vendor actions, and session closure — ready for NERC CIP auditors.",
        actionLabel: "Open Audit Proof & Export",
        actionKind: "open_audit_export",
      },
    ],
  },
  {
    key: "water",
    profileId: "water_utility_briefing",
    title: "Water & Wastewater Utility",
    shortLabel: "Water Utility",
    subtitle: "Municipal Water Treatment HMI & OpenPLC Chlorine Defense under AWIA / EPA",
    complianceFramework: "AWIA_EPA",
    labIds: ["water_treatment_wtp"],
    primaryAssetId: "ast:water-wtp-hmi",
    defaultVendorEmail: "hach.dosing@vendor.example",
    defaultWorkSummary: "Inspect clearwell chlorine dosing pump telemetry",
    steps: [
      {
        id: "water-1-verify",
        title: "Verify Live Water Treatment Plant Lab",
        route: "/",
        talkingPoint:
          "Confirm the Municipal Water Treatment SCADA HMI and OpenPLC Modbus controller are live and reachable through Airlock.",
        actionLabel: "Inspect Water Lab Connections",
        actionKind: "verify_labs",
      },
      {
        id: "water-2-flow",
        title: "Design Chemical Dosing Access Flow",
        route: "/workflows",
        talkingPoint:
          "Visually wire Work Order verification, dual approval, and Modbus write-block guardrails protecting the clearwell dosing PLC.",
        actionLabel: "Open Visual Flow Designer",
        actionKind: "open_flow_designer",
      },
      {
        id: "water-3-grant",
        title: "Issue Supervised Pump Maintenance Pass",
        route: "/",
        talkingPoint:
          "Mint a time-boxed vendor pass for the water equipment contractor linked directly to a maintenance Work Ticket.",
        actionLabel: "Grant Water Vendor Pass",
        actionKind: "grant_vendor_pass",
        defaultAssetId: "ast:water-wtp-hmi",
        defaultVendorEmail: "hach.dosing@vendor.example",
        defaultReason: "Inspect clearwell chlorine dosing pump telemetry",
      },
      {
        id: "water-4-approve",
        title: "Confirm 4-Eyes Sign-Off & Vendor HMI Access",
        route: "/approvals",
        talkingPoint:
          "Show how plant supervisors approve contractor entry and let the vendor inspect the Water Treatment HMI without VPN access.",
        actionLabel: "Open 4-Eyes Approvals",
        actionKind: "open_approvals",
      },
      {
        id: "water-5-monitor",
        title: "Monitor Live Vendor Actions & Soft-Freeze Hold",
        route: "/graph",
        talkingPoint:
          "Watch the open clearwell access window, live telemetry/command stream, and click Pause Safely to hold dosing outputs steady instantly.",
        actionLabel: "View Live Open Access Map",
        actionKind: "open_live_monitor",
      },
      {
        id: "water-6-audit",
        title: "Export Sealed AWIA / EPA Audit Evidence",
        route: "/audits",
        talkingPoint:
          "Download the verified compliance package proving who entered the plant, which ticket authorized it, and every command run.",
        actionLabel: "Open Audit Proof & Export",
        actionKind: "open_audit_export",
      },
    ],
  },
  {
    key: "manufacturing",
    profileId: "manufacturing_chemical_briefing",
    title: "Manufacturing & Chemical Process",
    shortLabel: "Manufacturing",
    subtitle: "GRFICSv3 Chemical Reactor HMI, OpenPLC & Engineering Workstation under IEC 62443",
    complianceFramework: "IEC62443",
    labIds: ["grfics_chemical_plant"],
    primaryAssetId: "ast:grfics-scada-hmi",
    defaultVendorEmail: "oem.reactor@vendor.example",
    defaultWorkSummary: "Reactor pressure controller PID tuning & diagnostics",
    steps: [
      {
        id: "mfg-1-verify",
        title: "Verify Chemical Reactor Twin & EWS Connections",
        route: "/",
        talkingPoint:
          "Confirm the GRFICSv3 Chemical Reactor SCADA HMI, OpenPLC Modbus target, and Engineering Workstation RDP are live.",
        actionLabel: "Inspect Plant Connections",
        actionKind: "verify_labs",
      },
      {
        id: "mfg-2-flow",
        title: "Design Purdue Zone Flow & Add Line Equipment",
        route: "/workflows",
        talkingPoint:
          "Show how plant ops add production-line equipment and drag-and-drop safety gates, timeouts, and auto-rotation visually.",
        actionLabel: "Open Visual Flow Designer",
        actionKind: "open_flow_designer",
      },
      {
        id: "mfg-3-grant",
        title: "Issue OEM Vendor Maintenance Pass",
        route: "/",
        talkingPoint:
          "Provision a 45-minute scoped window for an external OEM technician tied to a maintenance Work Order — zero shared passwords.",
        actionLabel: "Grant OEM Vendor Pass",
        actionKind: "grant_vendor_pass",
        defaultAssetId: "ast:grfics-scada-hmi",
        defaultVendorEmail: "oem.reactor@vendor.example",
        defaultReason: "Reactor pressure controller PID tuning & diagnostics",
      },
      {
        id: "mfg-4-approve",
        title: "Verify Supervisor Approval & Vendor Portal",
        route: "/approvals",
        talkingPoint:
          "Review 4-eyes sign-off matched to the Work Ticket and demonstrate the clean OEM vendor portal with live reactor telemetry.",
        actionLabel: "Open 4-Eyes Approvals",
        actionKind: "open_approvals",
      },
      {
        id: "mfg-5-monitor",
        title: "Watch Open Reactor Access, Timeout & Kill-Switch",
        route: "/graph",
        talkingPoint:
          "Show the live open path to the reactor line, exact vendor activity feed, countdown timer, and instant Pause Safely / Close control.",
        actionLabel: "View Live Open Access Map",
        actionKind: "open_live_monitor",
      },
      {
        id: "mfg-6-audit",
        title: "Export Sealed IEC 62443 Compliance Binder",
        route: "/audits",
        talkingPoint:
          "Pull the hash-verified IEC 62443 evidence package capturing authorization, live commands, and credential rotation on exit.",
        actionLabel: "Open Audit Proof & Export",
        actionKind: "open_audit_export",
      },
    ],
  },
  {
    key: "transit",
    profileId: "transit_fleet_briefing",
    title: "Transit Rail & EV Fleet Depot",
    shortLabel: "Transit & EV",
    subtitle: "Metro Rail Signaling HMI, Track Switch PLC & CitrineOS OCPP EV Depot under NIS2",
    complianceFramework: "NIS2",
    labIds: ["transit_rail_depot"],
    primaryAssetId: "ast:transit-metro-hmi",
    defaultVendorEmail: "alstom.signals@vendor.example",
    defaultWorkSummary: "Inspect interlocking switch SW-101 & EV charger telemetry",
    steps: [
      {
        id: "transit-1-verify",
        title: "Verify Metro Rail & EV Depot Connections",
        route: "/",
        talkingPoint:
          "Confirm the Metro Rail Signaling HMI, Track Switch PLC, and OCPP 2.0.1 EV Charging CSMS are all online through Airlock.",
        actionLabel: "Inspect Transit Connections",
        actionKind: "verify_labs",
      },
      {
        id: "transit-2-flow",
        title: "Design Interlocking Access Flow",
        route: "/workflows",
        talkingPoint:
          "Configure visual approval gates and command safety guardrails preventing unauthorized track-switch overrides.",
        actionLabel: "Open Visual Flow Designer",
        actionKind: "open_flow_designer",
      },
      {
        id: "transit-3-grant",
        title: "Grant Signaling Contractor Window",
        route: "/",
        talkingPoint:
          "Create a Work Order and issue a single-use signaling maintenance link with a strict 30-minute timeout.",
        actionLabel: "Grant Signaling Vendor Pass",
        actionKind: "grant_vendor_pass",
        defaultAssetId: "ast:transit-metro-hmi",
        defaultVendorEmail: "alstom.signals@vendor.example",
        defaultReason: "Inspect interlocking switch SW-101 & EV charger telemetry",
      },
      {
        id: "transit-4-approve",
        title: "Approve 4-Eyes Sign-Off & Launch Vendor View",
        route: "/approvals",
        talkingPoint:
          "Demonstrate dual approval matched to the Work Ticket and show the contractor's scoped rail signaling portal.",
        actionLabel: "Open 4-Eyes Approvals",
        actionKind: "open_approvals",
      },
      {
        id: "transit-5-monitor",
        title: "Monitor Open Signaling Window & Close on Demand",
        route: "/graph",
        talkingPoint:
          "Watch active contractor sessions in real time, inspect every action, and demonstrate Soft-Freeze or immediate Close.",
        actionLabel: "View Live Open Access Map",
        actionKind: "open_live_monitor",
      },
      {
        id: "transit-6-audit",
        title: "Export Sealed NIS2 Incident & Access Proof",
        route: "/audits",
        talkingPoint:
          "Verify the cryptographic audit chain and export the NIS2 compliance bundle for transit regulators.",
        actionLabel: "Open Audit Proof & Export",
        actionKind: "open_audit_export",
      },
    ],
  },
  {
    key: "multi_sector",
    profileId: "full_5_lab_cyber_range",
    title: "Full 5-Lab Multi-Sector Range",
    shortLabel: "All 5 Labs",
    subtitle: "Energy, Electric Co-op, Water, Manufacturing & Transit live together with Malcolm SIEM",
    complianceFramework: "NIS2",
    labIds: [
      "energy_substation_ems",
      "electric_coop_scada",
      "water_treatment_wtp",
      "grfics_chemical_plant",
      "transit_rail_depot",
    ],
    primaryAssetId: "ast:energy-ems-hmi",
    defaultVendorEmail: "field.partner@vendor.example",
    defaultWorkSummary: "Cross-facility scheduled OT diagnostic check",
    steps: [
      {
        id: "multi-1-verify",
        title: "Verify All 5 Live Sector Labs & Protocols",
        route: "/",
        talkingPoint:
          "Show every facility lab online simultaneously — HTTPS HMIs, Modbus/DNP3 L7 proxies, SSH, RFC-2217 Serial, SQL Historian, and RDP.",
        actionLabel: "Inspect All 5 Labs",
        actionKind: "verify_labs",
      },
      {
        id: "multi-2-flow",
        title: "Design Visual Access Flow & Onboard Equipment",
        route: "/workflows",
        talkingPoint:
          "Use the drag-and-drop Flow Designer to add equipment and wire ticket, approval, protocol, and auto-rotation gates visually.",
        actionLabel: "Open Visual Flow Designer",
        actionKind: "open_flow_designer",
      },
      {
        id: "multi-3-grant",
        title: "Match Work Ticket & Issue On-Demand Vendor Pass",
        route: "/",
        talkingPoint:
          "Provision a scoped, time-boxed vendor maintenance pass matched to an authorization Work Ticket in one step.",
        actionLabel: "Grant Vendor Pass",
        actionKind: "grant_vendor_pass",
        defaultAssetId: "ast:energy-ems-hmi",
        defaultVendorEmail: "field.partner@vendor.example",
        defaultReason: "Cross-facility scheduled OT diagnostic check",
      },
      {
        id: "multi-4-approve",
        title: "Demonstrate 4-Eyes Approval & Vendor Portal",
        route: "/approvals",
        talkingPoint:
          "Show separation of duties and open the single-use vendor link to prove zero-VPN browser access to proxied OT equipment.",
        actionLabel: "Open 4-Eyes Approvals",
        actionKind: "open_approvals",
      },
      {
        id: "multi-5-monitor",
        title: "Watch Open Access, Live Activity & Instant Close",
        route: "/graph",
        talkingPoint:
          "Inspect live open paths on the access map and Operations Monitor, watch real-time vendor actions, and test Pause Safely / Close.",
        actionLabel: "View Live Open Access Map",
        actionKind: "open_live_monitor",
      },
      {
        id: "multi-6-audit",
        title: "Verify Audit Chain & Export Compliance Proof",
        route: "/audits",
        talkingPoint:
          "Close the loop with tamper-evident audit verification, Malcolm SIEM telemetry, and 1-click regulatory evidence export.",
        actionLabel: "Open Audit Proof & Export",
        actionKind: "open_audit_export",
      },
    ],
  },
];

export function getSectorDemoByKey(key: ClientSectorKey): ClientSectorDemoConfig {
  return CLIENT_SECTOR_DEMOS.find((d) => d.key === key) ?? CLIENT_SECTOR_DEMOS[4];
}

export function detectActiveClientSector(
  labs: readonly Pick<LabEnvironment, "id" | "active">[]
): ClientSectorDemoConfig {
  const activeIds = new Set(labs.filter((l) => l.active).map((l) => l.id));
  if (activeIds.size === 0) {
    return getSectorDemoByKey("multi_sector");
  }
  if (activeIds.size >= 3) {
    return getSectorDemoByKey("multi_sector");
  }
  if (activeIds.has("water_treatment_wtp") && activeIds.size === 1) {
    return getSectorDemoByKey("water");
  }
  if (activeIds.has("grfics_chemical_plant") && activeIds.size === 1) {
    return getSectorDemoByKey("manufacturing");
  }
  if (activeIds.has("transit_rail_depot") && activeIds.size === 1) {
    return getSectorDemoByKey("transit");
  }
  if (activeIds.has("energy_substation_ems") || activeIds.has("electric_coop_scada")) {
    return getSectorDemoByKey("energy");
  }
  return getSectorDemoByKey("multi_sector");
}

export function evaluateTourStepCompletion(
  actionKind: SectorTourActionKind,
  state: TourLiveState
): boolean {
  switch (actionKind) {
    case "verify_labs":
      return state.activeLabsCount > 0 && state.reachableAssetsCount > 0;
    case "open_flow_designer":
      return state.workflowsCount > 0 && state.visitedRoutes.has("/workflows");
    case "grant_vendor_pass":
      return state.activeSharesCount > 0 && state.openTicketsCount > 0;
    case "open_approvals":
      return (
        state.activeSessionsCount > 0 ||
        state.visitedRoutes.has("/approvals") ||
        state.activeSharesCount > 0
      );
    case "open_live_monitor":
      return state.activeSessionsCount > 0 || state.hasPausedOrExtendedSession;
    case "open_audit_export":
      return state.auditChainVerified && state.auditEventsCount > 0 && state.visitedRoutes.has("/audits");
  }
}
