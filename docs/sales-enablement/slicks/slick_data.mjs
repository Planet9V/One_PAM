/**
 * Customer-facing, plain-speech data definitions for the 4 Eigenia Airlock
 * 2-page US-Letter Swiss-minimalist product slicks.
 *
 * Strict rule: zero internal implementation jargon.
 */

export const DEPLOYMENT_OPTIONS = [
  {
    tag: "01 · CONTAINER & HELM",
    title: "Containers & Kubernetes",
    body: "Deploy in minutes via hardened containers or rootless Helm charts inside your private cloud or on-prem cluster.",
  },
  {
    tag: "02 · RASPBERRY PI 5 HA",
    title: "2-Node Pi 5 Appliance",
    body: "Compact, fanless-ready ARM64 high-availability pair built for substations, lift stations, and plant-floor cabinets.",
  },
  {
    tag: "03 · WORKSTATION & EDGE",
    title: "Workstation & Outbound Edge",
    body: "Run on a hardened Linux workstation or lightweight outbound edge relay with zero inbound firewall ports.",
  },
  {
    tag: "04 · AIR-GAPPED BUNDLE",
    title: "Signed Offline Enclave",
    body: "Cryptographically signed offline bundle with complete software bill of materials for disconnected OT zones.",
  },
];

export const SLICKS = [
  {
    slug: "airlock-core-slick",
    productName: "AIRLOCK",
    editionLabel: "CORE PLATFORM",
    domain: "airlock.eigenia.nl",
    eyebrow: "SOVEREIGN OT PRIVILEGED ACCESS · AIRLOCK.EIGENIA.NL",
    headline: "Shared logins and flat vendor VPNs turn routine maintenance into plant outages.",
    positioning:
      "Eigenia Airlock gives plant operators, controls engineers, and outside contractors one browser-based airlock—with live AI session oversight, physical-safe pause controls, and instant audit proof.",
    heroCandidates: [
      "airlock-live-glass-active.png",
      "airlock-5-room-home.png",
      "site-airlock-hero.png",
    ],
    heroWindowTitle: "LIVE GLASS · REAL-TIME SESSION OVERSIGHT",
    heroCaption:
      "Eigenia Airlock Live Glass console: real-time command inspection, Soft-Freeze operator guardrail, and role-scoped access.",
    differentiators: [
      {
        num: "01",
        title: "Live Glass & Soft-Freeze",
        body: "Watch active contractor sessions in real time and freeze risky writes with dual-operator unlock—never severing a controller mid-update.",
      },
      {
        num: "02",
        title: "Zero-Inbound Edge Tunnels",
        body: "Reach remote plants, substations, and OEM equipment over outbound encrypted tunnels with zero open firewall ports or flat VPNs.",
      },
      {
        num: "03",
        title: "Turnkey Audit Evidence",
        body: "Eliminate shared passwords with just-in-time approvals, malware-scrubbed file transfers, and tamper-evident session replays.",
      },
    ],
    complianceBadges: [
      { code: "NERC CIP", detail: "CIP-003 · 005 · 010 · 015" },
      { code: "IEC 62443", detail: "SR 1.1 · 2.8 · 3.1" },
      { code: "AWIA §1433", detail: "EPA Sanitary Survey" },
      { code: "NIS2 & ISO 27001", detail: "OT Access & Provenance" },
      { code: "SOC 2 Type II", detail: "One-Click Evidence" },
    ],
    howItWorks: [
      {
        step: "01",
        title: "Request & Verify",
        body: "Engineer or vendor opens a scoped work ticket and verifies identity with hardware passkeys or MFA.",
      },
      {
        step: "02",
        title: "Approve (4-Eyes JIT)",
        body: "Operations lead grants time-boxed access; single-use vendor passes expire automatically when work ends.",
      },
      {
        step: "03",
        title: "Broker & Scrub",
        body: "Terminal, remote desktop, serial, and OT tools run inside an isolated airlock while files are malware-scrubbed.",
      },
      {
        step: "04",
        title: "Soft-Freeze & Prove",
        body: "Live AI Sentinel flags anomalies, pauses unsafe writes for sign-off, and seals encrypted audit replays.",
      },
    ],
    chartCandidates: ["chart-5yr-tco-escape.png", "chart-deployment-velocity.png"],
    chartTitle: "Escape Legacy PAM Bloat & Licensing Lock-In",
    chartSubtitle: "5-Year Loaded TCO (50 Operators / 250 Critical Assets) vs. legacy enterprise PAM suites.",
    chartMetrics: [
      { value: "$1.25M", label: "5-year capital freed vs. CyberArk ($214K vs. $1.46M)" },
      { value: "< 15 min", label: "First airlock deployment with zero network disruption" },
      { value: "$10k + $800/mo", label: "Flat entry pricing with zero per-seat rent" },
    ],
    ctaHeadline: "See Live Glass & Soft-Freeze in 30 minutes.",
    ctaSub: "Test the live interactive sandbox immediately or launch a single-tenant 30-day pilot in your own environment.",
  },
  {
    slug: "airlock-grid-slick",
    productName: "AIRLOCK",
    editionLabel: "GRID",
    domain: "grid.eigenia.nl",
    eyebrow: "ELECTRIC COOPERATIVES, MUNIS & G&T FLEETS · GRID.EIGENIA.NL",
    headline: "Flat substation VPNs fail NERC CIP audits, while blind session kills risk bricking relays.",
    positioning:
      "Eigenia Airlock Grid delivers zero-inbound-port remote substation access, relay-safe Soft-Freeze guardrails, and automated NERC CIP evidence across single co-ops and multi-utility G&T fleets.",
    heroCandidates: [
      "airlock-evidence-binder.png",
      "airlock-live-glass-active.png",
      "airlock-live-glass-frozen.png",
    ],
    heroWindowTitle: "AIRLOCK GRID · RELAY FILE SCAN & DNP3 / MODBUS GUARDRAIL",
    heroCaption:
      "Cryptographically sealed Evidence Binder: SEL-451 relay file scan, Layer-7 DNP3/Modbus frame blocks, and pause audit log.",
    differentiators: [
      {
        num: "01",
        title: "Outbound Substation Edge",
        body: "Substation relays dial outbound over encrypted HTTPS tunnels—proxying engineering workstations, RTACs, and serial relays with zero inbound ports.",
      },
      {
        num: "02",
        title: "Relay-Safe Soft-Freeze",
        body: "Intercepts unauthorized breaker trips and relay setting wipes with dual warnings and human unlock instead of dropping active flashes.",
      },
      {
        num: "03",
        title: "G&T Co-op Fleet Ops",
        body: "Monitor 10–50 member cooperatives from one read-only glass pane while keeping keys, sessions, and audit ledgers strictly isolated per co-op.",
      },
    ],
    complianceBadges: [
      { code: "CIP-003-9", detail: "Low-Impact BES Vendors" },
      { code: "CIP-005-7", detail: "Intermediate System & MFA" },
      { code: "CIP-010-4", detail: "SHA-256 Relay CID Baseline" },
      { code: "CIP-015", detail: "Internal Network Monitoring" },
      { code: "FIPS 140-3", detail: "Optional Crypto Profile" },
    ],
    howItWorks: [
      {
        step: "01",
        title: "Substation Ticket",
        body: "Protection vendor or relay engineer requests scoped access tied to a specific substation and feeder zone.",
      },
      {
        step: "02",
        title: "Co-op Dual Sign-Off",
        body: "System operator approves time-boxed access with MFA; single-use passes require zero standing VPN accounts.",
      },
      {
        step: "03",
        title: "Scrubbed Relay Files",
        body: "Configuration and CID/SCD transfers are malware-scanned and SHA-256 hashed before reaching RTACs or relays.",
      },
      {
        step: "04",
        title: "Soft-Freeze & CIP Proof",
        body: "Unsafe control writes pause for live operator confirmation; replays export straight into NERC CIP audit binders.",
      },
    ],
    chartCandidates: ["chart-5yr-tco-escape.png", "chart-tam-sam-som.png"],
    chartTitle: "Co-op-Friendly Economics Without Per-Seat Penalties",
    chartSubtitle: "5-Year Loaded TCO built for rural electric co-ops, munis, and G&T fleets.",
    chartMetrics: [
      { value: "−85% TCO", label: "$214K 5-year TCO vs. $1.46M legacy enterprise PAM" },
      { value: "10–50", label: "Member co-ops governed from one sovereign G&T fleet pane" },
      { value: "SHA-256", label: "Every relay settings file scanned and hashed in transit" },
    ],
    ctaHeadline: "Deploy a 30-day substation pilot in one afternoon.",
    ctaSub: "Explore live protective-relay Soft-Freeze in our sandbox or schedule a technical walkthrough for your co-op.",
  },
  {
    slug: "airlock-factory-slick",
    productName: "AIRLOCK",
    editionLabel: "FACTORY",
    domain: "factory.eigenia.nl",
    eyebrow: "CRITICAL & PRECISION MANUFACTURING (PURDUE L0–L4) · FACTORY.EIGENIA.NL",
    headline: "One compromised OEM laptop on a flat plant VPN can halt a $500K/hour production line.",
    positioning:
      "Eigenia Airlock Factory isolates every OEM machine builder inside segmented Purdue zones with read-only Safety SIS locks, malware-scrubbed firmware staging, and sub-second contractor revocation.",
    heroCandidates: [
      "airlock-live-glass-active.png",
      "airlock-evidence-binder.png",
      "airlock-live-glass-frozen.png",
    ],
    heroWindowTitle: "AIRLOCK FACTORY · LIVE VENDOR SESSION SUPERVISION",
    heroCaption:
      "Real-time Live Glass supervision: inspect active contractor sessions and trigger Soft-Freeze without dropping controllers.",
    differentiators: [
      {
        num: "01",
        title: "Purdue L1 Safety SIS Lock",
        body: "Enforces proxy-level read-only blocking on Safety Instrumented Systems while preserving full diagnostic visibility for authorized engineers.",
      },
      {
        num: "02",
        title: "10-Min Passive Onboarding",
        body: "Imports existing Claroty, Dragos, Nozomi, or CMDB asset inventories directly into segmented Purdue zones with zero active scanning.",
      },
      {
        num: "03",
        title: "Instant OEM Offboarding",
        body: "Scrubs PLC/HMI firmware uploads for disguised malware and revokes active contractor sessions in under a second via directory sync.",
      },
    ],
    complianceBadges: [
      { code: "IEC 62443 SR 1.1", detail: "Multifactor Zone Access" },
      { code: "IEC 62443 SR 2.8", detail: "Tamper-Evident Replays" },
      { code: "IEC 62443 SR 3.1", detail: "Read-Only SIS Lock" },
      { code: "NIS2 Directive", detail: "Supply-Chain Governance" },
      { code: "ISO 27001 / SOC 2", detail: "Vendor Audit Trail" },
    ],
    howItWorks: [
      {
        step: "01",
        title: "OEM Work Order",
        body: "Machine builder requests access to a specific production cell or engineering station via ServiceNow, Jira, or Airlock.",
      },
      {
        step: "02",
        title: "Plant Manager Gate",
        body: "Controls lead approves a time-boxed window; Safety SIS controllers stay locked to strict read-only diagnostics.",
      },
      {
        step: "03",
        title: "Firmware Scrub & Run",
        body: "PLC and HMI patches pass automated antivirus and file sanitization before the browser-isolated session opens.",
      },
      {
        step: "04",
        title: "Live Watch & Revoke",
        body: "AI Sentinel guards every command and historian query; access and credentials auto-revoke when the shift ends.",
      },
    ],
    chartCandidates: ["chart-deployment-velocity.png", "chart-5yr-tco-escape.png"],
    chartTitle: "Deploy Across Plant Cells in Minutes, Not Quarters",
    chartSubtitle: "Elapsed days from install to audit-ready OEM control and Live Glass protection.",
    chartMetrics: [
      { value: "< 15 min", label: "Sovereign install vs. 120–180 days for legacy PAM" },
      { value: "10 min", label: "Passive Claroty, Dragos & Nozomi Purdue zone import" },
      { value: "90 sec", label: "Right-click 6-gate readiness proof per production asset" },
    ],
    ctaHeadline: "Lock down OEM remote access without slowing lines.",
    ctaSub: "Test Purdue zone isolation and Safety SIS guardrails in the live demo or start a single-plant pilot.",
  },
  {
    slug: "airlock-water-slick",
    productName: "AIRLOCK",
    editionLabel: "WATER",
    domain: "water.eigenia.nl",
    eyebrow: "MUNICIPAL WATER & WASTEWATER UTILITIES · WATER.EIGENIA.NL",
    headline: "Unchecked remote access to chemical dosing HMIs puts public safety and AWIA compliance at risk.",
    positioning:
      "Eigenia Airlock Water puts dual-operator guardrails in front of disinfection controls, connects cellular lift-station RTUs with zero open ports, and automates AWIA §1433 and EPA Sanitary Survey proof.",
    heroCandidates: [
      "airlock-live-glass-frozen.png",
      "airlock-live-glass-active.png",
      "airlock-5-room-home.png",
    ],
    heroWindowTitle: "AIRLOCK WATER · CLEARWELL DOSING SOFT-FREEZE",
    heroCaption:
      "Clearwell dosing session held safe via Soft-Freeze: plant outputs stay steady while operator input is locked.",
    differentiators: [
      {
        num: "01",
        title: "4-Eyes Dosing Guardrail",
        body: "Requires dual-operator approval on disinfection HMIs and pauses unauthorized chlorine, fluoride, or coil setpoint changes in real time.",
      },
      {
        num: "02",
        title: "Cellular Lift-Station Edge",
        body: "Connects remote lift stations, booster pumps, and serial RTUs over outbound encrypted tunnels—eliminating exposed cellular IPs.",
      },
      {
        num: "03",
        title: "Turnkey AWIA & EPA Proof",
        body: "Exports signed session replays, MFA logs, and masked water-quality queries built for municipal budgets and EPA Sanitary Surveys.",
      },
    ],
    complianceBadges: [
      { code: "AWIA §1433", detail: "RRA & ERP Access Controls" },
      { code: "EPA CYB-4", detail: "Sanitary Survey Readiness" },
      { code: "IEC 62443 SR 2.10", detail: "Non-Blocking Audit Trail" },
      { code: "CISA Water", detail: "MFA & Zero Standing Access" },
      { code: "NIST CSF 2.0", detail: "OT Access Governance" },
    ],
    howItWorks: [
      {
        step: "01",
        title: "Scoped Utility Ticket",
        body: "Controls integrator or operator requests temporary access to a treatment HMI or remote lift-station RTU.",
      },
      {
        step: "02",
        title: "Supervisor 4-Eyes Gate",
        body: "Plant superintendent grants MFA-verified approval; high-consequence chemical dosing enforces dual sign-off.",
      },
      {
        step: "03",
        title: "Isolated Airlock Session",
        body: "Browser remote desktop, serial bridge, and masked lab telemetry queries run without exposing plant networks.",
      },
      {
        step: "04",
        title: "Soft-Freeze & EPA Binder",
        body: "Unsafe setpoint changes pause instantly for operator review, sealing signed evidence for EPA Sanitary Surveys.",
      },
    ],
    chartCandidates: ["chart-5yr-tco-escape.png", "chart-tam-sam-som.png"],
    chartTitle: "Enterprise OT Protection Sized for Public-Works Budgets",
    chartSubtitle: "5-Year Loaded TCO vs. legacy enterprise PAM suites ($615K–$1.46M).",
    chartMetrics: [
      { value: "−66% vs Med.", label: "$214K 5-year TCO vs. $635K market median" },
      { value: "4-Eyes", label: "Dual-operator confirmation before chemical dosing writes" },
      { value: "1-Click", label: "AWIA §1433 & EPA Sanitary Survey evidence packages" },
    ],
    ctaHeadline: "Protect Clearwell dosing & lift stations in 30 minutes.",
    ctaSub: "Watch the Clearwell Soft-Freeze simulation live in our sandbox or book a municipal pilot.",
  },
];
