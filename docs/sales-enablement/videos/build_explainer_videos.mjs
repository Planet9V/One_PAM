/**
 * @file build_explainer_videos.mjs
 * Builds 4 broadcast-grade 1920x1080 30fps H.264/AAC explainer videos + .srt subtitles
 * for Eigenia Airlock (Core, Grid, Factory, Water) using Playwright Chromium, macOS say, and ffmpeg.
 */

import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { buildSceneCanvasHtml, buildOverlayHtml } from "./storyboard.mjs";

const require = createRequire("/Users/jim/One_PAM/web/package.json");
const { chromium } = require("@playwright/test");

const VIDEOS_DIR = path.dirname(new URL(import.meta.url).pathname);
export const GEMINI_ASSETS_DIR = path.join(VIDEOS_DIR, "gemini-assets");
const WORK_DIR = "/tmp/airlock-video-build";
const XFADE_SEC = 0.45;
const FPS = 30;
const SAY_VOICE = process.env.AIRLOCK_VOICE || "Daniel";
const SAY_RATE = process.env.AIRLOCK_RATE || "168";

export const VIDEOS = [
  {
    id: "airlock-core-explainer",
    productBadge: "Core Platform · v2.6",
    targetRangeSec: [65, 85],
    sayRate: "174",
    padSec: 0.42,
    scenes: [
      {
        kicker: "THE STAKES",
        layout: "hero_split",
        eyebrow: "EIGENIA AIRLOCK CORE",
        headlineHtml: `Control every privileged session. <span class="accent">Protect OT</span> without risking downtime.`,
        subhead: "Plain-language approvals, live supervision, and physical-safe session protection for critical infrastructure.",
        metrics: [
          { value: "Live Glass", label: "Real-Time Supervision" },
          { value: "Soft-Freeze", label: "Zero OT Bricking" },
          { value: "< 10 Min", label: "Deploy Anywhere" },
        ],
        image: "site-airlock-hero.png",
        bgImage: "airlock-core-hero.png",
        motionBg: "airlock-core-bg.mp4",
        imageLabel: "airlock.eigenia.nl",
        imageBadge: "SOVEREIGN OT PAM",
        caption: "Privileged access shouldn't risk a plant outage—or cost a fortune.",
        narration: "Every critical facility runs on trusted engineers and outside vendors. Yet legacy privileged access tools either leave flat VPNs wide open, or risk bricking live equipment mid-change.",
      },
      {
        kicker: "THE SHIFT",
        layout: "contrast_chart",
        eyebrow: "POST-$25B ELA ESCAPE",
        headlineHtml: `Escape enterprise <span class="accent">renewal bloat</span> built for corporate IT.`,
        oldTitle: "LEGACY IT PAM ($120K–$250K/YR)",
        oldPoints: [
          "Post-acquisition license hikes & lock-in",
          "Six-month professional services rollouts",
          "Hard session kills brick live controllers",
        ],
        newTitle: "EIGENIA AIRLOCK ($10K + $800/MO)",
        newPoints: [
          "Flat transparent pricing, zero seat tax",
          "Deployed on-prem in under 10 minutes",
          "Built around physical OT safety from day one",
        ],
        image: "chart-5yr-tco-escape.png",
        imageLabel: "5-Year Cumulative TCO Comparison",
        imageBadge: "85%+ TCO SAVINGS",
        caption: "Legacy IT PAM: $120k–$250k/yr, 6-month installs, and blind session kills.",
        narration: "After Palo Alto Networks acquired CyberArk for twenty-five billion dollars, operators face steeper enterprise license renewals, six-month rollouts, and IT tools never built for industrial floors.",
      },
      {
        kicker: "FIVE-ROOM HOME",
        layout: "bezel_showcase",
        eyebrow: "STEVE JOBS SIMPLICITY",
        headlineHtml: `Five plain-language rooms. <span class="cyan">Zero console chaos.</span>`,
        image: "airlock-5-room-home.png",
        imageLabel: "demo.eigenia.nl · Five-Room Workspace",
        imageBadge: "PLAIN SPEECH UI",
        badgeTone: "cyan",
        callouts: [
          { title: "Visual Access Map", desc: "Inspect blast radius across zones before granting a session." },
          { title: "Built-In Ticket Desk", desc: "Tie every remote access request to work orders & Passkey MFA." },
          { title: "Dual-Control Approvals", desc: "Require second-operator sign-off on high-consequence targets." },
        ],
        caption: "Five plain-language rooms: Connect, Watch, Approve, Audit, Govern.",
        narration: "Meet Eigenia Airlock. Five crystal-clear rooms replace tangled consoles with plain-language approvals, built-in ticketing, and an interactive blast-radius map before anyone touches a target.",
      },
      {
        kicker: "LIVE GLASS",
        layout: "bezel_showcase",
        eyebrow: "REAL-TIME SUPERVISION",
        headlineHtml: `Watch every remote session <span class="emerald">in Live Glass.</span>`,
        image: "airlock-live-glass-active.png",
        imageLabel: "Live Glass · Active Session Monitor",
        imageBadge: "LIVE GLASS ACTIVE",
        badgeTone: "emerald",
        callouts: [
          { title: "Zero Blind Spots", desc: "Supervisors view live terminal, desktop, and serial screens as work happens." },
          { title: "Protocol Intelligence", desc: "Flags dangerous commands across shell, serial, and OT protocols in flight." },
          { title: "Zero Latency Friction", desc: "Engineers work naturally while Airlock records every keystroke." },
        ],
        caption: "Live Glass lets supervisors watch every remote session in real time.",
        narration: "With Live Glass, plant leaders watch every vendor session as it happens. Every terminal command, serial bridge, and remote desktop frame is inspected live without slowing down the engineer.",
      },
      {
        kicker: "SOFT-FREEZE",
        layout: "dual_bezel",
        eyebrow: "PHYSICAL-SAFE GUARDRAILS",
        headlineHtml: `Never yank the plug mid-flash. <span class="accent">Soft-Freeze</span> keeps OT safe.`,
        leftImage: "airlock-live-glass-active.png",
        leftLabel: "Active Engineer Session",
        leftBadge: "NORMAL FLOW",
        leftTone: "emerald",
        leftCaption: "Routine diagnostics proceed uninterrupted",
        rightImage: "airlock-live-glass-frozen.png",
        rightLabel: "Soft-Freeze Engaged",
        rightBadge: "PAUSE SAFELY",
        rightTone: "orange",
        rightCaption: "Dangerous writes freeze cleanly pending step-up",
        caption: "Soft-Freeze halts dangerous writes safely—never yanking the plug mid-flash.",
        narration: "When a risky command appears, Airlock never drops the connection blindly. Soft-Freeze pauses write actions in place and holds the screen safe until a supervisor steps up to approve.",
      },
      {
        kicker: "PROOF & SPEED",
        layout: "compliance_velocity",
        eyebrow: "AUDIT EVIDENCE & VELOCITY",
        headlineHtml: `One-click compliance binders. <span class="emerald">Deployed in minutes.</span>`,
        badges: ["NERC CIP", "IEC 62443", "NIS2", "AWIA §1433", "SIGNED REPLAYS"],
        leftImage: "airlock-evidence-binder.png",
        leftLabel: "Audit Evidence Binder (/audits)",
        leftBadge: "TAMPER-EVIDENT",
        rightImage: "chart-deployment-velocity.png",
        rightLabel: "Deployment Timeline vs Legacy PAM",
        rightBadge: "DAYS NOT MONTHS",
        caption: "Signed compliance bundles for NERC CIP, IEC 62443, NIS2, and AWIA in minutes.",
        narration: "When auditors arrive, export tamper-evident session replays and signed evidence bundles in one click. Deploy on your own servers, air-gapped networks, or Raspberry Pi clusters in minutes.",
      },
      {
        kicker: "GET STARTED",
        layout: "cta_finale",
        eyebrow: "SOVEREIGN BY DESIGN",
        bgImage: "airlock-core-hero.png",
        motionBg: "airlock-core-bg.mp4",
        headlineHtml: `Own your access plane. <span class="accent">Escape the renewal tax.</span>`,
        subhead: "Apache-2.0 core transparency with full on-premise or private-cloud sovereignty.",
        priceMain: "$10,000 Setup  +  $800 / mo",
        priceSub: "Predictable flat tiers · Core, Grid, Factory, and Water packs included",
        pillars: ["Container / Helm", "Raspberry Pi 5 Edge", "Workstation", "Signed Air-Gap"],
        ctaPrimary: "demo.eigenia.nl",
        ctaSecondary: "sales@eigenia.nl",
        caption: "Start at $10k setup + $800/mo · Try live at demo.eigenia.nl",
        narration: "Sovereign security, Apache-two-dot-zero transparency, starting at ten thousand dollars setup and eight hundred a month. Experience Live Glass today at demo dot eigenia dot nl.",
      },
    ],
  },

  {
    id: "airlock-grid-explainer",
    productBadge: "Airlock Grid · Substations",
    targetRangeSec: [55, 75],
    scenes: [
      {
        kicker: "SUBSTATION RISK",
        layout: "hero_split",
        eyebrow: "ELECTRIC CO-OPS · MUNIS · G&T FLEETS",
        headlineHtml: `Zero-inbound <span class="accent">substation access</span> with NERC CIP proof.`,
        subhead: "Replace flat vendor VPNs and fragile jump boxes across every relay, RTU, and DERMS feeder.",
        metrics: [
          { value: "0 Inbound", label: "Firewall Ports Opened" },
          { value: "CIP-003/15", label: "One-Click Evidence" },
          { value: "10–50 Co-ops", label: "G&T Fleet Console" },
        ],
        image: "site-grid-hero.png",
        bgImage: "airlock-grid-hero.png",
        motionBg: "airlock-grid-bg.mp4",
        imageLabel: "grid.eigenia.nl",
        imageBadge: "AIRLOCK GRID",
        caption: "Zero-inbound-port remote substation access for co-ops, munis, and G&T fleets.",
        narration: "Electric cooperatives rely on remote relay engineers and battery integrators across dozens of substations. Yet flat vendor VPNs fail NERC CIP audits, and blind disconnects risk bricking protective relays.",
      },
      {
        kicker: "OUTBOUND EDGE",
        layout: "dual_bezel",
        eyebrow: "ZERO INBOUND FIREWALL RULES",
        headlineHtml: `Outbound substation tunnels for <span class="cyan">relays, HMIs & serial.</span>`,
        leftImage: "airlock-access-map.png",
        leftLabel: "Substation Blast-Radius Map",
        leftBadge: "ZONE ISOLATED",
        leftTone: "cyan",
        leftCaption: "Interactive zone governance across feeders",
        rightImage: "airlock-machines.png",
        rightLabel: "Managed Substation Targets",
        rightBadge: "SSH · RDP · SERIAL",
        rightTone: "emerald",
        rightCaption: "Outbound-only tunnels—never expose a substation IP",
        caption: "Outbound-only substation tunnels bridge SSH, RDP, and serial ports safely.",
        narration: "Eigenia Airlock Grid replaces inbound firewall rules with outbound-only substation tunnels. Engineers reach protective relays, HMIs, and serial consoles cleanly without ever exposing a substation IP.",
      },
      {
        kicker: "RELAY SAFETY",
        layout: "dual_bezel",
        eyebrow: "PHYSICAL-SAFE OT SOFT-EXIT",
        headlineHtml: `Dual warning & <span class="accent">Soft-Freeze</span> protect live SEL relays.`,
        leftImage: "airlock-live-glass-active.png",
        leftLabel: "Live Glass Substation Watch",
        leftBadge: "MONITORING",
        leftTone: "emerald",
        leftCaption: "Watch every relay & SCADA engineering step live",
        rightImage: "airlock-live-glass-frozen.png",
        rightLabel: "Soft-Freeze Guard Engaged",
        rightBadge: "WRITE PAUSED",
        rightTone: "orange",
        rightCaption: "Halt breaker trips or relay wipes without bricking",
        caption: "Dual warnings and Soft-Freeze prevent accidental breaker trips or relay wipes.",
        narration: "While vendors work, Live Glass watches every command. If someone attempts a dangerous breaker trip or relay wipe, Soft-Freeze pauses the write cleanly so your operator stays in full control.",
      },
      {
        kicker: "CIP EVIDENCE",
        layout: "bezel_showcase",
        eyebrow: "NERC CIP-010 & NIS2",
        headlineHtml: `Malware-scanned transfers. <span class="emerald">Signed CIP binders.</span>`,
        image: "airlock-evidence-binder.png",
        imageLabel: "Signed Audit & Replay Binder",
        imageBadge: "CIP READY",
        badgeTone: "emerald",
        callouts: [
          { title: "Inline File Hygiene", desc: "Scans every relay setting file before it enters the substation." },
          { title: "Cryptographic Hashing", desc: "Proves exact file integrity for CIP-010 configuration audits." },
          { title: "1-Click Audit Export", desc: "Packages approvals, MFA proofs, and video replays instantly." },
        ],
        caption: "Built-in malware scanning and signed SHA-256 relay file hashes for CIP-010.",
        narration: "Every relay setting transfer is scanned for malware and cryptographically hashed before it touches substation hardware, producing signed NERC CIP and NIS2 audit binders in one click.",
      },
      {
        kicker: "G&T FLEET TCO",
        layout: "contrast_chart",
        eyebrow: "MULTI-CO-OP FLEET ECONOMICS",
        headlineHtml: `Govern <span class="emerald">10–50 member co-ops</span> at 85% lower TCO.`,
        oldTitle: "LEGACY UTILITY PAM ($95K–$180K/YR)",
        oldPoints: [
          "Multi-tenant cloud control plane risk",
          "Heavy IT staff required per cooperative",
          "No physical relay Soft-Freeze protection",
        ],
        newTitle: "AIRLOCK GRID FLEET ($10K + $800/MO)",
        newPoints: [
          "Single read-only G&T /fleet glass pane",
          "Keys & ledgers strictly isolated per co-op",
          "Out-of-box serial, RDP, and edge tunnels",
        ],
        image: "chart-5yr-tco-escape.png",
        imageLabel: "5-Year Utility TCO Comparison",
        imageBadge: "CO-OP BUDGET FIT",
        caption: "Monitor 10–50 member co-ops from one Fleet glass pane—at 85% lower TCO.",
        narration: "Generation and Transmission teams monitor up to fifty member co-ops from one read-only Fleet console—keeping keys isolated per co-op while escaping hundred-thousand-dollar IT PAM renewals.",
      },
      {
        kicker: "BOOK PILOT",
        layout: "cta_finale",
        eyebrow: "EIGENIA AIRLOCK GRID",
        bgImage: "airlock-grid-hero.png",
        motionBg: "airlock-grid-bg.mp4",
        headlineHtml: `Substation security ready in <span class="accent">30 days.</span>`,
        subhead: "Built for rural electric co-ops, municipal utilities, and G&T federations.",
        priceMain: "$10,000 Setup  +  $800 / mo",
        priceSub: "Signed offline bundle, Helm chart, or rugged substation edge node",
        pillars: ["Outbound Edge", "Serial & RDP", "NERC CIP Binders", "G&T Fleet Ops"],
        ctaPrimary: "demo.eigenia.nl",
        ctaSecondary: "grid.eigenia.nl",
        caption: "Airlock Grid: $10k setup + $800/mo · Book a 30-day pilot at demo.eigenia.nl",
        narration: "Deploy as a signed offline bundle, container, or rugged edge node starting at eight hundred dollars a month. Test Airlock Grid live today at demo dot eigenia dot nl.",
      },
    ],
  },

  {
    id: "airlock-factory-explainer",
    productBadge: "Airlock Factory · Purdue L0–L4",
    targetRangeSec: [55, 75],
    scenes: [
      {
        kicker: "PLANT UPTIME",
        layout: "hero_split",
        eyebrow: "CRITICAL & PRECISION MANUFACTURING",
        headlineHtml: `Zero-trust <span class="accent">OEM vendor access</span> without stopping lines.`,
        subhead: "Replace flat contractor VPNs and shared screen tools across HMIs, robotics cells, and safety PLCs.",
        metrics: [
          { value: "SIS Lock", label: "Read-Only Safety Guard" },
          { value: "10 Min", label: "Claroty/Dragos Sync" },
          { value: "1 Second", label: "SCIM Offboarding" },
        ],
        image: "site-factory-hero.png",
        bgImage: "airlock-factory-hero.png",
        motionBg: "airlock-factory-bg.mp4",
        imageLabel: "factory.eigenia.nl",
        imageBadge: "AIRLOCK FACTORY",
        caption: "Zero-trust OEM machine-builder access without stopping production lines.",
        narration: "Machine builders and robotics vendors need constant access to plant HMIs and PLC workstations. Yet flat vendor VPNs and shared screen tools expose production lines to costly downtime.",
      },
      {
        kicker: "PASSIVE SYNC",
        layout: "dual_bezel",
        eyebrow: "ZERO ACTIVE NETWORK SCANNING",
        headlineHtml: `Onboard <span class="cyan">Claroty, Dragos & Nozomi</span> assets in 10 minutes.`,
        leftImage: "airlock-access-map.png",
        leftLabel: "Purdue Zone Access Map",
        leftBadge: "PASSIVE IMPORT",
        leftTone: "cyan",
        leftCaption: "Zero active probing on sensitive L1/L2 lines",
        rightImage: "airlock-machines.png",
        rightLabel: "Segmented Plant Cells",
        rightBadge: "READY IN 10 MIN",
        rightTone: "emerald",
        rightCaption: "Instant cell isolation per OEM machine builder",
        caption: "Import Claroty, Dragos, or Nozomi assets in 10 minutes—zero active scanning.",
        narration: "Eigenia Airlock Factory connects alongside your existing Claroty, Dragos, or Nozomi sensors. Import plant cells into structured zones in ten minutes with zero active network scanning.",
      },
      {
        kicker: "SAFETY SIS LOCK",
        layout: "dual_bezel",
        eyebrow: "PURDUE LEVEL-1 PROTECTION",
        headlineHtml: `Enforced <span class="accent">read-only Safety SIS</span> + Soft-Freeze protection.`,
        leftImage: "airlock-live-glass-active.png",
        leftLabel: "Live Glass OEM Supervision",
        leftBadge: "LIVE REPLAY",
        leftTone: "emerald",
        leftCaption: "Watch PLC & HMI engineering sessions live",
        rightImage: "airlock-live-glass-frozen.png",
        rightLabel: "Soft-Freeze Write Pause",
        rightBadge: "LINE PROTECTED",
        rightTone: "orange",
        rightCaption: "Stop unauthorized writes before a line halts",
        caption: "Enforced read-only locks on Safety Instrumented Systems + Live Glass replay.",
        narration: "Inside every session, Airlock enforces a hard read-only lock on Safety Instrumented Systems, watches live screen activity, and pauses risky PLC writes with Soft-Freeze before a line halts.",
      },
      {
        kicker: "FILE & ID HYGIENE",
        layout: "dual_bezel",
        eyebrow: "MALWARE CDR + SCIM 2.0",
        headlineHtml: `Scan every <span class="emerald">PLC project file</span>. Revoke OEMs in 1 second.`,
        leftImage: "airlock-5-room-home.png",
        leftLabel: "Okta / Entra ID Vendor Offboarding",
        leftBadge: "1-SEC REVOKE",
        leftTone: "cyan",
        leftCaption: "Ended vendor rotations terminate sessions instantly",
        rightImage: "airlock-evidence-binder.png",
        rightLabel: "Firmware Hygiene & Audit Ledger",
        rightBadge: "AV / CDR CLEAN",
        rightTone: "emerald",
        rightCaption: "Sanitize firmware & verify historian queries",
        caption: "Inline firmware scanning + 1-second vendor offboarding via Okta or Entra ID.",
        narration: "Every PLC project file is scanned for hidden malware before reaching the plant floor, and when a contractor rotation ends, identity sync revokes active sessions within one second.",
      },
      {
        kicker: "SOVEREIGN SPEED",
        layout: "compliance_velocity",
        eyebrow: "IEC 62443 · NIS2 · CMMC",
        headlineHtml: `100% <span class="emerald">on-prem sovereignty</span> at a fraction of legacy cost.`,
        badges: ["IEC 62443-3-3", "EU NIS2", "TISAX / CMMC", "LOCAL AI SENTINEL"],
        leftImage: "chart-deployment-velocity.png",
        leftLabel: "Plant Deployment Velocity",
        leftBadge: "DAYS NOT QUARTERS",
        rightImage: "chart-5yr-tco-escape.png",
        rightLabel: "5-Year Plant TCO Escape",
        rightBadge: "85% SAVINGS",
        caption: "100% sovereign on-prem deployment for IEC 62443, NIS2, and CMMC audits.",
        narration: "Keep every session log and AI inspection model one hundred percent on-premise—meeting IEC sixty-two-four-forty-three and NIS2 mandates in days at a fraction of legacy PAM cost.",
      },
      {
        kicker: "START PILOT",
        layout: "cta_finale",
        eyebrow: "EIGENIA AIRLOCK FACTORY",
        bgImage: "airlock-factory-hero.png",
        motionBg: "airlock-factory-bg.mp4",
        headlineHtml: `Protect every <span class="accent">plant cell</span> without slowing OEMs.`,
        subhead: "Turnkey zero-trust vendor governance built for modern manufacturing teams.",
        priceMain: "$10,000 Setup  +  $800 / mo",
        priceSub: "Includes Claroty/Dragos/Nozomi import, AV/CDR hygiene & local AI guardrails",
        pillars: ["Safety SIS Lock", "SFTP Malware CDR", "SCIM Offboarding", "Air-Gap Ready"],
        ctaPrimary: "demo.eigenia.nl",
        ctaSecondary: "factory.eigenia.nl",
        caption: "Airlock Factory: $10k setup + $800/mo · Start at demo.eigenia.nl",
        narration: "Start protecting a plant floor from ten thousand dollars setup and eight hundred a month. Launch an interactive Live Glass walkthrough today at demo dot eigenia dot nl.",
      },
    ],
  },

  {
    id: "airlock-water-explainer",
    productBadge: "Airlock Water · Utilities",
    targetRangeSec: [55, 75],
    scenes: [
      {
        kicker: "LIFE SAFETY",
        layout: "hero_split",
        eyebrow: "WATER & WASTEWATER UTILITIES",
        headlineHtml: `Guard <span class="accent">chemical dosing</span> on a municipal budget.`,
        subhead: "Dual-operator dosing gates, zero-inbound cellular lift stations, and turnkey AWIA & EPA evidence.",
        metrics: [
          { value: "4-Eyes", label: "Dosing Setpoint Gate" },
          { value: "0 Exposed", label: "Cellular RTU Ports" },
          { value: "AWIA §1433", label: "1-Click Audit Export" },
        ],
        image: "site-water-hero.png",
        bgImage: "airlock-water-hero.png",
        motionBg: "airlock-water-bg.mp4",
        imageLabel: "water.eigenia.nl",
        imageBadge: "AIRLOCK WATER",
        caption: "Life-safety chemical dosing guardrails built for municipal utility budgets.",
        narration: "Municipal water utilities guard chemical dosing controls and remote lift stations with lean teams. Exposed remote desktop links invite real danger, yet hundred-thousand-dollar IT PAM tools break public budgets.",
      },
      {
        kicker: "DOSING GATE",
        layout: "dual_bezel",
        eyebrow: "CLEARWELL CHEMICAL SAFETY",
        headlineHtml: `Four-eyes approval & <span class="accent">coil guard</span> on dosing HMIs.`,
        leftImage: "airlock-live-glass-active.png",
        leftLabel: "Clearwell Dosing Live Glass",
        leftBadge: "4-EYES ACTIVE",
        leftTone: "emerald",
        leftCaption: "Watch SCADA integrator sessions in real time",
        rightImage: "airlock-live-glass-frozen.png",
        rightLabel: "Setpoint Tamper Frozen",
        rightBadge: "SOFT-FREEZE",
        rightTone: "orange",
        rightCaption: "Block unauthorized chlorine/fluoride changes safely",
        caption: "Dual-operator 4-Eyes approval + real-time coil guard on dosing setpoints.",
        narration: "Eigenia Airlock Water puts a four-eyes approval gate in front of chlorine and fluoride dosing HMIs, blocking unauthorized setpoint tampering in real time while keeping operators in full view.",
      },
      {
        kicker: "LIFT STATIONS",
        layout: "dual_bezel",
        eyebrow: "OUTBOUND CELLULAR RTU EDGE",
        headlineHtml: `Eliminate exposed <span class="cyan">cellular modems</span> at every lift station.`,
        leftImage: "airlock-access-map.png",
        leftLabel: "District & Lift-Station Zone Map",
        leftBadge: "ZERO INBOUND",
        leftTone: "cyan",
        leftCaption: "Outbound-only encrypted edge tunnels",
        rightImage: "airlock-machines.png",
        rightLabel: "SCADAPack, RTUs & Serial Bridges",
        rightBadge: "SERIAL + HMI",
        rightTone: "emerald",
        rightCaption: "No public cellular IPs or open firewall ports",
        caption: "Outbound-only tunnels bridge cellular lift stations and serial RTUs safely.",
        narration: "Outbound edge tunnels connect distant cellular lift stations and serial RTUs back to your treatment plant over encrypted links—closing every exposed cellular modem port permanently.",
      },
      {
        kicker: "LIMS & AWIA",
        layout: "dual_bezel",
        eyebrow: "EPA CYB-4 & AWIA §1433",
        headlineHtml: `Masked <span class="emerald">water-quality LIMS</span> & one-click EPA audits.`,
        leftImage: "airlock-5-room-home.png",
        leftLabel: "Read-Only LIMS & Ticket Desk",
        leftBadge: "COLUMN MASKING",
        leftTone: "cyan",
        leftCaption: "Sensitive lab & telemetry columns stay masked",
        rightImage: "airlock-evidence-binder.png",
        rightLabel: "AWIA & Sanitary Survey Bundle",
        rightBadge: "SIGNED AUDIT",
        rightTone: "emerald",
        rightCaption: "Export MFA, ticket & replay proofs in one click",
        caption: "Sensitive LIMS column masking + one-click AWIA §1433 & EPA CYB-4 evidence.",
        narration: "Laboratory water-quality queries run through read-only masking, while every session generates signed replay and MFA logs ready for AWIA recertification and EPA sanitary surveys.",
      },
      {
        kicker: "MUNICIPAL TCO",
        layout: "compliance_velocity",
        eyebrow: "MUNICIPAL & REGIONAL AUTHORITY SCALE",
        headlineHtml: `Deploy in <span class="emerald">under an hour.</span> Cut 5-year cost by 80%+.`,
        badges: ["$10K + $800/MO", "REGIONAL /FLEET", "AWIA READY", "EPA CYB-4"],
        leftImage: "chart-deployment-velocity.png",
        leftLabel: "Rapid Treatment Plant Rollout",
        leftBadge: "UNDER 1 HOUR",
        rightImage: "chart-5yr-tco-escape.png",
        rightLabel: "Municipal 5-Year TCO Escape",
        rightBadge: "80%+ SAVINGS",
        caption: "Deploy across treatment plants and regional authorities in under an hour.",
        narration: "Utilities deploy Airlock Water in under an hour, and regional authorities can oversee multiple districts from one glass pane—cutting five-year access costs by over eighty percent.",
      },
      {
        kicker: "TRY CLEARWELL",
        layout: "cta_finale",
        eyebrow: "EIGENIA AIRLOCK WATER",
        bgImage: "airlock-water-hero.png",
        motionBg: "airlock-water-bg.mp4",
        headlineHtml: `Safeguard every <span class="accent">treatment plant</span> today.`,
        subhead: "Purpose-built for municipal water districts, wastewater plants, and regional authorities.",
        priceMain: "$10,000 Setup  +  $800 / mo",
        priceSub: "Includes 4-Eyes Dosing Gate, Lift-Station Edge & AWIA Compliance Binders",
        pillars: ["4-Eyes Dosing", "Lift-Station Edge", "LIMS Masking", "AWIA §1433 Pack"],
        ctaPrimary: "demo.eigenia.nl",
        ctaSecondary: "water.eigenia.nl",
        caption: "Airlock Water: $10k setup + $800/mo · Try the Clearwell demo at demo.eigenia.nl",
        narration: "Protect your treatment plants starting at ten thousand dollars setup and eight hundred a month. Try the live Clearwell dosing simulation today at demo dot eigenia dot nl.",
      },
    ],
  },
];

