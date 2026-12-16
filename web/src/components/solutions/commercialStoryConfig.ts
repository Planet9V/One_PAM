/**
 * Pure configuration and storytelling data for Concept A Nocturnal Cinema heroes,
 * Swiss PAM + Data Diode engineering diagrams, real Cyber Digital Twin 3D engines,
 * product demo clips, and downloadable whitepaper collateral.
 */

export type CommercialVerticalSlug =
  | "electric-coop"
  | "critical-manufacturing"
  | "water-utility";

export type CdtModelId = "coop-ref-dl" | "brw-ref-001" | "bess-ref-001";

export interface RealCdtModelSpec {
  id: CdtModelId;
  shortLabel: string;
  title: string;
  statsLabel: string;
  embedUrl: string;
  standaloneUrl: string;
  cdtPitch: string;
}

export interface DemoClipSpec {
  id: string;
  title: string;
  description: string;
  videoSrc: string;
}

export interface DownloadableDocumentSpec {
  id: string;
  category: string;
  title: string;
  subtitle: string;
  href: string;
  actionLabel: string;
  external?: boolean;
}

export interface LiveGlassPreviewSpec {
  assetTitle: string;
  vendorLine: string;
  activeAction: string;
  frozenAction: string;
  initialSeconds: number;
  standingText: string;
}

export interface EditorialVignetteSpec {
  eyebrow: string;
  title: string;
  description: string;
  imageSrc: string;
  imageAlt: string;
}

export interface SectorBenchmarkSummary {
  slug: CommercialVerticalSlug | "hub";
  sizingLabel: string;
  installBenchmark: string;
  supportBenchmark: string;
  packName: string;
  scopeSummary: string;
}

export interface CommercialStoryProfile {
  key: "hub" | CommercialVerticalSlug;
  domainHost: string;
  brandTitle: string;
  eyebrow: string;
  headlineLead: string;
  headlineItalic: string;
  heroLede: string;
  primaryCtaLabel: string;
  secondaryCtaLabel: string;
  quietTrustNote: string;
  heroImageSrc: string;
  heroImageAlt: string;
  heroVideoSrc: string;
  defaultCdtModelId: CdtModelId;
  liveGlass: LiveGlassPreviewSpec;
  benchmark: SectorBenchmarkSummary;
  vignettesEyebrow: string;
  vignettesTitle: string;
  vignettes: readonly [EditorialVignetteSpec, EditorialVignetteSpec];
}

/** Authentic standalone Cyber Digital Twin (CDT) 3D full-facility HTML engines. */
export const REAL_CDT_MODELS: readonly RealCdtModelSpec[] = [
  {
    id: "coop-ref-dl",
    shortLabel: "Electric Co-op (PAM + Diode)",
    title: "REF Electric Cooperative · Large Distribution with DER, BESS, PAM (Z5) & Diode (Z6)",
    statsLabel: "Z5 PAM Broker · Z6 Data Diode · Before/After Tour",
    embedUrl: "/cdt-twins/coop-ref-dl/index.html?embed=1",
    standaloneUrl: "/cdt-twins/coop-ref-dl/index.html",
    cdtPitch:
      "Models Zone-5 Airlock PAM and Zone-6 Eigenia OneWay Data Diode directly inside a live utility switchyard, DER & BESS twin.",
  },
  {
    id: "brw-ref-001",
    shortLabel: "Process Plant (136 Assets)",
    title: "REF Process Manufacturing Facility (136 Assets · 106 Interfaces · 18 Fault Paths)",
    statsLabel: "136 Assets · 106 Interfaces · 31 Network Nodes",
    embedUrl: "/cdt-twins/brw-ref-001/brw-ref-001-animated.html?embed=1",
    standaloneUrl: "/cdt-twins/brw-ref-001/brw-ref-001-animated.html",
    cdtPitch:
      "Streams Merkle-chained Airlock OEM session provenance directly onto industrial plant equipment and fault trees.",
  },
  {
    id: "bess-ref-001",
    shortLabel: "Utility BESS & Grid (195 Assets)",
    title: "REF Utility Battery Storage & Substation Control (195 Assets · 458 Interfaces)",
    statsLabel: "195 Assets · 458 Interfaces · 15 VLANs",
    embedUrl: "/cdt-twins/bess-ref-001/bess-ref-001-animated.html?embed=1",
    standaloneUrl: "/cdt-twins/bess-ref-001/bess-ref-001-animated.html",
    cdtPitch:
      "Proves how outbound-only telemetry keeps battery & water SCADA observable 24/7 while inbound access remains zero-standing.",
  },
];

