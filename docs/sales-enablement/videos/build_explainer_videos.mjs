/**
 * @file build_explainer_videos.mjs
 * Builds 4 Apple-keynote 1920x1080 30fps H.264/AAC explainer films + .srt subtitles
 * for Eigenia Airlock (Core, Grid, Factory, Water) combining:
 *   - Gemini Omni 1.2 Flash 1080p looping cinema backgrounds
 *   - Real live Playwright demo recordings of demo.eigenia.nl inside obsidian glass frames
 *   - Gemini 3.8 Flash TTS neural voiceover (default: Alnilam) + Lyria 3.5 underscore
 */

import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { buildSceneCanvasHtml, buildOverlayHtml, DEMO_SLOTS } from "./storyboard.mjs";

const require = createRequire("/Users/jim/One_PAM/web/package.json");
const { chromium } = require("@playwright/test");

const VIDEOS_DIR = path.dirname(new URL(import.meta.url).pathname);
export const GEMINI_ASSETS_DIR = path.join(VIDEOS_DIR, "gemini-assets");
const DEMO_CLIPS_DIR = path.join(VIDEOS_DIR, "demo-clips");
const WORK_DIR = "/tmp/airlock-video-build";
const XFADE_SEC = 0.45;
const FPS = 30;
const SAY_VOICE = process.env.AIRLOCK_VOICE || "Daniel";
const SAY_RATE = process.env.AIRLOCK_RATE || "168";