function run(cmd, args) {
  return execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

function getAudioDuration(filePath) {
  const out = run("ffprobe", [
    "-v", "error",
    "-show_entries", "format=duration",
    "-of", "default=noprint_wrappers=1:nokey=1",
    filePath,
  ]).trim();
  const dur = parseFloat(out);
  if (!Number.isFinite(dur) || dur <= 0) {
    throw new Error(`Invalid duration from ffprobe for ${filePath}: "${out}"`);
  }
  return dur;
}

function formatSrtTime(sec) {
  const msTotal = Math.max(0, Math.round(sec * 1000));
  const ms = msTotal % 1000;
  const sTotal = Math.floor(msTotal / 1000);
  const s = sTotal % 60;
  const mTotal = Math.floor(sTotal / 60);
  const m = mTotal % 60;
  const h = Math.floor(mTotal / 60);
  const pad = (n, w = 2) => String(n).padStart(w, "0");
  return `${pad(h)}:${pad(m)}:${pad(s)},${pad(ms, 3)}`;
}

function buildSrtContent(cues) {
  return (
    cues
      .map(
        (c, idx) =>
          `${idx + 1}\n${formatSrtTime(c.start)} --> ${formatSrtTime(c.end)}\n${c.text}\n`
      )
      .join("\n")
  );
}

function splitIntoSubtitleChunks(text, startSec, endSec) {
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (sentences.length <= 1) {
    return [{ start: startSec, end: endSec, text: text.trim() }];
  }

  const totalChars = sentences.reduce((acc, s) => acc + s.length, 0);
  const dur = endSec - startSec;
  const chunks = [];
  let cursor = startSec;
  sentences.forEach((s, idx) => {
    const share = s.length / totalChars;
    const chunkEnd = idx === sentences.length - 1 ? endSec : cursor + dur * share;
    chunks.push({ start: cursor, end: chunkEnd, text: s });
    cursor = chunkEnd;
  });
  return chunks;
}

function getZoompanExpr(idx, frames) {
  const f = Math.max(frames, 1);
  const mode = idx % 3;
  if (mode === 0) {
    // Gentle zoom-in from 1.00 to 1.045
    return `zoompan=z='1.0+0.045*on/${f}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${f}:s=1920x1080:fps=${FPS}`;
  }
  if (mode === 1) {
    // Gentle zoom-out from 1.045 to 1.00
    return `zoompan=z='1.045-0.045*on/${f}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${f}:s=1920x1080:fps=${FPS}`;
  }
  // Subtle pan left-to-right at 1.04x
  return `zoompan=z='1.04':x='(iw-iw/zoom)*(0.2+0.6*on/${f})':y='ih/2-(ih/zoom/2)':d=${f}:s=1920x1080:fps=${FPS}`;
}

/**
 * Locate pre-generated Gemini 3.8 Flash TTS WAV for a video scene if present.
 */
function findGeminiTtsWav(videoId, sceneIdx) {
  const p = path.join(GEMINI_ASSETS_DIR, "tts", `${videoId}_scene_${sceneIdx}.wav`);
  return fs.existsSync(p) && fs.statSync(p).size > 0 ? p : null;
}

/**
 * Locate pre-generated Gemini Omni 1.2 Flash motion loop MP4 for a scene if present.
 */
function findGeminiMotionBg(scene) {
  if (!scene.motionBg) return null;
  const p = path.join(GEMINI_ASSETS_DIR, "motion", scene.motionBg);
  return fs.existsSync(p) && fs.statSync(p).size > 0 ? p : null;
}

/**
 * Locate pre-generated Lyria 3.5 background score track if present.
 */
function findGeminiMusicTrack() {
  for (const ext of ["wav", "mp3", "m4a", "flac"]) {
    const p = path.join(GEMINI_ASSETS_DIR, "music", `airlock-underscore.${ext}`);
    if (fs.existsSync(p) && fs.statSync(p).size > 0) {
      return p;
    }
  }
  return null;
}

async function renderSceneAssets(browser, video, sceneIdx, scene, outDir, useMotionBg = false) {
  const canvasPath = path.join(outDir, `scene_${sceneIdx}_canvas.png`);
  const overlayPath = path.join(outDir, `scene_${sceneIdx}_overlay.png`);

  if (useMotionBg) {
    // Render 1x (1920x1080) transparent Keynote canvas with dark scrim overlay for motion video
    const ctxTransparent = await browser.newContext({
      viewport: { width: 1920, height: 1080 },
      deviceScaleFactor: 1,
    });
    const pageCanvas = await ctxTransparent.newPage();
    await pageCanvas.setContent(
      buildSceneCanvasHtml(video, scene, { transparentBg: true }),
      { waitUntil: "load" }
    );
    await pageCanvas.waitForTimeout(120);
    await pageCanvas.screenshot({ path: canvasPath, omitBackground: true });
    await ctxTransparent.close();
  } else {
    // 1. Render 2x (3840x2160) Keynote canvas for razor-sharp zoompan downsampling
    const ctx2x = await browser.newContext({
      viewport: { width: 1920, height: 1080 },
      deviceScaleFactor: 2,
    });
    const pageCanvas = await ctx2x.newPage();
    await pageCanvas.setContent(buildSceneCanvasHtml(video, scene), { waitUntil: "load" });
    await pageCanvas.waitForTimeout(120);
    await pageCanvas.screenshot({ path: canvasPath });
    await ctx2x.close();
  }

  // 2. Render 1x (1920x1080) transparent HUD + lower-third caption overlay
  const ctx1x = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
  });
  const pageOverlay = await ctx1x.newPage();
  await pageOverlay.setContent(
    buildOverlayHtml(video, scene, sceneIdx, video.scenes.length),
    { waitUntil: "load" }
  );
  await pageOverlay.waitForTimeout(60);
  await pageOverlay.screenshot({ path: overlayPath, omitBackground: true });
  await ctx1x.close();

  return { canvasPath, overlayPath };
}

