/**
 * Authoritative academic manuscript data for the Eigenia Airlock PAM UX & Operations Clarity Whitepaper.
 * Single source of truth consumed by `build_ux_whitepaper.mjs` to generate synchronized HTML, PDF, and DOCX editions.
 */

export const WHITEPAPER_META = {
  docId: "EIG-WP-2026-04",
  version: "Edition 2.8",
  date: "December 2026",
  license: "MPL-2.0 / CC-BY-4.0",
  kicker: "EIGENIA RESEARCH MONOGRAPH · CRITICAL INFRASTRUCTURE HUMAN FACTORS & ACCESS ARCHITECTURE",
  title:
    "From Vault Plumbing to Operations Glass: An Empirical Human-Factors, Cognitive-Load, and Visual Architecture Benchmark of Seven Privileged Access Management Platforms in Critical Infrastructure",
  shortTitle: "From Vault Plumbing to Operations Glass — 7-Platform PAM UX Benchmark",
  authors: "Eigenia Systems & Human-Factors Research Group",
  affiliation: "Eigenia Critical Infrastructure Lab · Planet9V / One_PAM Open-Source Project",
  keywords: [
    "Privileged Access Management (PAM)",
    "Operational Technology (OT) Security",
    "Human Factors & Cognitive Load Theory",
    "Situational Awareness (Endsley Model)",
    "Visual ITIL Workflow Orchestration",
    "OT-Safe Soft-Freeze",
    "IEC 62443 / NERC CIP / NIST SP 800-82",
    "Zero Standing Privileges",
  ],
  abstract:
    "Privileged Access Management (PAM) has become a mandatory control across electric utilities, water treatment plants, chemical manufacturing lines, and transit networks under NERC CIP, IEC 62443, AWIA/EPA, and NIS2. Yet field deployments continue to suffer from shadow VPN workarounds, shared contractor passwords, and unlinked emergency overrides—not primarily because of missing cryptographic primitives, but because of an acute human-factors mismatch between enterprise IT vault interfaces and industrial plant operations. This paper presents an empirical, visual layout and cognitive-load benchmark of seven widely deployed PAM and remote access platforms: CyberArk PVWA / Privilege Cloud, Delinea Secret Server, BeyondTrust Privileged Remote Access (PRA), Claroty xDome Secure Access (SRA), Teleport, JumpServer v4, and Eigenia Airlock (v2.8). Using standardized 1440×900 visual inspections grounded in Sweller’s Cognitive Load Theory, Nielsen’s usability heuristics, and Endsley’s three-level Situational Awareness model, we evaluate each platform across eight operational UX dimensions (40-point composite scale). Our findings reveal a sharp structural divide: legacy enterprise vault platforms expose internal reconciliation and directory plumbing directly to non-specialist supervisors (scoring 15–20/40), cloud-native platforms achieve high visual polish while retaining DevOps-exclusive vocabularies (24/40), and OT-specific remote access incumbents simplify device lists while omitting visual ITIL process modeling and safe live intervention (27/40). By contrast, Eigenia Airlock’s Operations Glass architecture (40/40) abstracts cryptographic vaulting, policy enforcement, and Layer-7 industrial protocol brokering behind plain-language situational posture, a Draw.io-style 8-stage ITIL Process Studio with Watch Live telemetry, single-PIN multi-asset vendor bundling, and OT-Safe Soft-Freeze controls.",
};

export const SCORECARD_DIMENSIONS = [
  { id: "d1", short: "Plumbing Hidden", full: "Technical Plumbing Hidden from Operators" },
  { id: "d2", short: "Live Activity", full: "Live Vendor Activity, Countdown & Alert Clarity" },
  { id: "d3", short: "Visual ITIL", full: "Visual Process / Workflow Builder (No-Code ITIL)" },
  { id: "d4", short: "OT Soft-Freeze", full: "OT-Safe Live Intervention (Soft-Freeze vs. Hard Kill)" },
  { id: "d5", short: "Single-PIN Bundle", full: "Multi-Asset Contractor Experience (Single PIN / Zero VPN)" },
  { id: "d6", short: "Ticket & Audit", full: "Work-Order / Ticket Binding & Audit Visibility" },
  { id: "d7", short: "Multi-View", full: "Multi-View Navigation & Layout Flexibility (Kanban/Cards/List)" },
  { id: "d8", short: "Visual Polish", full: "Modern Visual Polish & Low Cognitive Load" },
];