export const VIDEOS = [
  {
    id: "airlock-core-explainer",
    productBadge: "Core · MPL-2.0",
    targetRangeSec: [70, 110],
    sayRate: "174",
    padSec: 0.42,
    scenes: [
      {
        kicker: "THE STAKES",
        layout: "hero_split",
        eyebrow: "EIGENIA AIRLOCK · MPL-2.0 OPEN SOURCE",
        headlineHtml: `Privileged access built for <span class="accent">physical safety.</span>`,
        subhead: "Zero hidden proprietary code. Live supervision. Open-source control with SBOMs and AI-assisted security updates.",
        metrics: [
          { value: "Live Glass", label: "Real-Time Oversight" },
          { value: "Soft-Freeze", label: "Zero OT Bricking" },
          { value: "MPL-2.0", label: "100% Open Source" },
        ],
        image: "site-airlock-hero.png",
        bgImage: "airlock-core-hero.png",
        motionBg: "airlock-core-bg.mp4",
        imageLabel: "airlock.eigenia.nl",
        imageBadge: "OPEN SOURCE",
        badgeTone: "orange",
        caption: "Open-source OT privileged access built for physical plant safety.",
        narration: "Every critical facility runs on outside engineers and trusted vendors. Yet legacy IT access tools charge six figures in licenses—and risk bricking live plant equipment mid-change.",
      },
      {
        kicker: "OPEN ECONOMICS",
        layout: "contrast_chart",
        eyebrow: "ZERO SOFTWARE LOCK-IN",
        headlineHtml: `Free <span class="accent">open-source software.</span> Pay only for setup & support.`,
        oldTitle: "PROPRIETARY IT PAM",
        oldPoints: [
          "Hidden proprietary code & lock-in",
          "Six-month bloated IT rollouts",
          "Hard disconnects drop live controllers",
        ],
        newTitle: "EIGENIA AIRLOCK (MPL-2.0)",
        newPoints: [
          "Water (10 staff, 5 vendors OT): ~$6K setup",
          "Co-op (20 staff, 10 vendors OT): ~$10K setup",
          "Plant (30 staff, 10 vendors OT): ~$12K setup",
        ],
        image: "chart-5yr-tco-escape.png",
        motionBg: "broll-shift-grid.mp4",
        imageLabel: "5-Year Economic Benchmark",
        imageBadge: "OT & OPS SIZING",
        caption: "MPL-2.0 open source: Water (~$6K), Co-op (~$10K), Manufacturing (~$12K) OT setup + $800/mo support.",
        narration: "Eigenia Airlock is MPL-two-dot-zero open source with zero hidden code, published SBOMs, and AI-assisted updates. Focused on OT and operations applications, setup starts around six thousand dollars for a ten-staff, five-vendor water utility, ten thousand for a twenty-staff, ten-vendor co-op, and twelve thousand for a thirty-staff manufacturer—with support from eight hundred a month.",
      },
      {
        kicker: "FOCUSED WORKSPACE",
        layout: "live_demo_showcase",
        eyebrow: "MINIMAL ATTACK SURFACE · ZERO BLOAT",
        headlineHtml: `Five rooms. <span class="cyan">Focused industry packs.</span>`,
        demoClip: "demo-five-rooms.mp4",
        image: "airlock-5-room-home.png",
        motionBg: "broll-outbound-edge.mp4",
        imageLabel: "Five-Room Operator Workspace",
        imageBadge: "LIVE WALKTHROUGH",
        badgeTone: "cyan",
        callouts: [
          { title: "Purpose-Built Industry Packs", desc: "Dedicated Utilities, Manufacturing, Transit, and Water packs strip out unneeded bloat." },
          { title: "Smaller Attack Surface", desc: "Install only the protocols and safety rules your facility operators actually use." },
          { title: "Command Bar (⌘K)", desc: "Operators find machines, approvals, and pause controls in plain language." },
        ],
        caption: "Focused industry packs for Utilities, Manufacturing, Transit, and Water keep the attack surface minimal.",
        narration: "Focused packs for utilities, manufacturing, transit, and water keep the interface clean and the attack surface small—giving operators only what their site needs, without bloated features getting in the way.",
      },
      {
        kicker: "CHOKE-POINT MAP",
        layout: "live_demo_showcase",
        eyebrow: "BLAST-RADIUS GOVERNANCE",
        headlineHtml: `Right-click any OT asset to <span class="cyan">wire access safely.</span>`,
        demoClip: "demo-access-map.mp4",
        image: "airlock-access-map.png",
        motionBg: "broll-live-glass.mp4",
        imageLabel: "Access Map & Choke Points",
        imageBadge: "STANDING ACCESS: 0",
        badgeTone: "cyan",
        callouts: [
          { title: "Zero Standing Access", desc: "Every substation, HMI, and PLC sits behind a single audited airlock path." },
          { title: "AI Access Onboarding", desc: "Right-click any target to model four-eyes approvers and command guardrails." },
          { title: "Six-Gate Readiness Check", desc: "Validate end-to-end session routing and freeze safety before cutover." },
        ],
        caption: "Inspect blast radius and wire four-eyes access paths with a single right-click.",
        narration: "On the interactive access map, supervisors see zero standing privileges across every zone—and right-click any substation or controller to model approvals and test readiness before going live.",
      },
      {
        kicker: "SOFT-FREEZE",
        layout: "live_demo_showcase",
        eyebrow: "LIVE GLASS SUPERVISION",
        headlineHtml: `Watch live. <span class="accent">Soft-Freeze</span> dangerous writes safely.`,
        demoClip: "demo-live-glass-freeze.mp4",
        image: "airlock-live-glass-frozen.png",
        motionBg: "broll-soft-freeze.mp4",
        imageLabel: "Airlock Live Glass · Water Plant Clearwell",
        imageBadge: "SOFT-FREEZE ARMED",
        badgeTone: "orange",
        callouts: [
          { title: "Live Plant Ticker", desc: "See who is connected, the ticking window, and every command in plain English." },
          { title: "Output Held Safe", desc: "One tap freezes unsafe input without yanking the wire or bricking a controller." },
          { title: "Instant +15 Min Extend", desc: "Grant clean overtime or step up to resume once an operator verifies the change." },
        ],
        caption: "Watch Live Glass tick and flip safely to Soft-Freeze without dropping controllers.",
        narration: "Inside Live Glass, a plant manager watches every remote session tick in real time. One click triggers Soft-Freeze—holding unsafe writes safely in place without ever dropping a live controller.",
      },
      {
        kicker: "SIGNED PROOF",
        layout: "live_demo_showcase",
        eyebrow: "ONE-CLICK AUDIT BINDER",
        headlineHtml: `Export <span class="emerald">tamper-evident</span> evidence in one click.`,
        demoClip: "demo-evidence-binder.mp4",
        image: "airlock-evidence-binder.png",
        motionBg: "broll-evidence-vault.mp4",
        imageLabel: "Compliance Evidence Binder",
        imageBadge: "NERC CIP · IEC 62443 · NIS2",
        badgeTone: "emerald",
        callouts: [
          { title: "Ticket-Linked Every Step", desc: "Ties work orders, four-eyes approvals, and Passkey MFA to every session." },
          { title: "Cryptographic Sealing", desc: "Verify hash-chained terminal, desktop, and OT command logs automatically." },
          { title: "Inspector-Ready Bundles", desc: "Export signed binders for NERC CIP, IEC 62443, NIS2, or AWIA in seconds." },
        ],
        caption: "Export signed NERC CIP, IEC 62443, NIS2, and AWIA audit bundles in one click.",
        narration: "Every approval, passkey verification, and session freeze seals automatically into a cryptographic evidence binder—ready for NERC CIP, IEC sixty-two-four-forty-three, NIS2, or AWIA inspections.",
      },
      {
        kicker: "AIRLOCK + ONEWAY",
        layout: "bezel_showcase",
        eyebrow: "COMPLEMENTARY DATA DIODE ARCHITECTURE",
        headlineHtml: `24/7 monitoring with <span class="emerald">zero 24/7 access.</span>`,
        image: "chart-airlock-oneway-bundle.png",
        motionBg: "broll-outbound-edge.mp4",
        imageLabel: "Before & After · Eigenia Airlock + Eigenia OneWay",
        imageBadge: "24/7 FEED · 0% ENTRY",
        badgeTone: "emerald",
        callouts: [
          { title: "One-Way Outbound Diode", desc: "Eigenia OneWay streams logs, alarms, and spans 24/7 with no return path in." },
          { title: "Airlock Opens On Demand", desc: "Remote engineers enter only during approved, Soft-Freeze guarded maintenance windows." },
          { title: "100% Inspectable Stack", desc: "Bundled under MPL-2.0 with full CycloneDX SBOMs and proactive AI security patching." },
        ],
        caption: "Bundle Eigenia Airlock with the Eigenia OneWay diode for 24/7 monitoring without standing access.",
        narration: "For operations needing twenty-four-seven monitoring without twenty-four-seven remote access, bundle Airlock with Eigenia OneWay—a complementary unidirectional data diode streaming live telemetry out around the clock while Airlock stays sealed until scheduled work begins.",
      },
      {
        kicker: "SOVEREIGN DEPLOY",
        layout: "cta_finale",
        eyebrow: "RUN ANYWHERE ON YOUR TERMS",
        bgImage: "airlock-core-hero.png",
        motionBg: "airlock-core-bg.mp4",
        headlineHtml: `Open code. <span class="accent">Airlock + OneWay sovereign bundle.</span>`,
        subhead: "Run on Docker, redundant dual Raspberry Pi 5 rack nodes (~$1,000), redundant servers ($7,000+), your own cloud tenant ($0 hardware), or dedicated single-tenant cloud.",
        ossTag: "100% FREE MPL-2.0 OPEN SOURCE · ZERO HIDDEN CODE · CYCLONEDX SBOM",
        priceMain: "OT Install: Water ~$6K · Co-op ~$10K · Plant ~$12K",
        priceSub: "10–30 staff & 5–10 vendors (OT & ops apps) · Support from $800/mo · Airlock + OneWay bundle",
        pillars: [
          "Docker Host",
          "2× Pi 5 Rack (~$1K HA)",
          "Redundant Server ($7K+)",
          "Your Cloud ($0 HW)",
          "Dedicated Single-Tenant Cloud",
        ],
        ctaPrimary: "demo.eigenia.nl",
        ctaSecondary: "airlock.eigenia.nl",
        caption: "MPL-2.0 open source + Eigenia OneWay bundle · Run on Docker, Pi 5 HA, HA servers, or private cloud.",
        narration: "Deploy Airlock and Eigenia OneWay in Docker, on two rack-mounted Raspberry Pi fives around a thousand dollars redundant, traditional servers from seven thousand, your own cloud tenant, or dedicated single-tenant cloud. Try it live at demo dot eigenia dot nl.",
      },
    ],
  },

  {
    id: "airlock-grid-explainer",
    productBadge: "Utilities Pack · MPL-2.0",
    targetRangeSec: [65, 96],
    padSec: 0.45,
    scenes: [
      {
        kicker: "SUBSTATION RISK",
        layout: "hero_split",
        eyebrow: "FOCUSED UTILITIES PACK · ZERO HIDDEN CODE",
        headlineHtml: `Zero-inbound <span class="accent">substation access</span> with NERC CIP proof.`,
        subhead: "Lean MPL-2.0 utilities stack with CycloneDX SBOMs, AI dependency updates, and minimal substation attack surface.",
        metrics: [
          { value: "0 Inbound", label: "Firewall Ports Opened" },
          { value: "Soft-Freeze", label: "Protects Live Relays" },
          { value: "MPL-2.0", label: "100% Open Code" },
        ],
        image: "site-grid-hero.png",
        bgImage: "airlock-grid-hero.png",
        motionBg: "airlock-grid-bg.mp4",
        imageLabel: "grid.eigenia.nl",
        imageBadge: "UTILITIES PACK",
        badgeTone: "orange",
        caption: "Zero-inbound substation tunnels purpose-built for electric co-ops, munis, and G&T fleets.",
        narration: "Electric cooperatives need relay engineers inside substations without flat vendor VPNs—or bloated IT software that expands the attack surface. Airlock Utilities delivers only what grid operators actually need.",
      },
      {
        kicker: "CHOKE-POINT MAP",
        layout: "live_demo_showcase",
        eyebrow: "OUTBOUND SUBSTATION EDGE",
        headlineHtml: `Wire relays, HMIs & serial <span class="cyan">with zero open ports.</span>`,
        demoClip: "demo-access-map.mp4",
        image: "airlock-access-map.png",
        motionBg: "broll-outbound-edge.mp4",
        imageLabel: "Substation Zone & Choke-Point Map",
        imageBadge: "OUTBOUND ONLY",
        badgeTone: "cyan",
        callouts: [
          { title: "Zero Exposed Substation IPs", desc: "Field gateways dial outbound so substation firewalls stay completely closed." },
          { title: "Focused Grid Templates", desc: "Pre-wired patterns for protective relays, RTACs, DERMS, and serial ports." },
          { title: "Right-Click Onboarding", desc: "Model four-eyes dispatcher sign-off per feeder or bay in under two minutes." },
        ],
        caption: "Outbound-only substation tunnels bridge relays, HMIs, and serial ports safely.",
        narration: "Substation edge nodes connect strictly outbound, keeping every firewall port closed while supervisors map blast radius and four-eyes dispatcher rules with a simple right-click.",
      },
      {
        kicker: "RELAY SAFETY",
        layout: "live_demo_showcase",
        eyebrow: "PHYSICAL-SAFE PROTECTION",
        headlineHtml: `Pause unsafe commands safely. <span class="accent">Zero bricked relays.</span>`,
        demoClip: "demo-live-glass-freeze.mp4",
        image: "airlock-live-glass-frozen.png",
        motionBg: "broll-soft-freeze.mp4",
        imageLabel: "Live Glass Substation Control",
        imageBadge: "SOFT-FREEZE",
        badgeTone: "orange",
        callouts: [
          { title: "Never Kill Mid-Flash", desc: "Freezes dangerous breaker trips or settings pushes cleanly instead of cutting power." },
          { title: "Live Ticking Window", desc: "Control center sees contractor identity, remaining time, and active commands." },
          { title: "One-Tap Overtime", desc: "Extend emergency restoration windows safely without breaking a live relay session." },
        ],
        caption: "Live Glass Soft-Freeze protects live protective relays without blind hard kills.",
        narration: "When a vendor works on a live relay, Live Glass watches every command. If anything looks risky, Soft-Freeze holds the session safe without yanking the connection mid-flash.",
      },
      {
        kicker: "CIP EVIDENCE",
        layout: "live_demo_showcase",
        eyebrow: "NERC CIP-003 / 005 / 010 / 015",
        headlineHtml: `Malware-scanned settings. <span class="emerald">One-click CIP binders.</span>`,
        demoClip: "demo-evidence-binder.mp4",
        image: "airlock-evidence-binder.png",
        motionBg: "broll-evidence-vault.mp4",
        imageLabel: "Signed Substation Evidence Binder",
        imageBadge: "CIP READY",
        badgeTone: "emerald",
        callouts: [
          { title: "Inline File Hygiene", desc: "Scans and SHA-256 hashes every relay setting file before entry." },
          { title: "Dual-Control Traceability", desc: "Bundles ticket approvals, Passkey proofs, and replays per BES asset." },
          { title: "G&T Fleet Visibility", desc: "Optional read-only G&T oversight while keys stay isolated per co-op." },
        ],
        caption: "Signed SHA-256 relay setting hashes and CIP-005/010 evidence exported in one click.",
        narration: "Every relay file transfer is malware-scanned and hashed, producing signed NERC CIP compliance binders linked straight to work tickets and operator approvals.",
      },
      {
        kicker: "CO-OP ECONOMICS",
        layout: "contrast_chart",
        eyebrow: "MPL-2.0 · FULL SBOM TRANSPARENCY",
        headlineHtml: `Enterprise substation safety sized for <span class="emerald">co-op budgets.</span>`,
        oldTitle: "LEGACY UTILITY PAM",
        oldPoints: [
          "Six-figure proprietary license renewals",
          "Hidden closed-source Windows sprawl",
          "Zero physical relay freeze guard",
        ],
        newTitle: "AIRLOCK UTILITIES PACK",
        newPoints: [
          "$0 MPL-2.0 code + CycloneDX SBOM",
          "Co-op (20 staff / 10 vendors OT): ~$10K setup",
          "Support + AI updates from $800/mo",
        ],
        image: "chart-5yr-tco-escape.png",
        motionBg: "broll-shift-grid.mp4",
        imageLabel: "5-Year Co-op Economics",
        imageBadge: "OPEN SOURCE",
        caption: "Zero hidden code; a 20-staff, 10-vendor co-op (OT & ops apps) installs around $10K + $800/mo.",
        narration: "Because Airlock is transparent MPL-two-dot-zero open source with SBOMs and AI-assisted updates, budgets fund real engineering—around ten thousand dollars setup and eight hundred a month support for a twenty-employee, ten-vendor cooperative covering OT and operations apps.",
      },
      {
        kicker: "AIRLOCK + ONEWAY",
        layout: "bezel_showcase",
        eyebrow: "24/7 SUBSTATION TELEMETRY · 0% ENTRY",
        headlineHtml: `Pair Airlock with <span class="emerald">Eigenia OneWay</span> data diodes.`,
        image: "chart-airlock-oneway-bundle.png",
        motionBg: "broll-outbound-edge.mp4",
        imageLabel: "Airlock + Eigenia OneWay Substation Bundle",
        imageBadge: "DIODE + AIRLOCK",
        badgeTone: "emerald",
        callouts: [
          { title: "24/7 Outbound Grid Feed", desc: "Stream SCADA events and relay health to 24/7 support without opening a return path." },
          { title: "On-Demand Dispatch Access", desc: "Airlock opens strictly for scheduled switching or relay work under Live Glass." },
          { title: "Single Hardened Bundle", desc: "Eliminates 24/7 vendor tunnels while keeping full Malcolm SOC visibility." },
        ],
        caption: "Bundle Airlock with Eigenia OneWay for 24/7 substation telemetry without 24/7 entry.",
        narration: "Bundling Airlock with the Eigenia OneWay data diode streams continuous substation telemetry out to twenty-four-seven monitoring while keeping inbound maintenance paths completely sealed until approved.",
      },
      {
        kicker: "RUN ANYWHERE",
        layout: "cta_finale",
        eyebrow: "EIGENIA AIRLOCK GRID · ONEWAY DIODE BUNDLE",
        bgImage: "airlock-grid-hero.png",
        motionBg: "airlock-grid-bg.mp4",
        headlineHtml: `Harden every substation <span class="accent">without software lock-in.</span>`,
        subhead: "Deploy in Docker, redundant dual Raspberry Pi 5 rack nodes (~$1,000), redundant servers ($7,000+), your cloud tenant ($0 hardware), or dedicated private cloud.",
        ossTag: "100% FREE MPL-2.0 SOFTWARE · ZERO HIDDEN CODE · MINIMAL ATTACK SURFACE",
        priceMain: "Co-op Install (~20 Staff, 10 Vendors OT): ~$10,000  ·  Support $800+/mo",
        priceSub: "Focused on OT & operations apps · Optional Eigenia OneWay 24/7 telemetry diode",
        pillars: [
          "Docker Host",
          "2× Pi 5 Rack (~$1K HA)",
          "Redundant Server ($7K+)",
          "Your Cloud ($0 HW)",
          "Dedicated Private Cloud",
        ],
        ctaPrimary: "demo.eigenia.nl",
        ctaSecondary: "grid.eigenia.nl",
        caption: "Run Airlock Grid + OneWay on dual Pi 5 HA (~$1K), HA servers ($7K+), Docker, or dedicated cloud.",
        narration: "Run Airlock Grid and OneWay in Docker, on a thousand-dollar dual Raspberry Pi five rack pair, redundant servers from seven thousand, your own cloud tenant, or dedicated single-tenant cloud. Explore live at demo dot eigenia dot nl.",
      },
    ],
  },

  {
    id: "airlock-factory-explainer",
    productBadge: "Manufacturing · MPL-2.0",
    targetRangeSec: [65, 96],
    padSec: 0.45,
    scenes: [
      {
        kicker: "PLANT UPTIME",
        layout: "hero_split",
        eyebrow: "FOCUSED MANUFACTURING PACK · ZERO HIDDEN CODE",
        headlineHtml: `Zero-trust <span class="accent">OEM vendor access</span> without stopping lines.`,
        subhead: "Purpose-built MPL-2.0 plant security with SBOMs and proactive AI dependency updates—zero IT bloat.",
        metrics: [
          { value: "SIS Lock", label: "Read-Only Safety Guard" },
          { value: "Zero Bloat", label: "Line-Focused UI" },
          { value: "MPL-2.0", label: "100% Open Code" },
        ],
        image: "site-factory-hero.png",
        bgImage: "airlock-factory-hero.png",
        motionBg: "airlock-factory-bg.mp4",
        imageLabel: "factory.eigenia.nl",
        imageBadge: "MANUFACTURING PACK",
        badgeTone: "orange",
        caption: "Zero-trust OEM machine-builder access without stopping production lines.",
        narration: "Machine builders and robotics integrators keep lines running—but flat contractor VPNs expose your entire plant floor. Airlock Manufacturing gives OEMs isolated browser access with zero extra bloat.",
      },
      {
        kicker: "PURDUE ZONES",
        layout: "live_demo_showcase",
        eyebrow: "PURDUE L0–L4 ISOLATION",
        headlineHtml: `Contain every OEM to <span class="cyan">one approved cell.</span>`,
        demoClip: "demo-access-map.mp4",
        image: "airlock-access-map.png",
        motionBg: "broll-outbound-edge.mp4",
        imageLabel: "Plant Cell Choke-Point Map",
        imageBadge: "PASSIVE SYNC",
        badgeTone: "cyan",
        callouts: [
          { title: "Claroty & Dragos Import", desc: "Sync existing passive asset inventories into isolated zones in minutes." },
          { title: "Zero Active Scanning", desc: "Never risk crashing delicate Level-1 PLC backplanes with noisy discovery." },
          { title: "Minimal Attack Surface", desc: "Only manufacturing protocols enabled—no unnecessary services exposed." },
        ],
        caption: "Isolate each OEM contractor strictly to their authorized line or robotics cell.",
        narration: "Import cells passively from Claroty or Dragos with zero network probing, isolating each OEM vendor strictly to the exact line and workstation listed on their maintenance ticket.",
      },
      {
        kicker: "SAFETY SIS GUARD",
        layout: "live_demo_showcase",
        eyebrow: "PURDUE LEVEL-1 PROTECTION",
        headlineHtml: `Watch line changes live. <span class="accent">Freeze</span> unsafe PLC writes.`,
        demoClip: "demo-live-glass-freeze.mp4",
        image: "airlock-live-glass-frozen.png",
        motionBg: "broll-soft-freeze.mp4",
        imageLabel: "Live Glass · Line Cell Watch",
        imageBadge: "SIS LOCK + FREEZE",
        badgeTone: "orange",
        callouts: [
          { title: "Enforced Safety SIS Lock", desc: "Keep Safety Instrumented Systems strictly read-only during routine service." },
          { title: "Safe Output Hold", desc: "Soft-Freeze halts unauthorized PLC downloads before a production line trips." },
          { title: "Inline Malware Scanning", desc: "Sanitizes project files and firmware images before transfer to engineering PCs." },
        ],
        caption: "Enforced Safety SIS read-only locks paired with Live Glass Soft-Freeze.",
        narration: "Safety Instrumented Systems stay locked read-only while engineering leads watch live on screen. If a risky write occurs, Soft-Freeze pauses input safely without halting a running line.",
      },
      {
        kicker: "SIMPLE FOR TEAMS",
        layout: "live_demo_showcase",
        eyebrow: "OPERATOR-FIRST INTERFACE",
        headlineHtml: `Five rooms built for <span class="cyan">plant managers</span>—not IT clerks.`,
        demoClip: "demo-five-rooms.mp4",
        image: "airlock-5-room-home.png",
        motionBg: "broll-live-glass.mp4",
        imageLabel: "Plant Manager Workspace",
        imageBadge: "ZERO CLUTTER",
        badgeTone: "cyan",
        callouts: [
          { title: "Only What Plants Need", desc: "Focused manufacturing pack hides unrelated utility or transit clutter." },
          { title: "Ticket-Gated Windows", desc: "Vendors enter on a clear work order and expire automatically on close." },
          { title: "1-Second SCIM Revoke", desc: "Ended vendor rotations terminate active sessions immediately via Okta or Entra ID." },
        ],
        caption: "An operator-focused workspace tailored exclusively for plant teams and OEM schedules.",
        narration: "Plant supervisors never wade through generic IT menus. Five clean rooms tie contractor windows to work orders and revoke ended OEM rotations within one second.",
      },
      {
        kicker: "AUDIT & SPEED",
        layout: "compliance_velocity",
        eyebrow: "IEC 62443 · EU NIS2 · MPL-2.0 + SBOM",
        headlineHtml: `One-click <span class="emerald">compliance proof</span> with open-source transparency.`,
        badges: ["IEC 62443-3-3", "EU NIS2", "100% MPL-2.0", "CYCLONEDX SBOM", "AI DEP UPDATES"],
        leftImage: "airlock-evidence-binder.png",
        leftLabel: "Signed Factory Evidence Binder",
        leftBadge: "INSPECTOR READY",
        rightImage: "chart-deployment-velocity.png",
        rightLabel: "Deployment Timeline vs Legacy PAM",
        rightBadge: "DAYS NOT QUARTERS",
        motionBg: "broll-evidence-vault.mp4",
        caption: "IEC 62443 and NIS2 evidence binders with 100% open MPL-2.0 code and CycloneDX SBOMs.",
        narration: "Generate signed IEC sixty-two-four-forty-three and NIS2 evidence in one click—backed by open MPL-two-dot-zero code, full CycloneDX SBOMs, and proactive AI-assisted security updates.",
      },
      {
        kicker: "AIRLOCK + ONEWAY",
        layout: "bezel_showcase",
        eyebrow: "24/7 LINE MONITORING · 0% STANDING ENTRY",
        headlineHtml: `Live line feeds via <span class="emerald">Eigenia OneWay</span> data diode.`,
        image: "chart-airlock-oneway-bundle.png",
        motionBg: "broll-outbound-edge.mp4",
        imageLabel: "Factory Airlock + Eigenia OneWay Bundle",
        imageBadge: "24/7 FEED · 0% ENTRY",
        badgeTone: "emerald",
        callouts: [
          { title: "24/7 Historian & OEE Feed", desc: "OneWay streams plant telemetry to 24/7 support and SOC tools with zero return path." },
          { title: "Sealed Until Maintenance", desc: "Airlock only opens an OEM tunnel during approved ticketed robotics service." },
          { title: "Clean Bundled Delivery", desc: "Eliminates standing vendor tunnels without blinding reliability engineers." },
        ],
        caption: "Bundle Airlock with Eigenia OneWay for continuous plant telemetry with zero standing entry.",
        narration: "Bundling Airlock Factory with Eigenia OneWay gives reliability teams twenty-four-seven outbound telemetry feeds while keeping inbound OEM connections completely sealed until maintenance begins.",
      },
      {
        kicker: "DEPLOY YOUR WAY",
        layout: "cta_finale",
        eyebrow: "EIGENIA AIRLOCK FACTORY · ONEWAY BUNDLE",
        bgImage: "airlock-factory-hero.png",
        motionBg: "airlock-factory-bg.mp4",
        headlineHtml: `Guard every <span class="accent">plant cell</span> with open code.`,
        subhead: "Run in Docker, dual rack-mounted Raspberry Pi 5 HA (~$1,000), redundant servers ($7,000+), your cloud tenant ($0 hardware), or dedicated single-tenant cloud.",
        ossTag: "100% FREE MPL-2.0 SOFTWARE · ZERO HIDDEN CODE · MANUFACTURING PACK",
        priceMain: "Plant Install (~30 Staff, 10 Vendors OT): ~$12,000  ·  Support $800+/mo",
        priceSub: "Focused on OT & plant operations apps · Airlock + OneWay bundle · Zero bloat",
        pillars: [
          "Docker Host",
          "2× Pi 5 Rack (~$1K HA)",
          "Redundant Server ($7K+)",
          "Your Cloud ($0 HW)",
          "Dedicated Private Cloud",
        ],
        ctaPrimary: "demo.eigenia.nl",
        ctaSecondary: "factory.eigenia.nl",
        caption: "MPL-2.0 Factory Pack (~$12K install for 30 staff, 10 vendors OT) + OneWay · Docker, Pi 5 HA, HA server, or cloud.",
        narration: "For manufacturing OT and operations apps, installation and configuration for a thirty-employee, ten-vendor plant starts around twelve thousand dollars with monthly support from eight hundred—running in Docker, redundant dual Raspberry Pi fives around a thousand, servers from seven thousand, your cloud tenant, or dedicated isolated cloud.",
      },
    ],
  },

  {
    id: "airlock-water-explainer",
    productBadge: "Water Pack · MPL-2.0",
    targetRangeSec: [65, 96],
    padSec: 0.45,
    scenes: [
      {
        kicker: "LIFE SAFETY",
        layout: "hero_split",
        eyebrow: "FOCUSED WATER & WASTEWATER PACK",
        headlineHtml: `Guard <span class="accent">chemical dosing</span> with 100% open code.`,
        subhead: "Purpose-built MPL-2.0 water security with full SBOMs, AI dependency updates, and zero proprietary lock-in.",
        metrics: [
          { value: "4-Eyes", label: "Dosing Setpoint Gate" },
          { value: "0 Exposed", label: "Cellular RTU Ports" },
          { value: "MPL-2.0", label: "100% Open Code" },
        ],
        image: "site-water-hero.png",
        bgImage: "airlock-water-hero.png",
        motionBg: "airlock-water-bg.mp4",
        imageLabel: "water.eigenia.nl",
        imageBadge: "WATER PACK",
        badgeTone: "emerald",
        caption: "Life-safety chemical dosing guardrails built for municipal utilities on MPL-2.0.",
        narration: "Municipal water plants guard chlorine dosing controls and remote lift stations with lean teams. Exposed remote desktop links invite danger, yet hundred-thousand-dollar proprietary software breaks public budgets.",
      },
      {
        kicker: "CLEARWELL GLASS",
        layout: "live_demo_showcase",
        eyebrow: "DOSING SETPOINT PROTECTION",
        headlineHtml: `Watch every dosing HMI live. <span class="accent">Soft-Freeze</span> tampering.`,
        demoClip: "demo-live-glass-freeze.mp4",
        image: "airlock-live-glass-frozen.png",
        motionBg: "broll-soft-freeze.mp4",
        imageLabel: "Live Glass · Water Plant Clearwell",
        imageBadge: "4-EYES + FREEZE",
        badgeTone: "orange",
        callouts: [
          { title: "Four-Eyes Dosing Gate", desc: "Requires second-operator sign-off before any chemical setpoint can change." },
          { title: "Safe Output Hold", desc: "Freezes risky write attempts cleanly while plant treatment keeps flowing." },
          { title: "Zero Feature Bloat", desc: "Water-only workspace shows plant assets—nothing irrelevant to distract staff." },
        ],
        caption: "Watch SCADA integrators live on Clearwell HMIs and freeze unsafe dosing writes safely.",
        narration: "Inside Live Glass, treatment supervisors watch SCADA integrators in plain English and pause unsafe chemical dosing writes in place without interrupting plant operations.",
      },
      {
        kicker: "LIFT STATIONS",
        layout: "live_demo_showcase",
        eyebrow: "CELLULAR RTU & TRANSIT EDGE",
        headlineHtml: `Close exposed <span class="cyan">cellular modems</span> at every lift station.`,
        demoClip: "demo-access-map.mp4",
        image: "airlock-access-map.png",
        motionBg: "broll-outbound-edge.mp4",
        imageLabel: "District & Lift-Station Zone Map",
        imageBadge: "ZERO INBOUND",
        badgeTone: "cyan",
        callouts: [
          { title: "Outbound Encrypted Links", desc: "Remote SCADAPack RTUs dial out over Airlock—zero public cellular IPs." },
          { title: "Minimal Attack Surface", desc: "Only water-sector serial and HMI protocols run at each remote station." },
          { title: "Transit-Ready Edge Proven", desc: "Same resilient edge design powers remote transit signals and pump corridors." },
        ],
        caption: "Outbound-only edge tunnels eliminate open cellular modem ports permanently.",
        narration: "Outbound edge tunnels bring distant lift stations back to your treatment plant over encrypted links—closing exposed cellular ports while keeping the edge footprint minimal.",
      },
      {
        kicker: "AWIA SANITARY PROOF",
        layout: "live_demo_showcase",
        eyebrow: "AWIA §1433 & EPA CYB-4",
        headlineHtml: `Masked water-quality logs & <span class="emerald">one-click EPA proof.</span>`,
        demoClip: "demo-evidence-binder.mp4",
        image: "airlock-evidence-binder.png",
        motionBg: "broll-evidence-vault.mp4",
        imageLabel: "AWIA Compliance Evidence Binder",
        imageBadge: "EPA CYB-4 READY",
        badgeTone: "emerald",
        callouts: [
          { title: "Sensitive Column Masking", desc: "Protects water-quality lab queries behind read-only proxy rules." },
          { title: "Signed Sanitary Binders", desc: "Packages tickets, Passkey logins, and session replays for AWIA audits." },
          { title: "District Fleet Oversight", desc: "Regional water authorities oversee districts without mixing private credentials." },
        ],
        caption: "Export signed AWIA §1433 and EPA CYB-4 sanitary survey bundles in one click.",
        narration: "Laboratory queries stay read-only masked, while every contractor window seals into signed evidence ready for AWIA recertification and EPA sanitary surveys.",
      },
      {
        kicker: "PUBLIC-BUDGET FIT",
        layout: "contrast_chart",
        eyebrow: "100% MPL-2.0 OPEN SOURCE · CYCLONEDX SBOM",
        headlineHtml: `Open-source control. <span class="emerald">Predictable public installation.</span>`,
        oldTitle: "PROPRIETARY ENTERPRISE PAM",
        oldPoints: [
          "Hidden proprietary code & renewals",
          "Bloated IT modules unused by plants",
          "Months of outside IT consultants",
        ],
        newTitle: "AIRLOCK WATER PACK",
        newPoints: [
          "$0 MPL-2.0 code + CycloneDX SBOM",
          "Water (10 staff / 5 vendors OT): ~$6K setup",
          "Support + AI updates from $800/mo",
        ],
        image: "chart-5yr-tco-escape.png",
        motionBg: "broll-shift-grid.mp4",
        imageLabel: "Municipal 5-Year Economics",
        imageBadge: "ZERO LICENSE TAX",
        caption: "Free MPL-2.0 code; a 10-staff, 5-vendor water utility (OT & ops apps) installs around $6K + $800/mo.",
        narration: "With transparent MPL-two-dot-zero open source and proactive AI-assisted security updates, water utilities fund only setup and support—around six thousand dollars setup and eight hundred a month for a ten-employee, five-vendor utility covering OT and operations apps.",
      },
      {
        kicker: "AIRLOCK + ONEWAY",
        layout: "bezel_showcase",
        eyebrow: "24/7 SCADA MONITORING · 0% REMOTE ENTRY",
        headlineHtml: `Stream alarms 24/7 via <span class="emerald">Eigenia OneWay</span> data diode.`,
        image: "chart-airlock-oneway-bundle.png",
        motionBg: "broll-outbound-edge.mp4",
        imageLabel: "Water Airlock + Eigenia OneWay Bundle",
        imageBadge: "24/7 FEED · 0% ENTRY",
        badgeTone: "emerald",
        callouts: [
          { title: "Continuous Outbound Feed", desc: "Stream SCADA quality alarms and LIMS alerts out 24/7 with no return path." },
          { title: "Sealed Dosing Controls", desc: "Airlock stays closed until a supervisor approves scheduled SCADA maintenance." },
          { title: "Public-Utility Sovereignty", desc: "Full MPL-2.0 source code, CycloneDX SBOMs, and zero vendor lock-in." },
        ],
        caption: "Bundle Airlock Water with Eigenia OneWay for 24/7 SCADA visibility and zero open access.",
        narration: "Bundling Airlock Water with the Eigenia OneWay data diode streams continuous treatment-plant alarms out around the clock while keeping remote chemical dosing gates sealed until an operator approves access.",
      },
      {
        kicker: "DEPLOY YOUR WAY",
        layout: "cta_finale",
        eyebrow: "EIGENIA AIRLOCK WATER · ONEWAY DIODE BUNDLE",
        bgImage: "airlock-water-hero.png",
        motionBg: "airlock-water-bg.mp4",
        headlineHtml: `Safeguard every <span class="accent">treatment plant</span> on your terms.`,
        subhead: "Run in Docker, two rack-mounted Raspberry Pi 5s (~$1,000 redundant), traditional HA servers ($7,000+), your cloud tenant ($0 hardware), or dedicated isolated cloud.",
        ossTag: "100% FREE MPL-2.0 SOFTWARE · AIRLOCK + ONEWAY BUNDLE · ZERO BLOAT",
        priceMain: "Water Install (~10 Staff, 5 Vendors OT): ~$6,000  ·  Support $800+/mo",
        priceSub: "Focused on OT & operations apps · Utilities, Manufacturing, Transit & Water packs",
        pillars: [
          "Docker Host",
          "2× Pi 5 Rack (~$1K HA)",
          "Redundant Server ($7K+)",
          "Your Cloud ($0 HW)",
          "Dedicated Private Cloud",
        ],
        ctaPrimary: "demo.eigenia.nl",
        ctaSecondary: "water.eigenia.nl",
        caption: "Clearwell Live Glass + OneWay at demo.eigenia.nl · Docker, Pi 5 HA (~$1K), HA servers ($7K+), or cloud.",
        narration: "Run Airlock Water and OneWay in Docker, redundant dual Raspberry Pi fives around a thousand dollars, traditional servers from seven thousand, your own cloud tenant, or dedicated isolated cloud. Try the Clearwell demo at demo dot eigenia dot nl.",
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
  return cues
    .map(
      (c, idx) =>
        `${idx + 1}\n${formatSrtTime(c.start)} --> ${formatSrtTime(c.end)}\n${c.text}\n`
    )
    .join("\n");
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
    return `zoompan=z='1.0+0.045*on/${f}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${f}:s=1920x1080:fps=${FPS}`;
  }
  if (mode === 1) {
    return `zoompan=z='1.045-0.045*on/${f}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${f}:s=1920x1080:fps=${FPS}`;
  }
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
 * Locate live recorded Playwright UI demo clip for a `live_demo_showcase` scene if present.
 */
function findDemoClip(scene) {
  if (!scene.demoClip) return null;
  const p = path.join(DEMO_CLIPS_DIR, scene.demoClip);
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

/**
 * Render Keynote canvas PNG + whisper-thin top hairline HUD PNG.
 * Exported for visual frame QA verification.
 */
export async function renderSceneAssets(
  browser,
  video,
  sceneIdx,
  scene,
  outDir,
  { useMotionBg = false, hasDemoClip = false } = {}
) {
  const canvasPath = path.join(outDir, `scene_${sceneIdx}_canvas.png`);
  const overlayPath = path.join(outDir, `scene_${sceneIdx}_overlay.png`);

  // Use 1x (1920x1080) exact pixel coordinates whenever compositing motion or live video overlays
  const useExact1x = useMotionBg || hasDemoClip;
  const ctxCanvas = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: useExact1x ? 1 : 2,
  });
  const pageCanvas = await ctxCanvas.newPage();
  await pageCanvas.setContent(
    buildSceneCanvasHtml(video, scene, { transparentBg: useMotionBg }),
    { waitUntil: "load" }
  );
  await pageCanvas.waitForTimeout(100);
  await pageCanvas.screenshot({ path: canvasPath, omitBackground: useMotionBg });
  await ctxCanvas.close();

  const ctx1x = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
  });
  const pageOverlay = await ctx1x.newPage();
  await pageOverlay.setContent(
    buildOverlayHtml(video, scene, sceneIdx, video.scenes.length),
    { waitUntil: "load" }
  );
  await pageOverlay.waitForTimeout(50);
  await pageOverlay.screenshot({ path: overlayPath, omitBackground: true });
  await ctx1x.close();

  return { canvasPath, overlayPath };
}