async function buildSingleVideo(browser, video) {
  console.log(`\n=== Building ${video.id} ===`);
  const vDir = path.join(WORK_DIR, video.id);
  fs.rmSync(vDir, { recursive: true, force: true });
  fs.mkdirSync(vDir, { recursive: true });

  const sceneMeta = [];

  for (let i = 0; i < video.scenes.length; i++) {
    const scene = video.scenes[i];
    const aiffPath = path.join(vDir, `voice_${i}.aiff`);
    const wavPath = path.join(vDir, `voice_${i}.wav`);

    const geminiTtsPath = findGeminiTtsWav(video.id, i);
    if (geminiTtsPath) {
      console.log(`  [Gemini TTS] Scene ${i + 1}: using ${path.basename(geminiTtsPath)}`);
      run("ffmpeg", ["-y", "-i", geminiTtsPath, "-ar", "48000", "-ac", "2", wavPath]);
    } else {
      // Fallback: synthesize expressive speech via macOS say
      const rate = video.sayRate || SAY_RATE;
      run("/usr/bin/say", ["-v", SAY_VOICE, "-r", rate, "-o", aiffPath, scene.narration]);
      run("ffmpeg", ["-y", "-i", aiffPath, "-ar", "48000", "-ac", "2", wavPath]);
    }
    const rawDur = getAudioDuration(wavPath);

    const pad = video.padSec ?? 0.65;
    const leadIn = i === 0 ? 0.35 : pad;
    const tailOut = i === video.scenes.length - 1 ? 0.65 : pad;
    const sceneDur = Number((leadIn + rawDur + tailOut).toFixed(2));
    const frames = Math.round(sceneDur * FPS);

    const motionPath = findGeminiMotionBg(scene);
    const { canvasPath, overlayPath } = await renderSceneAssets(
      browser,
      video,
      i,
      scene,
      vDir,
      Boolean(motionPath)
    );
    const clipPath = path.join(vDir, `clip_${i}.mp4`);

    if (motionPath) {
      console.log(`  [Gemini Motion] Scene ${i + 1}: compositing ${path.basename(motionPath)}`);
      run("ffmpeg", [
        "-y",
        "-stream_loop", "-1", "-i", motionPath,
        "-loop", "1", "-i", canvasPath,
        "-loop", "1", "-i", overlayPath,
        "-filter_complex",
        `[0:v]scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,fps=${FPS},eq=brightness=-0.03:saturation=1.06[mbg];[mbg][1:v]overlay=0:0:shortest=0[fg];[fg][2:v]overlay=0:0:shortest=0,format=yuv420p[v]`,
        "-map", "[v]",
        "-an",
        "-t", sceneDur.toFixed(3),
        "-r", String(FPS),
        "-c:v", "libx264",
        "-preset", "fast",
        "-crf", "16",
        clipPath,
      ]);
    } else {
      const zpExpr = getZoompanExpr(i, frames);
      run("ffmpeg", [
        "-y",
        "-i", canvasPath,
        "-loop", "1", "-i", overlayPath,
        "-filter_complex", `[0:v]${zpExpr}[bg];[bg][1:v]overlay=0:0:shortest=1,format=yuv420p[v]`,
        "-map", "[v]",
        "-t", sceneDur.toFixed(3),
        "-r", String(FPS),
        "-c:v", "libx264",
        "-preset", "fast",
        "-crf", "16",
        clipPath,
      ]);
    }

    sceneMeta.push({
      i,
      wavPath,
      clipPath,
      rawDur,
      leadIn,
      tailOut,
      sceneDur,
      narration: scene.narration,
    });
    console.log(`  Scene ${i + 1}/${video.scenes.length}: speech=${rawDur.toFixed(2)}s, clip=${sceneDur.toFixed(2)}s`);
  }

  // Compute xfade timeline offsets & SRT cues
  let sceneStart = 0;
  const srtCues = [];
  for (let i = 0; i < sceneMeta.length; i++) {
    const m = sceneMeta[i];
    m.sceneStart = sceneStart;
    m.speechStart = sceneStart + m.leadIn;
    m.speechEnd = m.speechStart + m.rawDur;
    srtCues.push(...splitIntoSubtitleChunks(m.narration, m.speechStart, m.speechEnd));
    sceneStart += m.sceneDur - XFADE_SEC;
  }
  const totalDur =
    sceneMeta.reduce((acc, m) => acc + m.sceneDur, 0) -
    (sceneMeta.length - 1) * XFADE_SEC;

  // Concatenate video clips with smooth xfade crossfades
  const videoMergedPath = path.join(vDir, "video_merged.mp4");
  const vidInputs = sceneMeta.flatMap((m) => ["-i", m.clipPath]);
  const xfadeFilters = [];
  let prevLabel = "0:v";
  let offsetAccum = 0;
  for (let i = 0; i < sceneMeta.length - 1; i++) {
    offsetAccum += sceneMeta[i].sceneDur - XFADE_SEC;
    const outLabel = i === sceneMeta.length - 2 ? "vout" : `vx${i}`;
    xfadeFilters.push(
      `[${prevLabel}][${i + 1}:v]xfade=transition=fade:duration=${XFADE_SEC}:offset=${offsetAccum.toFixed(3)}[${outLabel}]`
    );
    prevLabel = outLabel;
  }
  run("ffmpeg", [
    "-y",
    ...vidInputs,
    "-filter_complex", xfadeFilters.join(";"),
    "-map", "[vout]",
    "-r", String(FPS),
    "-c:v", "libx264",
    "-preset", "medium",
    "-crf", "18",
    "-pix_fmt", "yuv420p",
    videoMergedPath,
  ]);

  // Master voice track at -16 LUFS
  const voiceMasterPath = path.join(vDir, "voice_master.wav");
  const audInputs = sceneMeta.flatMap((m) => ["-i", m.wavPath]);
  const delayFilters = sceneMeta.map((m, idx) => {
    const ms = Math.round(m.speechStart * 1000);
    return `[${idx}:a]adelay=${ms}|${ms}[a${idx}]`;
  });
  const mixLabels = sceneMeta.map((_, idx) => `[a${idx}]`).join("");
  const voiceFilter =
    `${delayFilters.join(";")};` +
    `${mixLabels}amix=inputs=${sceneMeta.length}:normalize=0:dropout_transition=0,` +
    `loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000[vout]`;

  run("ffmpeg", [
    "-y",
    ...audInputs,
    "-filter_complex", voiceFilter,
    "-map", "[vout]",
    "-t", totalDur.toFixed(3),
    voiceMasterPath,
  ]);

  // Mix mastered voice with Lyria 3.5 background score (or synthetic ambient pad fallback)
  const finalAudioPath = path.join(vDir, "final_mix.m4a");
  const dStr = totalDur.toFixed(3);
  const fadeOutStart = Math.max(0.5, totalDur - 2.2).toFixed(3);
  const musicPath = findGeminiMusicTrack();

  if (musicPath) {
    console.log(`  [Lyria Score] Mixing background underscore: ${path.basename(musicPath)}`);
    const musicMixFilter =
      `[1:a]aresample=48000,aformat=channel_layouts=stereo,volume=-22dB,` +
      `afade=t=in:st=0:d=1.8,afade=t=out:st=${fadeOutStart}:d=2.2[pad];` +
      `[0:a][pad]amix=inputs=2:duration=first:normalize=0[mix]`;
    run("ffmpeg", [
      "-y",
      "-i", voiceMasterPath,
      "-stream_loop", "-1", "-i", musicPath,
      "-filter_complex", musicMixFilter,
      "-map", "[mix]",
      "-t", dStr,
      "-c:a", "aac",
      "-b:a", "192k",
      "-ar", "48000",
      finalAudioPath,
    ]);
  } else {
    const padAndMixFilter = [
      `sine=frequency=130.81:sample_rate=48000:duration=${dStr}[p1]`,
      `sine=frequency=196.00:sample_rate=48000:duration=${dStr}[p2]`,
      `sine=frequency=220.00:sample_rate=48000:duration=${dStr}[p3]`,
      `sine=frequency=293.66:sample_rate=48000:duration=${dStr}[p4]`,
      `[p1][p2][p3][p4]amix=inputs=4:normalize=1,lowpass=f=480,aformat=channel_layouts=stereo,volume=-28dB,afade=t=in:st=0:d=1.8,afade=t=out:st=${fadeOutStart}:d=2.2[pad]`,
      `[0:a][pad]amix=inputs=2:duration=first:normalize=0[mix]`,
    ].join(";");

    run("ffmpeg", [
      "-y",
      "-i", voiceMasterPath,
      "-filter_complex", padAndMixFilter,
      "-map", "[mix]",
      "-c:a", "aac",
      "-b:a", "192k",
      "-ar", "48000",
      finalAudioPath,
    ]);
  }

  // Mux final 1920x1080 H.264 + AAC MP4
  const outMp4 = path.join(VIDEOS_DIR, `${video.id}.mp4`);
  const outSrt = path.join(VIDEOS_DIR, `${video.id}.srt`);
  run("ffmpeg", [
    "-y",
    "-i", videoMergedPath,
    "-i", finalAudioPath,
    "-c:v", "copy",
    "-c:a", "copy",
    "-movflags", "+faststart",
    "-shortest",
    outMp4,
  ]);

  fs.writeFileSync(outSrt, buildSrtContent(srtCues), "utf8");

  // Verify final MP4 with ffprobe
  const probeJson = JSON.parse(
    run("ffprobe", [
      "-v", "error",
      "-show_format",
      "-show_streams",
      "-of", "json",
      outMp4,
    ])
  );
  const vStream = probeJson.streams.find((s) => s.codec_type === "video");
  const aStream = probeJson.streams.find((s) => s.codec_type === "audio");
  const dur = parseFloat(probeJson.format.duration);
  const sizeBytes = fs.statSync(outMp4).size;

  if (!vStream || vStream.codec_name !== "h264" || vStream.width !== 1920 || vStream.height !== 1080) {
    throw new Error(`Invalid video stream in ${outMp4}: ${JSON.stringify(vStream)}`);
  }
  if (!aStream || aStream.codec_name !== "aac") {
    throw new Error(`Invalid audio stream in ${outMp4}: ${JSON.stringify(aStream)}`);
  }
  const [minD, maxD] = video.targetRangeSec;
  if (dur < minD || dur > maxD) {
    console.warn(`WARNING: ${video.id}.mp4 duration ${dur.toFixed(2)}s outside target [${minD}s, ${maxD}s]`);
  }

  console.log(
    `  [OK] ${outMp4} (${(sizeBytes / (1024 * 1024)).toFixed(2)} MB, ${dur.toFixed(2)}s, ${vStream.width}x${vStream.height} ${vStream.codec_name} @ ${vStream.r_frame_rate} + ${aStream.codec_name})`
  );
  return {
    id: video.id,
    mp4: outMp4,
    srt: outSrt,
    durationSec: dur,
    sizeBytes,
    videoCodec: vStream.codec_name,
    width: vStream.width,
    height: vStream.height,
    fps: vStream.r_frame_rate,
    audioCodec: aStream.codec_name,
    sampleRate: aStream.sample_rate,
  };
}

async function main() {
  const onlyArg = process.argv.find((a) => a.startsWith("--only="));
  const onlyId = onlyArg ? onlyArg.split("=")[1] : null;
  const targets = onlyId ? VIDEOS.filter((v) => v.id === onlyId) : VIDEOS;
  if (targets.length === 0) {
    throw new Error(`No matching video for --only=${onlyId}`);
  }
  fs.mkdirSync(WORK_DIR, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const results = [];
  try {
    for (const video of targets) {
      results.push(await buildSingleVideo(browser, video));
    }
  } finally {
    await browser.close();
  }
  console.log("\n=== Build Summary ===");
  console.log(JSON.stringify(results, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