export const SCORECARD_ROWS = [
  {
    platform: "Eigenia Airlock (v2.8)",
    category: "Operations Glass + Visual ITIL OT PAM (MPL-2.0)",
    highlight: true,
    scores: [5, 5, 5, 5, 5, 5, 5, 5],
    total: 40,
    navDepth: "1–2 levels (Role-segmented)",
    primaryMentalModel: "Live Plant Airlocks, Work Tickets & Visual ITIL Flows",
  },
  {
    platform: "Claroty xDome (SRA)",
    category: "OT Remote Access (Proprietary Cloud SaaS)",
    highlight: false,
    scores: [4, 4, 2, 3, 4, 3, 3, 4],
    total: 27,
    navDepth: "1 level (Flat top bar)",
    primaryMentalModel: "Active Sessions + Ready-to-Connect Device Cards",
  },
  {
    platform: "Teleport",
    category: "Cloud-Native / DevOps Access",
    highlight: false,
    scores: [2, 3, 2, 2, 3, 3, 4, 5],
    total: 24,
    navDepth: "2 levels (Dual SaaS rail)",
    primaryMentalModel: "Cluster Resource Inventory & Infrastructure Bots",
  },
  {
    platform: "JumpServer v4",
    category: "Open-Source IT PAM",
    highlight: false,
    scores: [2, 3, 2, 2, 3, 3, 3, 3],
    total: 21,
    navDepth: "2–3 levels (Org + Module + Sidebar)",
    primaryMentalModel: "IT Account Vault & Password-Rotation Analytics",
  },
  {
    platform: "BeyondTrust PRA",
    category: "Remote Support & Jump Console",
    highlight: false,
    scores: [2, 3, 2, 3, 3, 3, 2, 2],
    total: 20,
    navDepth: "2 levels (Desktop File/Tab + Toolbars)",
    primaryMentalModel: "Remote Helpdesk Screen-Sharing Console",
  },
  {
    platform: "Delinea Secret Server",
    category: "Enterprise Password Vault",
    highlight: false,
    scores: [1, 2, 2, 1, 2, 3, 3, 3],
    total: 17,
    navDepth: "3 levels (Rail + Tree + 9 Tabs)",
    primaryMentalModel: "Hierarchical Password Folder Explorer",
  },
  {
    platform: "CyberArk PVWA",
    category: "Legacy Enterprise Vault PAM",
    highlight: false,
    scores: [1, 2, 1, 2, 2, 3, 2, 2],
    total: 15,
    navDepth: "3+ levels (Classic/Modern split + CPM Drawer)",
    primaryMentalModel: "Vault Safes, Platform IDs & CPM Reconciliation",
  },
];

export const ARCHITECTURE_MATRIX = [
  {
    capability: "Open-Source License & Code Sovereignty",
    airlock: "100% MPL-2.0 (Zero copyleft deps, CycloneDX SBOM)",
    claroty: "Proprietary Closed SaaS",
    teleport: "AGPLv3 / Commercial Enterprise",
    jumpserver: "GPLv3 Core / Proprietary Enterprise",
    delinea: "Proprietary Commercial",
    beyondtrust: "Proprietary Commercial",
    cyberark: "Proprietary Commercial",
  },
  {
    capability: "Visual Drag-and-Drop ITIL Process Studio",
    airlock: "Yes — 8 ITIL Categories + Watch Live Telemetry",
    claroty: "No (Flat Immediate / Scheduled forms)",
    teleport: "No (YAML / Role RBAC Access Requests)",
    jumpserver: "No (Form-based Ticket Rules)",
    delinea: "No (Static Checkout / Approval forms)",
    beyondtrust: "No (Rule-based Jump Policies)",
    cyberark: "No (Master Policy + Dual Control forms)",
  },
  {
    capability: "Layer-7 OT Protocol Brokering",
    airlock: "Modbus TCP, DNP3, OPC-UA, IEC 61850 + Serial RFC 2217",
    claroty: "HTTP/RDP/SSH/VNC via SRA + xDome passive sensor",
    teleport: "SSH, K8s, DB, Web, Windows RDP (IT/Cloud)",
    jumpserver: "SSH, RDP, VNC, DB, Web, K8s (IT-focused)",
    delinea: "RDP, SSH, Web Launchers (IT-focused)",
    beyondtrust: "RDP, SSH, VNC, Web Jump, Vendor Screen Share",
    cyberark: "PSM RDP/SSH/Web/DB (IT-focused)",
  },
  {
    capability: "OT-Safe Live Intervention (Soft-Freeze)",
    airlock: "Native Soft-Freeze (Locks input, holds PLC link alive)",
    claroty: "View / Terminate session",
    teleport: "Moderate / Terminate session",
    jumpserver: "Monitor / Terminate session",
    delinea: "Terminate session",
    beyondtrust: "View / Disable input / Terminate",
    cyberark: "Suspend / Terminate PSM session",
  },
  {
    capability: "Multi-Asset Single-PIN Bundled Vendor Portal",
    airlock: "Yes — 1 Link, 1 6-Digit PIN, 1 Cookie, Equipment Switcher",
    claroty: "Per-device Connect cards inside vendor portal",
    teleport: "Requires Teleport user/SSO login",
    jumpserver: "Requires JumpServer account + Luna workspace",
    delinea: "Requires Secret Server account / Remote Access",
    beyondtrust: "Vendor portal per Jump Group / Rep invite",
    cyberark: "CyberArk Remote Access (Alero) mobile QR",
  },
  {
    capability: "Local Sovereign & Multi-Provider AI Governance",
    airlock: "3-Tier Sentinel + Concierge (Gemini, OpenRouter, DeepSeek, Ollama/vLLM)",
    claroty: "Cloud analytics (xDome)",
    teleport: "Identity Security cloud analytics",
    jumpserver: "Optional Chat Assistant",
    delinea: "Cloud Iris AI analytics",
    beyondtrust: "Cloud Identity Security Insights",
    cyberark: "Cloud CyberArk CORA AI",
  },
  {
    capability: "Turnkey Multi-Sector Live OT Training Labs",
    airlock: "5 Live Docker OT Labs + Malcolm SOC Built-In",
    claroty: "Hosted sales demo only",
    teleport: "Cloud sandbox only",
    jumpserver: "Manual user asset setup",
    delinea: "Hosted trial only",
    beyondtrust: "Hosted trial only",
    cyberark: "Hosted lab / partner training",
  },
];