/**
 * Composite a single scene clip with optional Gemini motion backdrop + live Playwright demo clip.
 * Exported for rapid frame QA checks without running full builds.
 */
export function compositeSceneClip({
  canvasPath,
  overlayPath,
  clipPath,
  sceneDur,
  sceneIdx,
  motionPath = null,
  demoClipPath = null,
}) {
  const slot = DEMO_SLOTS.showcase;
  const durStr = sceneDur.toFixed(3);

  if (motionPath && demoClipPath) {
    run("ffmpeg", [
      "-y",
      "-stream_loop", "-1", "-i", motionPath,
      "-loop", "1", "-i", canvasPath,
      "-stream_loop", "-1", "-i", demoClipPath,
      "-loop", "1", "-i", overlayPath,
      "-filter_complex",
      `[0:v]scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,fps=${FPS},eq=brightness=-0.03:saturation=1.06[mbg];` +
        `[mbg][1:v]overlay=0:0:shortest=0[scrim];` +
        `[2:v]scale=${slot.w}:${slot.h}:force_original_aspect_ratio=increase,crop=${slot.w}:${slot.h},fps=${FPS}[demo];` +
        `[scrim][demo]overlay=${slot.x}:${slot.y}:shortest=0[fg];` +
        `[fg][3:v]overlay=0:0:shortest=0,format=yuv420p[v]`,
      "-map", "[v]",
      "-an",
      "-t", durStr,
      "-r", String(FPS),
      "-c:v", "libx264",
      "-preset", "fast",
      "-crf", "16",
      clipPath,
    ]);
    return;
  }

  if (motionPath) {
    run("ffmpeg", [
      "-y",
      "-stream_loop", "-1", "-i", motionPath,
      "-loop", "1", "-i", canvasPath,
      "-loop", "1", "-i", overlayPath,
      "-filter_complex",
      `[0:v]scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,fps=${FPS},eq=brightness=-0.03:saturation=1.06[mbg];` +
        `[mbg][1:v]overlay=0:0:shortest=0[fg];` +
        `[fg][2:v]overlay=0:0:shortest=0,format=yuv420p[v]`,
      "-map", "[v]",
      "-an",
      "-t", durStr,
      "-r", String(FPS),
      "-c:v", "libx264",
      "-preset", "fast",
      "-crf", "16",
      clipPath,
    ]);
    return;
  }

  if (demoClipPath) {
    run("ffmpeg", [
      "-y",
      "-loop", "1", "-i", canvasPath,
      "-stream_loop", "-1", "-i", demoClipPath,
      "-loop", "1", "-i", overlayPath,
      "-filter_complex",
      `[1:v]scale=${slot.w}:${slot.h}:force_original_aspect_ratio=increase,crop=${slot.w}:${slot.h},fps=${FPS}[demo];` +
        `[0:v][demo]overlay=${slot.x}:${slot.y}:shortest=0[fg];` +
        `[fg][2:v]overlay=0:0:shortest=0,format=yuv420p[v]`,
      "-map", "[v]",
      "-an",
      "-t", durStr,
      "-r", String(FPS),
      "-c:v", "libx264",
      "-preset", "fast",
      "-crf", "16",
      clipPath,
    ]);
    return;
  }

  const frames = Math.round(sceneDur * FPS);
  const zpExpr = getZoompanExpr(sceneIdx, frames);
  run("ffmpeg", [
    "-y",
    "-i", canvasPath,
    "-loop", "1", "-i", overlayPath,
    "-filter_complex", `[0:v]${zpExpr}[bg];[bg][1:v]overlay=0:0:shortest=1,format=yuv420p[v]`,
    "-map", "[v]",
    "-t", durStr,
    "-r", String(FPS),
    "-c:v", "libx264",
    "-preset", "fast",
    "-crf", "16",
    clipPath,
  ]);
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
      const rate = video.sayRate || SAY_RATE;
      run("/usr/bin/say", ["-v", SAY_VOICE, "-r", rate, "-o", aiffPath, scene.narration]);
      run("ffmpeg", ["-y", "-i", aiffPath, "-ar", "48000", "-ac", "2", wavPath]);
    }
    const rawDur = getAudioDuration(wavPath);

    const pad = video.padSec ?? 0.65;
    const leadIn = i === 0 ? 0.35 : pad;
    const tailOut = i === video.scenes.length - 1 ? 0.65 : pad;
    const sceneDur = Number((leadIn + rawDur + tailOut).toFixed(2));

    const motionPath = findGeminiMotionBg(scene);
    const demoClipPath = findDemoClip(scene);
    const { canvasPath, overlayPath } = await renderSceneAssets(browser, video, i, scene, vDir, {
      useMotionBg: Boolean(motionPath),
      hasDemoClip: Boolean(demoClipPath),
    });
    const clipPath = path.join(vDir, `clip_${i}.mp4`);

    if (motionPath) {
      console.log(`  [Gemini Motion] Scene ${i + 1}: backdrop=${path.basename(motionPath)}`);
    }
    if (demoClipPath) {
      console.log(`  [Live Demo PiP] Scene ${i + 1}: clip=${path.basename(demoClipPath)}`);
    }
    compositeSceneClip({
      canvasPath,
      overlayPath,
      clipPath,
      sceneDur,
      sceneIdx: i,
      motionPath,
      demoClipPath,
    });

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