/** Real captured Airlock application video clips stored under web/public/media/videos/. */
export const DEMO_VIDEO_CLIPS: readonly DemoClipSpec[] = [
  {
    id: "live-glass-freeze",
    title: "Airlock Live Glass · Pause Safely (Soft-Freeze) & +15 Min",
    description:
      "Actual capture from demo.eigenia.nl showing an operator holding an active OT command safely without dropping the PLC/relay socket, then extending cleanly.",
    videoSrc: "/media/videos/demo-live-glass-freeze.mp4",
  },
  {
    id: "access-map-wizard",
    title: "Access Map & Choke Points · 90-Second Right-Click Provisioning",
    description:
      "Right-click any OT asset on the blast-radius graph to model 4-eyes approval paths, run all 6 live readiness gates, and eliminate standing credentials.",
    videoSrc: "/media/videos/demo-access-map.mp4",
  },
];

/** Downloadable executive collateral & Jim McKenney research whitepapers. */
export const DOWNLOADABLE_LIBRARY_ITEMS: readonly DownloadableDocumentSpec[] = [
  {
    id: "pam-ux-whitepaper-pdf",
    category: "ACADEMIC BENCHMARK · v2.8 (23 PAGES · PDF)",
    title: "From Vault Plumbing to Operations Glass: 7-Platform PAM UX Benchmark (PDF)",
    subtitle:
      "Full 23-page academic monograph with 12 real UI screenshots (CyberArk, Delinea, BeyondTrust, Claroty, Teleport, JumpServer vs. Airlock), 8-dimension scorecard & 24 IEEE citations.",
    href: "/whitepapers/PAM-UX-and-Operations-Clarity-Whitepaper.pdf",
    actionLabel: "Download 23-Page PDF",
  },
  {
    id: "pam-ux-whitepaper-docx",
    category: "ACADEMIC BENCHMARK · WORD DOCX",
    title: "7-Platform PAM UX Benchmark Whitepaper (Editable Word DOCX)",
    subtitle:
      "Native Microsoft Word monograph with all 12 embedded high-resolution UI figures, scorecard tables, and complete 24-entry bibliography for executive review.",
    href: "/whitepapers/PAM-UX-and-Operations-Clarity-Whitepaper.docx",
    actionLabel: "Download Word DOCX",
  },
  {
    id: "pam-ux-whitepaper-html",
    category: "ACADEMIC BENCHMARK · INTERACTIVE HTML",
    title: "7-Platform PAM UX Benchmark Whitepaper (Browser HTML Edition)",
    subtitle:
      "Standalone browser monograph with clickable Table of Contents, inline SVG architecture & score charts, and jump-linked citations [1]–[24].",
    href: "/whitepapers/PAM-UX-and-Operations-Clarity-Whitepaper.html",
    actionLabel: "Open HTML Monograph",
  },
  {
    id: "spec-v26",
    category: "PRODUCT SPEC SHEET · v2.6 (2 PAGES)",
    title: "Eigenia Airlock v2.6 Technical Specification",
    subtitle:
      "Protocols (SSH/SFTP AV/CDR, RDP, Serial, Modbus/DNP3/OPC-UA/IEC 61850), 5 deployments, MPL-2.0 SBOM & verified benchmarks.",
    href: "/downloads/Eigenia-Airlock-v2.6-Technical-Specification.pdf",
    actionLabel: "Download PDF",
  },
  {
    id: "brochure-v26",
    category: "EXECUTIVE SALES BROCHURE · v2.6 (4 PAGES)",
    title: "Eigenia Airlock v2.6 Product & Sales Brochure",
    subtitle:
      "Role-first operator workflow, focused Utilities/Manufacturing/Transit/Water packs, Soft-Exits, OneWay Diode & service economics.",
    href: "/downloads/Eigenia-Airlock-v2.6-Product-Sales-Brochure-4Page.pdf",
    actionLabel: "Download PDF",
  },
  {
    id: "diode-pam-sheet",
    category: "ARCHITECTURE BRIEF · 3 PAGES",
    title: "Data Diode + PAM: Two Paths That Never Meet",
    subtitle:
      "Engineering reference: 'Data leaves by physics, people enter by appointment' — how Eigenia OneWay and Airlock isolate suppliers.",
    href: "/downloads/Eigenia-Diode-PAM-Architecture-Sheet.pdf",
    actionLabel: "Download PDF",
  },
  {
    id: "pam-comparison-wp",
    category: "RESEARCH WHITEPAPER · JIM MCKENNEY",
    title: "PAM Comparison Whitepaper (With Airlock): 5-Yr TCO & Risk",
    subtitle:
      "Line-by-line cost, CVE, CISA KEV & physical-safety comparison across CyberArk (PANW), BeyondTrust, Teleport, Delinea & Claroty.",
    href: "/downloads/PAM-Comparison-Whitepaper-With-Airlock-Jim-McKenney.pdf",
    actionLabel: "Download PDF",
  },
  {
    id: "pam-vendor-neutral-wp",
    category: "VENDOR-NEUTRAL EDITION · JIM MCKENNEY",
    title: "PAM Comparison Whitepaper (Vendor-Neutral Edition)",
    subtitle:
      "Side-by-side platform benchmark, five-year total cost analysis, and operational risk matrix without Airlock row.",
    href: "/downloads/PAM-Comparison-Whitepaper-Without-Airlock-Jim-McKenney.pdf",
    actionLabel: "Download PDF",
  },
  {
    id: "complexity-idiot-index",
    category: "RESEARCH WHITEPAPER · JIM MCKENNEY",
    title: "The Complexity Idiot Index: Commodity Floor vs. Legacy Rent",
    subtitle:
      "First-principles economic derivation showing how legacy PAM inflates 8x–18x above underlying infrastructure reality.",
    href: "/downloads/Complexity-Idiot-Index-Whitepaper-Jim-McKenney.pdf",
    actionLabel: "Download PDF",
  },
  {
    id: "interactive-wp",
    category: "INTERACTIVE 9-SECTION PAPER",
    title: "Interactive Web Whitepaper: The Architecture of Privileged Access",
    subtitle:
      "Explore interactive TCO charts, CVE tables, Soft-Exit simulations, and architectural derivations directly in your browser.",
    href: "/whitepaper",
    actionLabel: "Read Interactive Edition",
    external: false,
  },
];