export const COMPETITOR_TEARDOWNS = [
  {
    id: "cyberark",
    num: "4.1",
    figNum: 1,
    name: "CyberArk PVWA / Privilege Cloud",
    archetype: "Legacy Enterprise Vault Incumbent",
    score: "15 / 40",
    image: "images/comp-01-cyberark.png",
    sourceLabel: "Official CyberArk Self-Hosted PAM Documentation (docs.cyberark.com) [11]",
    caption:
      "Figure 1: Official CyberArk PVWA Modern Interface captured from CyberArk Self-Hosted PAM documentation [11]. Note the top-right '< Back to the old look' toggle, the large dark-blue Central Policy Manager (CPM) operational-state filter banner, Safe/Platform ID columns, and unlabelled status icons.",
    telemetry: {
      navigationDepth: "3+ levels (Classic/Modern UI split + Left Icon Rail + CPM Filter Drawer)",
      exposedJargon:
        "Disabled by CPM, Scheduled for Change, Scheduled for Verification, Scheduled for Reconciliation, Successfully Reconciled, Safe, Platform ID",
      primaryObject: "Privileged Account Row (e.g., DEV-FIN-DB-ADMIN / WinDesktopLocal)",
      liveIntervention: "Hidden under separate Monitoring / PSM tabs; no plain-English OT Soft-Freeze",
    },
    analysis: [
      "CyberArk’s Password Vault Web Access (PVWA) exemplifies the structural legacy of vault-first IT PAM design [11, 12]. Even inside CyberArk’s official 'Modern Interface' documentation, the top-right chrome prominently exposes a '< Back to the old look' escape hatch because core administrative workflows remain split across two incompatible UI generations. From a Nielsen consistency heuristic standpoint [2], forcing operators to maintain dual mental models introduces immediate extraneous cognitive load [1].",
      "More critically for plant and facility operations, nearly 30% of the primary viewport is occupied by an expandable dark-blue filter drawer structured around internal password-engine states ('Disabled by CPM', 'Scheduled for Reconciliation', 'Successfully Reconciled'). Below the banner, the primary work surface is a flat, low-contrast spreadsheet keyed on internal database identifiers ('Safe', 'Platform ID') with unlabelled orange lightning-bolt and prohibition icons alongside muted 'Connect' buttons. A facility supervisor tasked with verifying whether an external ABB or Siemens relay technician is currently inside Substation North—and under which maintenance work order—receives zero immediate situational awareness [3].",
    ],
    strengths:
      "Deep enterprise vault compliance pedigree, broad connector library, and established audit recognition in Fortune 500 IT environments.",
    friction:
      "High extraneous cognitive load; dual classic/modern UI split; exposes CPM vault plumbing directly to end users; lacks visual no-code ITIL workflow modeling and OT-safe live pause.",
  },
  {
    id: "delinea",
    num: "4.2",
    figNum: 2,
    name: "Delinea Secret Server",
    archetype: "Hierarchical Enterprise Password Vault",
    score: "17 / 40",
    image: "images/comp-02-delinea.png",
    sourceLabel: "Official Delinea Secret Server Product Showcase (delinea.com/products/secret-server) [13]",
    caption:
      "Figure 2: Official Delinea Secret Server detail workspace [13]. Illustrates three nested navigation layers (left icon rail, folder hierarchy tree, and 9 horizontal sub-tabs), password compliance/heartbeat pills, and up to four tiny inline micro-action icons per credential field.",
    telemetry: {
      navigationDepth: "3 levels (Primary Rail → Nested Folder Tree → 9 Horizontal Detail Tabs)",
      exposedJargon:
        "Secret template, Remote password changing, Dependencies, External secrets, Heartbeat pending, ConnectAs Variants, QuantumLock",
      primaryObject: "Secret Record (Machine / Username / Password / Notes)",
      liveIntervention: "Passive 'Active sessions (0)' accordion; no live command ticker or Soft-Freeze",
    },
    analysis: [
      "Delinea Secret Server refines enterprise credential storage with clean modern styling and explicit session launcher cues ('RDP launcher (recorded)', 'Open with Remote Access (recorded)') [13, 14]. However, its fundamental information architecture remains a three-tier file explorer for passwords. Operators must traverse a primary left rail ('Secrets', 'Discovery', 'Reports', 'Access', 'Inbox'), a deeply nested folder tree ('Personal Folders', 'Feature Demo Folders', 'Launchers', 'ConnectAs Variants'), and nine horizontal sub-tabs ('Overview', 'Security', 'Audit', 'Remote password changing', 'Dependencies', 'External secrets', 'Sharing', 'Settings', 'Metadata').",
      "Within the 'Details' surface, each attribute row ('Machine', 'Username', 'Password', 'Notes') presents up to four tiny, unlabelled micro-action icons (access control, history/timer, copy, inline edit) directly beside a masked password field with a reveal eye icon. Exposing raw secret plumbing and password heartbeat expiry ('Expired 2 days ago · Last Heartbeat Status: Processing') reinforces a credential-checkout mental model rather than zero-standing, ticket-authorized operational access [7].",
    ],
    strengths:
      "Clear recorded-launcher badges, mature Windows/AD password-changing heartbeat telemetry, and approachable mid-market vault administration.",
    friction:
      "Severe navigation depth (3 tiers + 9 detail tabs); dense unlabelled micro-icons; password-folder mental model unsuited to non-IT facility managers supervising multi-asset vendor maintenance.",
  },
  {
    id: "beyondtrust",
    num: "4.3",
    figNum: 3,
    name: "BeyondTrust Privileged Remote Access (PRA)",
    archetype: "Remote Support & Jump Client Console",
    score: "20 / 40",
    image: "images/comp-03-beyondtrust.png",
    sourceLabel: "Official BeyondTrust PRA Session Overview Documentation (docs.beyondtrust.com) [15]",
    caption:
      "Figure 3: Official BeyondTrust Privileged Remote Access console session view [15]. Orange callouts from BeyondTrust's own documentation highlight dense, unlabelled top-left and top-right icon toolbars layered atop a desktop thick-client frame ('File | Help', closeable session tabs).",
    telemetry: {
      navigationDepth: "2 levels (Desktop File/Help Menu + Session Tabs + Dual Icon Toolbars)",
      exposedJargon:
        "Jump Clients, Jump Groups, Screen Sharing strip, Ctrl+Alt+Del icon, Detach Session Tab",
      primaryObject: "Live Remote Desktop / Screen-Sharing Session Canvas",
      liveIntervention: "Interactive screen-sharing control & terminate 'X', but relies on cryptic icons",
    },
    analysis: [
      "BeyondTrust Privileged Remote Access evolved from enterprise remote-support tooling (formerly Bomgar) and brings proven interactive screen sharing and vendor collaboration [15]. However, direct visual inspection of the official Access Console reveals a distinctly legacy desktop-client ergonomic model: native 'File | Help' menus, closeable tabs ('Home', 'TRESOR2022DC'), and a dark-grey embedded Windows Server Manager frame.",
      "Most notably, BeyondTrust’s own documentation highlights two dense strips of tiny, unlabelled icons in the top-left and top-right corners (representing screen sharing, mouse/keyboard input toggle, Ctrl+Alt+Del, annotations, invite collaborator, multi-monitor switching, fullscreen, and session termination). Per Norman’s affordance and signifier principles [4] and Nielsen’s 'Recognition Rather Than Recall' heuristic [2], unlabelled 16px toolbars force high recall burden during high-stress industrial incidents—precisely when a facility supervisor needs unambiguous plain-English controls ('Pause Safely' vs. 'Emergency Stop').",
    ],
    strengths:
      "Mature interactive remote support, multi-monitor desktop sharing, and strong vendor collaboration workflows.",
    friction:
      "Legacy thick-client desktop aesthetic; steep recall burden on unlabelled icon toolbars; lacks a visual ITIL workflow studio, native Layer-7 OT protocol proxy, and modern multi-view operational boards.",
  },
  {
    id: "claroty",
    num: "4.4",
    figNum: 4,
    name: "Claroty xDome Secure Access (SRA)",
    archetype: "Purpose-Built OT Remote Access SaaS",
    score: "27 / 40",
    image: "images/comp-04-claroty.png",
    sourceLabel: "Official Claroty xDome Secure Access Product Platform (claroty.com/platform/secure-access) [16]",
    caption:
      "Figure 4: Official Claroty xDome Secure Access dashboard [16]. Demonstrates the cleanest incumbent OT layout—flat single-row top navigation, Active Sessions with a green countdown pill (10:10:10), Ready To Connect cards, and My Access Requests—while still showing raw asset codes, raw IPs, and flat request workflows.",
    telemetry: {
      navigationDepth: "1 level (Flat Top Header: Home, Devices, Sessions, Files, Activities, Settings)",
      exposedJargon:
        "Minimal PAM jargon; exposes raw device codes (ECK_PSD_LIMS_SVEOOO) & raw IP URLs",
      primaryObject: "Split Active Session Card + Ready-to-Connect Device Card + Request Feed",
      liveIntervention: "Live timer pill (10:10:10); lacks inline plain-English command feed & Soft-Freeze",
    },
    analysis: [
      "Among all six commercial and open-source incumbents inspected, Claroty xDome Secure Access (formerly SRA) achieves the highest operational UX clarity (27/40) [16]. Its flat single-row top navigation eliminates nested folder trees entirely, and its two-column home layout—pairing 'Active Sessions (1)' with a high-visibility green countdown timer and 'Ready To Connect' device cards on the left against 'My Access Requests (10 Active)' on the right—directly respects Endsley Level-1 perception [3].",
      "Yet closer empirical inspection reveals four consequential operational gaps relative to Eigenia Airlock. First, device cards expose cryptic CMDB codes ('ECK_PSD_LIMS_SVEOOO', 'Ert_ART_TER_RYR_RKOR_FBEV') and raw IP endpoints ('https://167.103.23.253'), diluting human readability. Second, approval workflows remain static 'Immediate Request' and 'Scheduled Request' forms; there is no visual drag-and-drop ITIL process builder for designing multi-stage Approval Group routing, criticality branching, or escalation timers, nor any Watch Live observability canvas. Third, approvers see a session timer rather than a real-time plain-English activity ticker paired with a non-destructive OT-Safe Soft-Freeze control. Fourth, Claroty is a proprietary, closed cloud-tethered platform rather than an inspectable, sovereign MPL-2.0 stack.",
    ],
    strengths:
      "Cleanest incumbent OT navigation depth; strong split-pane home screen pairing active sessions with pending/approved access requests; zero CPM/vault clutter.",
    friction:
      "No visual ITIL process builder or Watch Live studio; cryptic asset codes & raw IPs; no live plain-English command ticker or OT Soft-Freeze; proprietary closed SaaS licensing.",
  },
  {
    id: "teleport",
    num: "4.5",
    figNum: 5,
    name: "Teleport Infrastructure Access",
    archetype: "Modern Cloud-Native & DevOps Access Platform",
    score: "24 / 40",
    image: "images/comp-05-teleport.png",
    sourceLabel: "Official Teleport Web UI Documentation (goteleport.com/docs) [17]",
    caption:
      "Figure 5: Official Teleport Web UI Instance Inventory view [17]. Exemplifies modern SaaS visual polish, crisp typography, compact filter chips (Type, Services, Upgrader, Version), and an Advanced predicate search toggle—while relying heavily on DevOps/SRE infrastructure vocabulary.",
    telemetry: {
      navigationDepth: "2 levels (Clean Primary Icon Rail + Contextual Secondary Section Menu)",
      exposedJargon:
        "Machine & Workload ID, Instance Inventory, Systemd Unit Updater, Join Tokens, Auth Connectors, Trusted Root Clusters, Bot Instance",
      primaryObject: "Infrastructure Resource / Node Table Row with Short Copyable Hash ID",
      liveIntervention: "Live session join/moderation for IT SSH/K8s; no OT Soft-Freeze or PLC guards",
    },
    analysis: [
      "Teleport represents the visual design benchmark of the modern infrastructure access category (earning a 5/5 in Visual Polish) [17]. Its generous whitespace, crisp typography, dual-rail navigation, compact dropdown filter chips ('Type', 'Services', 'Upgrader', 'Version'), and 'Advanced' predicate query toggle demonstrate how cleanly large resource inventories can be filtered without clutter.",
      "However, Teleport’s cognitive model is engineered almost exclusively for cloud-native DevOps, Kubernetes, and Site Reliability Engineering teams. Navigation items such as 'Machine & Workload ID', 'Systemd Unit Updater', 'Join Tokens', 'Auth Connectors', 'Trusted Root Clusters', and 'Bot Instance' create a steep domain-vocabulary barrier for water treatment operators, substation leads, or plant maintenance managers. Furthermore, Teleport provides no drag-and-drop ITIL access workflow designer, no native Layer-7 industrial protocol brokering (Modbus TCP, DNP3, OPC-UA, IEC 61850), no OT-Safe Soft-Freeze state machine, and no zero-account single-PIN bundled vendor portal.",
    ],
    strengths:
      "Industry-leading SaaS visual aesthetics, clean dual-rail hierarchy, compact dropdown filter chips, and fast predicate search at fleet scale.",
    friction:
      "DevOps/Kubernetes-centric vocabulary alien to OT facility managers; no visual ITIL workflow studio, no Layer-7 OT proxies, no OT Soft-Freeze, and no zero-login bundled vendor portal.",
  },
  {
    id: "jumpserver",
    num: "4.6",
    figNum: 6,
    name: "JumpServer v4 (Open-Source PAM)",
    archetype: "Open-Source IT Bastion & Account Vault",
    score: "21 / 40",
    image: "images/comp-06-jumpserver.png",
    sourceLabel: "Official JumpServer v4 GitHub Repository README (github.com/jumpserver/jumpserver) [18]",
    caption:
      "Figure 6: Official JumpServer v4 PAM Dashboard screenshot from the project repository [18]. Displays a clean green global header (Search ⌘K, org switcher, AI button) paired with IT password-rotation analytics charts, minor donut legend overlap, and truncated Risky Account labels.",
    telemetry: {
      navigationDepth: "2–3 levels (Org Switcher + Module Switcher 'PAM' + Categorized Sidebar)",
      exposedJargon:
        "Secret can be changed, Account secret change success/failure, Push accounts, Authorized ke..., Long time pa...",
      primaryObject: "IT Account Hygiene & Secret-Rotation Analytics Dashboard",
      liveIntervention: "Separate Account Sessions view; no live OT Soft-Freeze or visual ITIL canvas",
    },
    analysis: [
      "JumpServer v4 is the most prominent open-source PAM bastion platform, offering broad protocol support, a crisp global header with Command-K search, organization switching, localization, and an embedded AI chat launcher [18].",
      "Visual inspection of its primary PAM Dashboard, however, underscores its IT-vault heritage: the four hero widgets focus on 'Account data' ('Secret can be changed: 134'), 'Task summary', 'Account secret change success/failure', and 'Risky account' bars rather than live operational access windows, matched work tickets, or contractor supervision. Minor polish defects also appear even in its flagship screenshot: the 'Task summary' legend overlaps the lower donut ring, and 'Risky account' y-axis labels truncate mid-word ('Repeated pas...', 'Long time pa...', 'Password exp...', 'Authorized ke...'). JumpServer also lacks a Draw.io-style ITIL workflow studio, OT-Safe Soft-Freeze, bundled single-PIN multi-asset vendor switching, and multi-view Kanban/Cards/List exploration.",
    ],
    strengths:
      "Strong open-source community adoption, Command-K global search, multi-org architecture, and broad IT protocol coverage.",
    friction:
      "Dashboard prioritizes password-change charts over live operational access; visible chart/label clipping; GPLv3/Enterprise licensing split; lacks visual ITIL designer and OT-specific safety controls.",
  },
];

export const AIRLOCK_SHOWCASE = [
  {
    figNum: 7,
    title: "Operations Monitor Home & Recent ITIL Runs Strip",
    route: "/",
    image: "images/airlock-01-home.png",
    caption:
      "Figure 7: Eigenia Airlock (v2.8) Operations Monitor home view at 1440×900. Note the 100% untruncated 'Operations Monitor' header, live supervised window card (Substation North 13.8 kV HMI) with Pause Safely / +15 Min / Close Access Now controls, plain-English live vendor activity stream (Inspecting Feeder 2 breaker 52A telemetry · Allowed), unlinked work-ticket warning banner, and the Recent ITIL Process Runs & Quick Launch strip below.",
    narrative:
      "Airlock’s landing glass operationalizes Endsley’s three levels of Situational Awareness [3] on a single screen: Level 1 (Perception) via live online equipment counts, open airlock count, and verified audit chain status; Level 2 (Comprehension) via plain-English vendor activity paired with automatic Work Ticket correlation alerts ('Attention: No Work Ticket Linked'); and Level 3 (Projection) via explicit countdown timers, one-click 'Pause Safely' (Soft-Freeze), and direct 'Watch Live Studio →' quick-launch shortcuts.",
  },
  {
    figNum: 8,
    title: "Fullscreen Draw.io-Style ITIL OT Access Process Builder (Design Mode)",
    route: "/workflows (Design)",
    image: "images/airlock-02-itil-design.png",
    caption:
      "Figure 8: Eigenia Airlock Fullscreen ITIL OT Access Process Builder (Design Mode). Left sidebar exposes 8 categorized ITIL blocks plus live OT equipment; top bar provides inline Flow Name and Target Zone editing, Undo/Redo, Snap-to-Grid, Horizontal/Vertical Dagre layout, and 75%/100%/Fit zoom; right Card Inspector offers structured Approval Group, Quorum, and Escalation Timer controls with zero raw JSON.",
    narrative:
      "Rather than burying approval rules inside YAML files (Teleport) or nested master-policy tables (CyberArk), Airlock provides a deterministic visual ITIL compiler (`api/src/onepam/workflows/compiler.py`). Operations managers drag categorized blocks across all eight ITIL lifecycle phases—Initiation, Authorization & Routing, Access Window, Delivery, Target Equipment Bundles, Provisioning & 6-Gate Precheck, Notifications & SIEM, and Close-Out & Audit Seal—while save-time validation rejects cyclic graphs (`HTTP 422`) and compiles deterministic min-heap topological execution plans.",
  },
  {
    figNum: 9,
    title: "Watch Live Execution Studio, Delivery Outbox & Merkle Close-Out",
    route: "/workflows (Watch Live)",
    image: "images/airlock-03-itil-watch-live.png",
    caption:
      "Figure 9: Eigenia Airlock Watch Live Execution Studio showing a completed 2-stage ITIL run (Priya → Elena) on 'PLC Vendor Maintenance (Full ITIL 2-Stage)'. Each canvas card displays live badges (Approved 1/1, 45m Window, 6-Gate Ready Certificate, Bundled Assets), while the right panel displays Delivery Outbox receipts (Portal Link, Email, SMS), the single 6-digit PIN (redacted as *** for non-approvers/auditors), and the sealed SHA-256 Merkle close-out hash.",
    narrative:
      "Switching from Design to Watch Live transforms the exact same process diagram into a live telemetry console. As requests progress through sequential Approval Group sign-offs (`priya` in `ot-lead`, then `elena` in `facility-manager`), real 6-gate fail-closed prechecks execute before minting one bundled `/share/{shareId}` link and 6-digit PIN covering multiple OT assets under a single HttpOnly cookie. On completion, one click on 'Complete Close-Out' halts active guards cleanly, drains vaulted credential rotations, auto-closes the work ticket, and seals the Merkle audit chain.",
  },
  {
    figNum: 10,
    title: "Shared 5-View Collection Explorer (Kanban, Cards, List, Small & Large Icons)",
    route: "/tickets · /workspace · /admin/assets",
    image: "images/airlock-04-kanban-explorer.png",
    caption:
      "Figure 10: Eigenia Airlock Work Orders & Ticket Desk powered by the shared CollectionExplorer component. Users switch instantaneously between Kanban, Cards, Sortable List, Small Icons, and Large Icons while filtering by stage, priority, compact Zone/Protocol dropdown chips, or Teleport-style predicate queries (e.g., zone:ot-energy-ems protocol:https).",
    narrative:
      "Different facility roles process operational queues differently: dispatchers prefer Kanban columns, auditors prefer sortable tabular lists, and plant wallboards favor large status tiles. By standardizing a single reusable `CollectionExplorer` across work tickets, equipment inventories, requests, approvals, sessions, and fleet rollups—enhanced with compact `Zone ▾` and `Protocol ▾` dropdown filter chips and predicate search—Airlock eliminates repetitive table-only monotony while preserving muscle memory across every page.",
  },
  {
    figNum: 11,
    title: "Live Session Monitor & OT-Safe Soft-Freeze Intervention",
    route: "/approvals",
    image: "images/airlock-05-approvals-live.png",
    caption:
      "Figure 11: Eigenia Airlock Approvals & Live Sessions console ('Vendor Access & Work Tickets' untruncated at 1440×900). Highlights the Airlock Live Glass paradigm: prominent tabular countdown, LIVE INSIDE PLANT status, READ-ONLY GUARD posture, plain-English live activity ('Reviewing SEL-451 overcurrent relay event log · Safe'), primary 'Pause Safely' (Soft-Freeze) and '+15 Min' buttons, and explicit visual separation of 'Guarded Hard Termination (Emergency Only)'.",
    narrative:
      "Industrial control equipment cannot tolerate arbitrary TCP resets during firmware flashes or relay parameter edits [5, 6]. Airlock encodes this physical safety invariant directly into visual hierarchy: the safe, non-destructive 'Pause Safely' (Soft-Freeze) action and '+15 Min' extension are primary controls, whereas hard disconnection is intentionally separated into a red-bordered 'Guarded Hard Termination (Emergency Only)' zone requiring explicit audit justification.",
  },
  {
    figNum: 12,
    title: "Embedded UX & Operator Clarity Benchmark Inside /compare",
    route: "/compare",
    image: "images/airlock-06-compare-ux.png",
    caption:
      "Figure 12: Live '/compare' page inside Eigenia Airlock showcasing the newly integrated 'UX & Operator Clarity' tab, pairing side-by-side 'Legacy Vault-Centric PAM UX' vs. 'Eigenia Airlock Operations Glass' contrast cards with the interactive 7-platform 8-dimension scorecard.",
    narrative:
      "To make UX transparency verifiable during technical evaluations and design-partner pilots, the empirical 8-dimension scorecard and competitor layout audit are published directly inside Airlock's interactive `/compare` console alongside protocol matrices, CVE attack-surface walls, and 5-year TCO curves.",
  },
];