/** Complete Concept A + Warm Editorial stories for hub and all 3 commercial sectors. */
export const COMMERCIAL_STORIES: Record<
  "hub" | CommercialVerticalSlug,
  CommercialStoryProfile
> = {
  hub: {
    key: "hub",
    domainHost: "airlock.eigenia.nl",
    brandTitle: "Eigenia Airlock",
    eyebrow: "SOVEREIGN OT & IT PAM · UTILITIES · MANUFACTURING · TRANSIT · WATER",
    headlineLead: "Protect what keeps the lights and water on—",
    headlineItalic: "without vendor lock-in.",
    heroLede:
      "Data leaves by physics. People enter by appointment. Give engineers and suppliers a single glass airlock in 90 seconds—backed by real Cyber Digital Twin proof, zero standing credentials, and $0 MPL-2.0 software.",
    primaryCtaLabel: "Explore Architecture & Diagrams",
    secondaryCtaLabel: "Walk 3D Cyber Digital Twin",
    quietTrustNote:
      "Runs inside your own network · $0 software license forever · Failover in under 30 seconds",
    heroImageSrc: "/images/solutions/airlock-core-hero.png",
    heroImageAlt:
      "Dark obsidian architectural security airlock corridor with warm Dutch-orange perimeter glass",
    heroVideoSrc: "/media/videos/airlock-core-bg.mp4",
    defaultCdtModelId: "coop-ref-dl",
    liveGlass: {
      assetTitle: "Water Plant Clearwell & Substation RTAC",
      vendorLine: "Contractor: M. Lindholm (SCADA OEM) · Approved by Plant Manager",
      activeAction: "Reading process telemetry · Read-Only Guard",
      frozenAction: "Unsafe write command held cleanly · Link alive for review",
      initialSeconds: 18 * 60 + 42,
      standingText: "0% standing creds",
    },
    benchmark: {
      slug: "hub",
      sizingLabel: "Scoped to real OT & operations-supporting apps",
      installBenchmark: "$6,000 – $12,000",
      supportBenchmark: "From $800 / mo",
      packName: "Utilities · Manufacturing · Transit · Water Packs",
      scopeSummary:
        "Indicative installation across sectors (Water ~$6K / ~10 staff, 5 vendors; Co-op ~$10K / ~20 staff, 10 vendors; Manufacturing ~$12K / ~30 staff, 10 vendors). Software license is always $0 (MPL-2.0).",
    },
    vignettesEyebrow: "BUILT FOR 2:00 AM ACCOUNTABILITY",
    vignettesTitle: "Human calm above. Surgical engineering proof underneath.",
    vignettes: [
      {
        eyebrow: "PLAIN-ENGLISH LIVE GLASS",
        title: "Anyone on shift understands it in three seconds.",
        description:
          "Plant managers never see cryptic PAM jargon—just who is connected, a ticking countdown, what they are touching, and two tactile safety controls: Pause Safely (Soft-Freeze) and +15 Min.",
        imageSrc: "/images/solutions/grid-control-room.jpg",
        imageAlt: "Modern substation control room overlooking rural twilight transformer yard",
      },
      {
        eyebrow: "OWN YOUR HARDWARE & CODE",
        title: "From ~$1K rack-mounted dual Pi 5 HA to dedicated cloud.",
        description:
          "Run Docker ($0 HW), redundant Pi 5 blades (~$1,000), enterprise servers ($7,000+), your own cloud tenant, or dedicated single-tenant cloud—zero hidden proprietary code.",
        imageSrc: "/images/solutions/sovereign-rack-appliance.jpg",
        imageAlt: "1U anodized dual-node Raspberry Pi 5 rack appliance with fiber telemetry link",
      },
    ],
  },
  "electric-coop": {
    key: "electric-coop",
    domainHost: "grid.eigenia.nl",
    brandTitle: "Eigenia Airlock Grid",
    eyebrow: "ELECTRIC COOPERATIVES · MUNIS · G&T FLEETS",
    headlineLead: "Your substation shouldn't belong to",
    headlineItalic: "your vendor.",
    heroLede:
      "At 2:14 AM during an ice storm, your relay vendor needs inside SEL-3555 now. Grant a single-use glass airlock in 90 seconds—hold unsafe breaker trips without bricking the relay, and stream 24/7 outbound data via Eigenia OneWay.",
    primaryCtaLabel: "Inspect 3D Co-op Cyber Twin",
    secondaryCtaLabel: "View Diode + PAM Architecture",
    quietTrustNote:
      "Runs inside your own network · $0 software license forever · Failover in under 30 seconds",
    heroImageSrc: "/images/solutions/airlock-grid-hero.png",
    heroImageAlt: "High-voltage electric cooperative substation bay behind dark acoustic glass at dusk",
    heroVideoSrc: "/media/videos/airlock-grid-bg.mp4",
    defaultCdtModelId: "coop-ref-dl",
    liveGlass: {
      assetTitle: "Substation 04 · SEL-3555 RTAC",
      vendorLine: "Contractor: Henrik V. (Relay OEM) · Authorized by Co-op GM",
      activeAction: "Reading feeder fault logs · Read-Only Guard",
      frozenAction: "Relay link kept alive · unsafe breaker trip held for GM review",
      initialSeconds: 18 * 60 + 42,
      standingText: "0% standing creds",
    },
    benchmark: {
      slug: "electric-coop",
      sizingLabel: "Typical Co-op (~20 employees · 10 vendors)",
      installBenchmark: "~$10,000",
      supportBenchmark: "From $800 / mo",
      packName: "Electric Co-op Utilities Pack (minimal attack surface)",
      scopeSummary:
        "Scoped to substation EMS/SCADA, SEL RTACs, protective relays, DERMS & operations-supporting apps. Software license is always $0 (MPL-2.0)—we only charge for commissioning and ongoing support.",
    },
    vignettesEyebrow: "DESIGNED FOR CO-OP GMS & RELAY ENGINEERS",
    vignettesTitle: "One calm control room. Any sovereign hardware footprint.",
    vignettes: [
      {
        eyebrow: "FOR GENERAL MANAGERS & SUBSTATION ENGINEERS",
        title: "Glass clarity instead of 400 security alerts.",
        description:
          "Right-click any RTAC or EMS HMI on the Access Map to model 4-eyes approval and prove 6 live safety gates in 90 seconds. NERC CIP-003/005/010/015 audit bundles export automatically.",
        imageSrc: "/images/solutions/grid-control-room.jpg",
        imageAlt: "Modern substation control room overlooking rural twilight transformer yard",
      },
      {
        eyebrow: "FIVE SOVEREIGN DEPLOYMENTS",
        title: "From ~$1K dual Pi 5 rack HA to dedicated cloud.",
        description:
          "Run Docker ($0 HW), redundant dual Raspberry Pi 5 rack HA (~$1,000), redundant servers ($7,000+), your own cloud tenant, or an unshared single-tenant cloud—with zero hidden code.",
        imageSrc: "/images/solutions/sovereign-rack-appliance.jpg",
        imageAlt: "1U anodized dual-node Raspberry Pi 5 rack appliance with glowing fiber diode",
      },
    ],
  },
  "critical-manufacturing": {
    key: "critical-manufacturing",
    domainHost: "factory.eigenia.nl",
    brandTitle: "Eigenia Airlock Factory",
    eyebrow: "CRITICAL & PRECISION MANUFACTURING · PURDUE L0–L4",
    headlineLead: "Let OEMs fix the line—",
    headlineItalic: "without owning your plant.",
    heroLede:
      "When a robotics cell stops at 3:00 AM, every hour costs $50k–$500k. Give OEM engineers 90-second browser access into Studio 5000 or TIA Portal while GuardLogix Safety SIS stays hardware-locked read-only.",
    primaryCtaLabel: "Inspect 3D Plant Cyber Twin",
    secondaryCtaLabel: "View Diode + PAM Architecture",
    quietTrustNote:
      "Runs inside your own network · $0 software license forever · Failover in under 30 seconds",
    heroImageSrc: "/images/solutions/airlock-factory-hero.png",
    heroImageAlt:
      "Dark architectural observation gallery overlooking precision industrial robotics cells",
    heroVideoSrc: "/media/videos/airlock-factory-bg.mp4",
    defaultCdtModelId: "brw-ref-001",
    liveGlass: {
      assetTitle: "Line 03 IDMZ · Studio 5000 OEM EWS",
      vendorLine: "Contractor: K. Weber (Robotics OEM) · Approved by Controls Director",
      activeAction: "Inspecting servo fault tags · Safety SIS Read-Only",
      frozenAction: "PLC download paused safely · production line uninterrupted",
      initialSeconds: 22 * 60 + 15,
      standingText: "0% standing creds",
    },
    benchmark: {
      slug: "critical-manufacturing",
      sizingLabel: "Typical Plant (~30 employees · 10 vendors)",
      installBenchmark: "~$12,000",
      supportBenchmark: "From $800 / mo",
      packName: "Manufacturing Sector Pack (Purdue L1–L4 + Safety SIS Lock)",
      scopeSummary:
        "Scoped to SCADA/HMI, DCS/PLC EWS, SFTP firmware AV/CDR staging, AVEVA PI historians & operations-supporting apps. Software license is always $0 (MPL-2.0).",
    },
    vignettesEyebrow: "BUILT FOR CONTROLS DIRECTORS & PLANT CISOS",
    vignettesTitle: "Zero unapproved firmware touches your line.",
    vignettes: [
      {
        eyebrow: "PURDUE CONTAINMENT WITHOUT BLOAT",
        title: "Smaller attack surface, focused operator UI.",
        description:
          "The Manufacturing Pack exposes strictly what plant engineers use—EWS browser RDP/VNC, SFTP CDR quarantine, and GuardLogix SIS locks—removing unnecessary enterprise clutter.",
        imageSrc: "/images/solutions/factory-control-room.jpg",
        imageAlt: "Precision manufacturing engineering gallery overlooking robotic cells at twilight",
      },
      {
        eyebrow: "FIVE SOVEREIGN DEPLOYMENTS",
        title: "Run on your plant floor or dedicated private cloud.",
        description:
          "Deploy Docker ($0 HW), ~$1K redundant Raspberry Pi 5 rack HA, $7K+ enterprise servers, your own cloud tenant, or an isolated unshared cloud connected straight to your CDT.",
        imageSrc: "/images/solutions/sovereign-rack-appliance.jpg",
        imageAlt: "1U anodized dual-node Raspberry Pi 5 rack appliance with glowing fiber diode",
      },
    ],
  },
  "water-utility": {
    key: "water-utility",
    domainHost: "water.eigenia.nl",
    brandTitle: "Eigenia Airlock Water",
    eyebrow: "MUNICIPAL WATER & WASTEWATER UTILITIES",
    headlineLead: "Never gamble chemical dosing on",
    headlineItalic: "a shared password.",
    heroLede:
      "Public works teams protect drinking water—on municipal budgets. Put 4-eyes approval in front of every chlorine setpoint and cellular lift-station RTU, ready for AWIA §1433 and EPA Sanitary Surveys.",
    primaryCtaLabel: "Inspect 3D Utility Cyber Twin",
    secondaryCtaLabel: "View Diode + PAM Architecture",
    quietTrustNote:
      "Runs inside your own network · $0 software license forever · Failover in under 30 seconds",
    heroImageSrc: "/images/solutions/airlock-water-hero.png",
    heroImageAlt: "Municipal water treatment clearwell basin seen behind dark architectural glass",
    heroVideoSrc: "/media/videos/airlock-water-bg.mp4",
    defaultCdtModelId: "bess-ref-001",
    liveGlass: {
      assetTitle: "Clearwell 01 · Chlorine Dosing HMI",
      vendorLine: "Contractor: R. Alvarez (SCADA Support) · 4-Eyes Approved",
      activeAction: "Monitoring turbidity trends · Setpoints Locked Read-Only",
      frozenAction: "Dosing coil write held cleanly · Clearwell operation unaffected",
      initialSeconds: 16 * 60 + 10,
      standingText: "0% standing creds",
    },
    benchmark: {
      slug: "water-utility",
      sizingLabel: "Typical Water Utility (~10 employees · 5 vendors)",
      installBenchmark: "~$6,000",
      supportBenchmark: "From $800 / mo",
      packName: "Water Utility Sector Pack (4-Eyes Dosing + Lift-Station Edge)",
      scopeSummary:
        "Scoped to treatment SCADA, chlorine/fluoride dosing HMIs, cellular lift-station RTUs, LIMS SQL & operations-supporting apps. Software license is always $0 (MPL-2.0).",
    },
    vignettesEyebrow: "BUILT FOR WATER DIRECTORS & SCADA SUPERINTENDENTS",
    vignettesTitle: "Life-safety protection built for municipal budgets.",
    vignettes: [
      {
        eyebrow: "RIGHT-CLICK ONBOARDING IN 90 SECONDS",
        title: "Turnkey AWIA §1433 & EPA CYB-4 audit binders.",
        description:
          "Every remote vendor intervention is linked to a Ticket Desk work order, Passkey/TOTP MFA, signed video replay, and Eigenia Cyber Digital Twin provenance.",
        imageSrc: "/images/solutions/water-control-room.jpg",
        imageAlt: "Municipal water treatment SCADA control room overlooking filtration hall",
      },
      {
        eyebrow: "FIVE SOVEREIGN DEPLOYMENTS",
        title: "Fits inside any municipal pump room or regional cloud.",
        description:
          "Run Docker ($0 HW), ~$1K dual Raspberry Pi 5 rack HA inside your SCADA panel, $7K+ dual servers, your own municipal cloud, or a dedicated unshared regional authority space.",
        imageSrc: "/images/solutions/sovereign-rack-appliance.jpg",
        imageAlt: "1U anodized dual-node Raspberry Pi 5 rack appliance with fiber telemetry link",
      },
    ],
  },
};