export const REFERENCES = [
  {
    id: 1,
    text: "J. Sweller, 'Cognitive Load During Problem Solving: Effects on Learning,' Cognitive Science, vol. 12, no. 2, pp. 257–285, Apr. 1988. doi: 10.1207/s15516709cog1202_4.",
  },
  {
    id: 2,
    text: "J. Nielsen, '10 Usability Heuristics for User Interface Design,' Nielsen Norman Group, Apr. 1994 (updated Jan. 2024). Available: https://www.nngroup.com/articles/ten-usability-heuristics/",
  },
  {
    id: 3,
    text: "M. R. Endsley, 'Toward a Theory of Situation Awareness in Dynamic Systems,' Human Factors, vol. 37, no. 1, pp. 32–64, Mar. 1995. doi: 10.1518/001872095779049543.",
  },
  {
    id: 4,
    text: "D. A. Norman, The Design of Everyday Things: Revised and Expanded Edition. New York, NY, USA: Basic Books, 2013.",
  },
  {
    id: 5,
    text: "K. Stouffer, M. Pease, C. Tang, T. Zimmerman, V. Pillitteri, and S. Lightman, 'Guide to Operational Technology (OT) Security,' National Institute of Standards and Technology (NIST), Special Publication 800-82 Rev. 3, Sep. 2023. doi: 10.6028/NIST.SP.800-82r3.",
  },
  {
    id: 6,
    text: "International Electrotechnical Commission (IEC), 'Industrial Communication Networks — Network and System Security — Part 3-3: System Security Requirements and Security Levels,' IEC 62443-3-3:2013.",
  },
  {
    id: 7,
    text: "S. Rose, O. Borchert, S. Mitchell, and S. Connelly, 'Zero Trust Architecture,' National Institute of Standards and Technology (NIST), Special Publication 800-207, Aug. 2020. doi: 10.6028/NIST.SP.800-207.",
  },
  {
    id: 8,
    text: "North American Electric Reliability Corporation (NERC), 'CIP-005-7: Cyber Security — Electronic Security Perimeter(s)' and 'CIP-007-6: System Security Management,' NERC Reliability Standards, 2022–2025.",
  },
  {
    id: 9,
    text: "European Parliament and Council, 'Directive (EU) 2022/2555 on Measures for a High Common Level of Cybersecurity Across the Union (NIS2 Directive),' Official Journal of the European Union, L 333, Dec. 2022.",
  },
  {
    id: 10,
    text: "U.S. Environmental Protection Agency (EPA), 'America's Water Infrastructure Act (AWIA) Section 2013: Risk and Resilience Assessments and Emergency Response Plans,' Public Law 115-270, 2018 (2025–2026 recertification cycle).",
  },
  {
    id: 11,
    text: "CyberArk Software Ltd., 'Privileged Access Manager — Self-Hosted: Explore the PVWA Interface (Modern Interface),' Official Documentation Portal, inspected Dec. 2026. Available: https://docs.cyberark.com/pam-self-hosted/latest/en/content/landing%20pages/lpversion10interface.htm",
  },
  {
    id: 12,
    text: "CyberArk Software Ltd., 'Privilege Cloud Dashboards and Central Policy Manager (CPM) Account States,' Official Documentation, 2025–2026. Available: https://docs.cyberark.com/",
  },
  {
    id: 13,
    text: "Delinea Inc., 'Secret Server Product Overview & Interface Screenshots,' Official Product Page, inspected Dec. 2026. Available: https://delinea.com/products/secret-server",
  },
  {
    id: 14,
    text: "Delinea Inc., 'Secret Server Documentation: Application Dashboard and Navigation Customization,' Official Help Portal, inspected Dec. 2026. Available: https://docs.delinea.com/online-help/secret-server/current/navigation-customization/index.htm",
  },
  {
    id: 15,
    text: "BeyondTrust Corporation, 'Privileged Remote Access (PRA) — Access Console Interface & Session Overview User Guide,' Official Technical Documentation, inspected Dec. 2026. Available: https://docs.beyondtrust.com/pra/docs/session-overview",
  },
  {
    id: 16,
    text: "Claroty Ltd., 'Claroty xDome Secure Access (formerly SRA) — Agentless Secure Remote Access for Cyber-Physical Systems,' Official Platform Page, inspected Dec. 2026. Available: https://www.claroty.com/platform/secure-access",
  },
  {
    id: 17,
    text: "Gravitational Inc. (Teleport), 'Teleport Web UI & Instance Inventory Documentation,' Official Documentation, inspected Dec. 2026. Available: https://goteleport.com/docs/connect-your-client/teleport-clients/web-ui/",
  },
  {
    id: 18,
    text: "FIT2CLOUD / JumpServer Open-Source Project, 'JumpServer v4 Open-Source Privileged Access Management (PAM) Platform & Official UI Screenshots,' GitHub Repository, inspected Dec. 2026. Available: https://github.com/jumpserver/jumpserver",
  },
  {
    id: 19,
    text: "T. J. Williams, 'The Purdue Enterprise Reference Architecture,' Computers in Industry, vol. 24, no. 2–3, pp. 141–158, Sep. 1994. doi: 10.1016/0166-3615(94)90017-5.",
  },
  {
    id: 20,
    text: "A. Adams and M. A. Sasse, 'Users Are Not the Enemy,' Communications of the ACM, vol. 42, no. 12, pp. 40–46, Dec. 1999. doi: 10.1145/322796.322806.",
  },
  {
    id: 21,
    text: "C. Herley, 'So Long, and No Thanks for the Externalities: The Rational Rejection of Security Advice by Users,' in Proc. New Security Paradigms Workshop (NSPW), Oxford, UK, 2009, pp. 133–144. doi: 10.1145/1719030.1719050.",
  },
  {
    id: 22,
    text: "Idaho National Laboratory (INL) & CISA, 'Malcolm: Open-Source Network Traffic Analysis Tool Suite (Zeek, Suricata, Arkime, OpenSearch),' 2024–2026. Available: https://malcolm.fyi/",
  },
  {
    id: 23,
    text: "MITRE Corporation, 'ATT&CK for Industrial Control Systems (ICS) — External Remote Services (T0822) & Valid Accounts (T0859),' v16, 2025. Available: https://attack.mitre.org/matrices/ics/",
  },
  {
    id: 24,
    text: "Eigenia / Planet9V, 'Eigenia Airlock (One_PAM v2.8) Open-Source Control Plane, Deterministic ITIL Policy Compiler, and Platform Capabilities Specification,' GitHub Repository (MPL-2.0), Dec. 2026. Available: https://github.com/Planet9V/One_PAM",
  },
];
