/**
 * Pure configuration and storytelling data for Concept A Nocturnal Cinema heroes,
 * Before/After scrubbers, Live Glass previews, and Cyber Digital Twin (CDT) 3D stages.
 */

export type CommercialVerticalSlug =
  | "electric-coop"
  | "critical-manufacturing"
  | "water-utility";

export type CdtSceneSlug = CommercialVerticalSlug;

export interface LiveGlassPreviewSpec {
  assetTitle: string;
  vendorLine: string;
  activeAction: string;
  frozenAction: string;
  initialSeconds: number;
  standingText: string;
}

export interface BeforeAfterSpec {
  eyebrow: string;
  headline: string;
  lede: string;
  beforeTag: string;
  beforeTitle: string;
  beforeBullets: readonly string[];
  beforeStatLabel: string;
  beforeStatValue: string;
  beforeStatNote: string;
  afterTag: string;
  afterTitle: string;
  afterBullets: readonly string[];
  afterStatLabel: string;
  afterStatValue: string;
  afterStatNote: string;
}

export interface EditorialVignetteSpec {
  eyebrow: string;
  title: string;
  description: string;
  imageSrc: string;
  imageAlt: string;
}

export interface CdtEquipmentNodeSpec {
  id: string;
  label: string;
  zoneLabel: string;
  modelUrl: string;
  position: readonly [number, number, number];
  accentHex: string;
  targetScale: number;
}

export interface CdtCameraChapterSpec {
  id: string;
  shortTag: string;
  title: string;
  subtitle: string;
  pathwayTitle: string;
  pathwayBadge: string;
  cameraPosition: readonly [number, number, number];
  lookAt: readonly [number, number, number];
}

export interface CdtSceneBlueprint {
  slug: CdtSceneSlug;
  tabLabel: string;
  facilityTitle: string;
  cdtSummary: string;
  cdtMetricBadge: string;
  equipment: readonly CdtEquipmentNodeSpec[];
  chapters: readonly CdtCameraChapterSpec[];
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
  defaultCdtScene: CdtSceneSlug;
  liveGlass: LiveGlassPreviewSpec;
  beforeAfter: BeforeAfterSpec;
  vignettesTitle: string;
  vignettesEyebrow: string;
  vignettes: readonly [EditorialVignetteSpec, EditorialVignetteSpec];
}

/** Curated Cyber Digital Twin (CDT) 3D `.glb` scenes grounded in authentic OT equipment models. */
export const CDT_SCENE_BLUEPRINTS: Record<CdtSceneSlug, CdtSceneBlueprint> = {
  "electric-coop": {
    slug: "electric-coop",
    tabLabel: "Grid · Electric Substation",
    facilityTitle: "Substation 04 · Relay House & Transformer Yard",
    cdtSummary:
      "Stream Merkle-chained Airlock session provenance directly into Eigenia Cyber Digital Twin (CDT) to simulate blast-radius and N-1 feeder consequence live.",
    cdtMetricBadge: "NERC CIP-015 · CDT Provenance Active",
    equipment: [
      {
        id: "edge",
        label: "Vendor Switchyard Edge",
        zoneLabel: "Purdue L4 · Vendor",
        modelUrl: "/models/cdt/ot-network-switch.glb",
        position: [-4.4, 0, 0.2],
        accentHex: "#94a3b8",
        targetScale: 1.5,
      },
      {
        id: "airlock",
        label: "Airlock DMZ Relay Broker",
        zoneLabel: "Purdue L3.5 · Airlock",
        modelUrl: "/models/cdt/ot-scada-workstation.glb",
        position: [-1.1, 0, 0.1],
        accentHex: "#e05a10",
        targetScale: 1.8,
      },
      {
        id: "rtac",
        label: "SEL-3555 RTAC & Bay Transformer",
        zoneLabel: "Purdue L2/L0 · Protected OT",
        modelUrl: "/models/cdt/ot-transformer.glb",
        position: [2.7, 0, 0.0],
        accentHex: "#10b981",
        targetScale: 2.3,
      },
      {
        id: "oneway",
        label: "Eigenia OneWay Optical Diode",
        zoneLabel: "Outbound 24/7 Diode",
        modelUrl: "/models/cdt/ot-rtu-unit.glb",
        position: [0.8, 0, -2.6],
        accentHex: "#34d399",
        targetScale: 1.4,
      },
    ],
    chapters: [
      {
        id: "edge",
        shortTag: "01 · VENDOR EDGE",
        title: "FIDO2 + 4-Eyes Auth",
        subtitle: "Zero shared VPN logins",
        pathwayTitle: "Purdue L4 · Vendor Passkey & Work-Order Approval",
        pathwayBadge: "GATE 1–2",
        cameraPosition: [-5.8, 3.8, 6.4],
        lookAt: [-2.8, 0.7, 0.1],
      },
      {
        id: "dmz",
        shortTag: "02 · AIRLOCK DMZ",
        title: "90s Broker + SFTP CDR",
        subtitle: "Hashes every .cid/.scd",
        pathwayTitle: "Purdue L3.5 · Outbound airlock-edge & SFTP Malware Scan",
        pathwayBadge: "GATE 3–4",
        cameraPosition: [-1.2, 4.2, 6.8],
        lookAt: [-0.8, 0.8, 0.0],
      },
      {
        id: "asset",
        shortTag: "03 · SEL-3555 & BAY",
        title: "Soft-Freeze Protection",
        subtitle: "Never bricks relays",
        pathwayTitle: "Purdue L2 · DNP3/IEC 61850 Step-Up Soft-Freeze Guard",
        pathwayBadge: "GATE 5–6",
        cameraPosition: [4.8, 4.0, 6.2],
        lookAt: [2.5, 0.9, 0.0],
      },
      {
        id: "diode",
        shortTag: "04 · ONEWAY DIODE",
        title: "24/7 Outbound Feed",
        subtitle: "0% inbound return path",
        pathwayTitle: "Eigenia OneWay · Continuous G&T SOC & CDT Merkle Sync",
        pathwayBadge: "DIODE ON",
        cameraPosition: [1.6, 5.4, 5.2],
        lookAt: [0.5, 0.5, -1.2],
      },
    ],
  },
  "critical-manufacturing": {
    slug: "critical-manufacturing",
    tabLabel: "Factory · Purdue L1–L4 Cell",
    facilityTitle: "Plant IDMZ · PLC Assembly Cell & GuardLogix SIS",
    cdtSummary:
      "Connect Eigenia Airlock OEM machine-builder sessions straight to your Eigenia Cyber Digital Twin (CDT) to verify downtime risk and NIS2 chain of custody.",
    cdtMetricBadge: "IEC 62443 · CDT Consequence Twin",
    equipment: [
      {
        id: "edge",
        label: "OEM Remote Jump Switch",
        zoneLabel: "Purdue L3.5 · OEM Edge",
        modelUrl: "/models/cdt/ot-network-switch.glb",
        position: [-4.4, 0, 0.2],
        accentHex: "#94a3b8",
        targetScale: 1.5,
      },
      {
        id: "airlock",
        label: "Studio 5000 / EWS Airlock Broker",
        zoneLabel: "Purdue L3 · Airlock DMZ",
        modelUrl: "/models/cdt/ot-plc-cabinet.glb",
        position: [-1.1, 0, 0.1],
        accentHex: "#e05a10",
        targetScale: 1.9,
      },
      {
        id: "line",
        label: "Robotics Conveyor & Safety SIS",
        zoneLabel: "Purdue L2/L1 · Production Line",
        modelUrl: "/models/cdt/ot-belt-conveyor.glb",
        position: [2.8, 0, 0.0],
        accentHex: "#10b981",
        targetScale: 2.5,
      },
      {
        id: "oneway",
        label: "Eigenia OneWay Plant Diode",
        zoneLabel: "Outbound 24/7 Diode",
        modelUrl: "/models/cdt/ot-rtu-unit.glb",
        position: [0.8, 0, -2.6],
        accentHex: "#34d399",
        targetScale: 1.4,
      },
    ],
    chapters: [
      {
        id: "edge",
        shortTag: "01 · OEM VENDOR",
        title: "SCIM 2.0 Passkey Entry",
        subtitle: "Replaces TeamViewer/VPN",
        pathwayTitle: "Purdue L4 · Single-Use Vendor Airlock + Entra/Okta Sync",
        pathwayBadge: "GATE 1–2",
        cameraPosition: [-5.8, 3.8, 6.4],
        lookAt: [-2.8, 0.7, 0.1],
      },
      {
        id: "dmz",
        shortTag: "02 · PLC AIRLOCK",
        title: "EWS RDP + SFTP CDR",
        subtitle: "Blocks disguised binaries",
        pathwayTitle: "Purdue L3.5 · Guacamole Browser RDP & SFTP Malware Quarantine",
        pathwayBadge: "GATE 3–4",
        cameraPosition: [-1.2, 4.2, 6.8],
        lookAt: [-0.8, 0.8, 0.0],
      },
      {
        id: "asset",
        shortTag: "03 · SAFETY SIS",
        title: "Purdue L1 Read-Only Lock",
        subtitle: "Zero $500k/hr halts",
        pathwayTitle: "Purdue L1/L2 · Safety Instrumented System Write Block & Freeze",
        pathwayBadge: "GATE 5–6",
        cameraPosition: [4.8, 4.0, 6.2],
        lookAt: [2.5, 0.8, 0.0],
      },
      {
        id: "diode",
        shortTag: "04 · ONEWAY DIODE",
        title: "24/7 Historian + CDT",
        subtitle: "Zero inbound return path",
        pathwayTitle: "Eigenia OneWay · Outbound AVEVA PI, SOC & CDT Provenance",
        pathwayBadge: "DIODE ON",
        cameraPosition: [1.6, 5.4, 5.2],
        lookAt: [0.5, 0.5, -1.2],
      },
    ],
  },
  "water-utility": {
    slug: "water-utility",
    tabLabel: "Water · Treatment & Lift RTU",
    facilityTitle: "Clearwell Treatment Plant & Chemical Dosing SCADA",
    cdtSummary:
      "Mirror every cellular lift-station RTU and chemical dosing intervention into Eigenia Cyber Digital Twin (CDT) for instant AWIA §1433 & EPA CYB-4 audit clarity.",
    cdtMetricBadge: "AWIA §1433 / EPA CYB-4 · CDT Twin",
    equipment: [
      {
        id: "edge",
        label: "Cellular Lift-Station Gateway",
        zoneLabel: "Purdue L4 · Vendor",
        modelUrl: "/models/cdt/ot-rtu-unit.glb",
        position: [-4.4, 0, 0.2],
        accentHex: "#94a3b8",
        targetScale: 1.5,
      },
      {
        id: "airlock",
        label: "VTScada / Airlock Dosing Gate",
        zoneLabel: "Purdue L3.5 · 4-Eyes Lock",
        modelUrl: "/models/cdt/ot-control-valve.glb",
        position: [-1.1, 0, 0.1],
        accentHex: "#e05a10",
        targetScale: 1.8,
      },
      {
        id: "plant",
        label: "Clearwell Filtration & Dosing Basin",
        zoneLabel: "Purdue L2/L0 · Life-Safety OT",
        modelUrl: "/models/cdt/ot-water-treatment.glb",
        position: [2.7, 0, 0.0],
        accentHex: "#10b981",
        targetScale: 2.5,
      },
      {
        id: "oneway",
        label: "Eigenia OneWay LIMS Diode",
        zoneLabel: "Outbound 24/7 Diode",
        modelUrl: "/models/cdt/ot-network-switch.glb",
        position: [0.8, 0, -2.6],
        accentHex: "#34d399",
        targetScale: 1.4,
      },
    ],
    chapters: [
      {
        id: "edge",
        shortTag: "01 · CELLULAR RTU",
        title: "Outbound TLS/443 Tunnel",
        subtitle: "Zero open cellular IPs",
        pathwayTitle: "Remote Pump & Lift Stations · Outbound airlock-edge Bridge",
        pathwayBadge: "GATE 1–2",
        cameraPosition: [-5.8, 3.8, 6.4],
        lookAt: [-2.8, 0.7, 0.1],
      },
      {
        id: "dmz",
        shortTag: "02 · 4-EYES GATE",
        title: "Chemical Dosing Approval",
        subtitle: "Dual-operator lock",
        pathwayTitle: "Purdue L3.5 · Mandatory Superintendent Sign-Off + LIMS Read-Only",
        pathwayBadge: "GATE 3–4",
        cameraPosition: [-1.2, 4.2, 6.8],
        lookAt: [-0.8, 0.8, 0.0],
      },
      {
        id: "asset",
        shortTag: "03 · CLEARWELL",
        title: "Modbus Coil Protection",
        subtitle: "Blocks chlorine spikes",
        pathwayTitle: "Purdue L2 · Live Setpoint Tampering Guard & Step-Up Soft-Freeze",
        pathwayBadge: "GATE 5–6",
        cameraPosition: [4.8, 4.0, 6.2],
        lookAt: [2.5, 0.8, 0.0],
      },
      {
        id: "diode",
        shortTag: "04 · ONEWAY DIODE",
        title: "24/7 SCADA + CDT Feed",
        subtitle: "Zero inbound return path",
        pathwayTitle: "Eigenia OneWay · Continuous Regional Water Authority & CDT Sync",
        pathwayBadge: "DIODE ON",
        cameraPosition: [1.6, 5.4, 5.2],
        lookAt: [0.5, 0.5, -1.2],
      },
    ],
  },
};

/** Full Concept A storytelling profiles for the commercial hub and each vertical subdomain. */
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
      "When a relay engineer, OEM machine builder, or SCADA contractor needs inside critical operations, give them a single glass airlock in 90 seconds—not permanent VPN keys or a $1.46M CyberArk ELA.",
    primaryCtaLabel: "Explore 3D Cyber Digital Twin",
    secondaryCtaLabel: "See Before & After",
    quietTrustNote:
      "100% Open-Source MPL-2.0 ($0 Software) · Zero Hidden Proprietary Code · Eigenia OneWay + Cyber Digital Twin",
    heroImageSrc: "/images/solutions/airlock-core-hero.png",
    heroImageAlt: "Dark obsidian architectural security airlock corridor with warm Dutch-orange perimeter glass",
    heroVideoSrc: "/media/videos/airlock-core-bg.mp4",
    defaultCdtScene: "electric-coop",
    liveGlass: {
      assetTitle: "Water Plant Clearwell & Substation RTAC",
      vendorLine: "Contractor: M. Lindholm (SCADA OEM) · Approved by Plant Manager",
      activeAction: "Reading process telemetry · Read-Only Guard",
      frozenAction: "Unsafe write command held cleanly · Link alive for review",
      initialSeconds: 18 * 60 + 42,
      standingText: "0% standing creds",
    },
    beforeAfter: {
      eyebrow: "POST-FEB 2026 PANW-CYBERARK ($25B) CONSOLIDATION ESCAPE",
      headline: "Drag to see what changes when you shed $1.46M PAM rent & flat VPNs.",
      lede: "Compare multi-tier legacy PAM ELAs and six-month consulting bloat against 100% open-source Eigenia Airlock + Eigenia OneWay unidirectional telemetry.",
      beforeTag: "BEFORE · LEGACY PAM + FLAT VPN",
      beforeTitle: "Always-on exposure. Forced ELA uplifts.",
      beforeBullets: [
        "Shared vendor VPN credentials open to lateral OT ransomware",
        "7–12% annual PANW/CyberArk uplifts & heavy Windows/SQL estates",
        "Blind session kills risk bricking live relays or halting lines",
        "24/7 inbound port exposure just to ship SCADA or SIEM logs",
      ],
      beforeStatLabel: "LEGACY 5-YR TCO (50 OPERATORS · 250 ASSETS)",
      beforeStatValue: "$1,460,000",
      beforeStatNote: "+ 6 months consulting + closed black-box binaries",
      afterTag: "AFTER · EIGENIA AIRLOCK + ONEWAY DIODE",
      afterTitle: "90-second JIT entry. Zero standing access.",
      afterBullets: [
        "$0 MPL-2.0 software — commission in <15 min on Docker, ~$1K Pi 5 HA, or cloud",
        "Right-click any OT asset to configure & test 6 live gates in 90s",
        "Eigenia OneWay streams 24/7 outbound telemetry with 0% inbound path",
        "Full source inspection, CycloneDX 1.6 SBOMs & AI dependency updates",
      ],
      afterStatLabel: "INDICATIVE COMMISSIONING BENCHMARKS",
      afterStatValue: "$6K – $12K",
      afterStatNote: "Water ~$6K · Co-op ~$10K · Plant ~$12K · Support from $800/mo",
    },
    vignettesEyebrow: "BUILT FOR 2:00 AM ACCOUNTABILITY",
    vignettesTitle: "Human calm above. Surgical Cyber Digital Twin proof underneath.",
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
          "Run Docker Compose ($0 HW), redundant Pi 5 blades (~$1,000), enterprise servers ($7,000+), your own cloud tenant, or dedicated single-tenant cloud—with zero hidden proprietary modules.",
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
      "At 2:14 AM during an ice storm, your relay vendor needs inside SEL-3555 now. Grant a single-use glass airlock in 90 seconds—hold unsafe breaker trips without bricking the relay, and leave zero standing access behind.",
    primaryCtaLabel: "Inspect 3D Substation Twin",
    secondaryCtaLabel: "See Before & After",
    quietTrustNote:
      "100% Open-Source MPL-2.0 ($0 Software) · Co-op Benchmark ~$10,000 Install (~20 Staff, 10 Vendors) + From $800/mo",
    heroImageSrc: "/images/solutions/airlock-grid-hero.png",
    heroImageAlt: "High-voltage electric cooperative substation bay behind dark acoustic glass at dusk",
    heroVideoSrc: "/media/videos/airlock-grid-bg.mp4",
    defaultCdtScene: "electric-coop",
    liveGlass: {
      assetTitle: "Substation 04 · SEL-3555 RTAC",
      vendorLine: "Contractor: Henrik V. (Relay OEM) · Authorized by Co-op GM",
      activeAction: "Reading feeder fault logs · Read-Only Guard",
      frozenAction: "Relay link kept alive · unsafe breaker trip held for GM review",
      initialSeconds: 18 * 60 + 42,
      standingText: "0% standing creds",
    },
    beforeAfter: {
      eyebrow: "NERC CIP-003 / 005 / 010 / 015 WITHOUT $1.46M BLOAT",
      headline: "Drag to see what changes when you shed flat VPNs & PANW-CyberArk ELAs.",
      lede: "Compare a rural distribution co-op trapped in legacy PAM overhead against Eigenia Airlock + Eigenia OneWay outbound telemetry.",
      beforeTag: "BEFORE · LEGACY VPN + ENTERPRISE PAM",
      beforeTitle: "Always-on risk. Six months to deploy.",
      beforeBullets: [
        "Shared substation VPN logins violate CIP-005 intermediate system isolation",
        "7–12% annual PANW/CyberArk ELA uplifts + heavy Windows/SQL fleet",
        "Blind session kills risk bricking SEL protective relays mid-flash",
        "No live link to substation Cyber Digital Twin consequence modeling",
      ],
      beforeStatLabel: "LEGACY 5-YR TCO (50 OPS · 250 ASSETS)",
      beforeStatValue: "$1,460,000",
      beforeStatNote: "+ 6 months consulting + black-box proprietary agents",
      afterTag: "AFTER · EIGENIA AIRLOCK GRID + ONEWAY",
      afterTitle: "90-second JIT entry. Zero inbound ports.",
      afterBullets: [
        "Outbound TLS/443 airlock-edge proxies SSH, EWS RDP & RFC 2217 Serial",
        "Soft-Freeze pauses unsafe DNP3/IEC 61850 actions without dropping link",
        "Eigenia OneWay streams 24/7 telemetry to G&T SOC & CDT with 0% inbound path",
        "100% open MPL-2.0 code + CycloneDX SBOM + proactive AI updates",
      ],
      afterStatLabel: "CO-OP BENCHMARK (~20 STAFF · 10 VENDORS)",
      afterStatValue: "~$10,000",
      afterStatNote: "$0 MPL-2.0 software · Commissioning + From $800/mo support",
    },
    vignettesEyebrow: "DESIGNED FOR CO-OP GMS & RELAY ENGINEERS",
    vignettesTitle: "One calm control room. Any sovereign hardware footprint.",
    vignettes: [
      {
        eyebrow: "FOR GENERAL MANAGERS & SUBSTATION ENGINEERS",
        title: "Glass clarity instead of 400 security alerts.",
        description:
          "Right-click any RTAC or EMS HMI on the Access Map to model 4-eyes approval and prove 6 live safety gates in 90 seconds. NERC CIP-003/005/010/015 evidence bundles export automatically.",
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
    primaryCtaLabel: "Inspect 3D Plant Twin",
    secondaryCtaLabel: "See Before & After",
    quietTrustNote:
      "100% Open-Source MPL-2.0 ($0 Software) · Plant Benchmark ~$12,000 Install (~30 Staff, 10 Vendors) + From $800/mo",
    heroImageSrc: "/images/solutions/airlock-factory-hero.png",
    heroImageAlt: "Dark architectural observation gallery overlooking precision industrial robotics cells",
    heroVideoSrc: "/media/videos/airlock-factory-bg.mp4",
    defaultCdtScene: "critical-manufacturing",
    liveGlass: {
      assetTitle: "Line 03 IDMZ · Studio 5000 OEM EWS",
      vendorLine: "Contractor: K. Weber (Robotics OEM) · Approved by Controls Director",
      activeAction: "Inspecting servo fault tags · Safety SIS Read-Only",
      frozenAction: "PLC download paused safely · production line uninterrupted",
      initialSeconds: 22 * 60 + 15,
      standingText: "0% standing creds",
    },
    beforeAfter: {
      eyebrow: "IEC 62443 & EU NIS2 WITHOUT TEAMVIEWER SPRAWL",
      headline: "Drag to replace OEM AnyDesk & $1.46M PAM bloat with Purdue containment.",
      lede: "Compare exposed OEM jump boxes and multi-month PAM consultants against 90-second IDMZ provisioning and Eigenia OneWay plant historian streaming.",
      beforeTag: "BEFORE · OEM TEAMVIEWER + LEGACY PAM",
      beforeTitle: "Shared passwords. Blind PLC downloads.",
      beforeBullets: [
        "Disguised contractor laptops bridge ransomware straight to Purdue L2",
        "No SFTP firmware CDR scan or read-only lock on GuardLogix SIS",
        "$618k–$1.46M legacy PAM licenses push bloated IT UI onto controls teams",
        "Zero real-time Cyber Digital Twin visibility across cell boundaries",
      ],
      beforeStatLabel: "ONE ACCIDENTAL LINE HALT + LEGACY PAM",
      beforeStatValue: "$500k / hr",
      beforeStatNote: "+ $618k–$1.46M 5-yr incumbent PAM contract",
      afterTag: "AFTER · EIGENIA AIRLOCK FACTORY + ONEWAY",
      afterTitle: "Safety SIS locked. SFTP firmware scanned.",
      afterBullets: [
        "10-minute passive Claroty/Dragos/Nozomi import into PostgreSQL ltree cells",
        "SCIM 2.0 instant OEM kill-switch when contractor rotation ends",
        "Eigenia OneWay streams AVEVA PI & SOC telemetry outbound with zero inbound path",
        "100% open MPL-2.0 code + CycloneDX SBOM + AI dependency updates",
      ],
      afterStatLabel: "PLANT BENCHMARK (~30 STAFF · 10 VENDORS)",
      afterStatValue: "~$12,000",
      afterStatNote: "$0 MPL-2.0 software · Commissioning + From $800/mo support",
    },
    vignettesEyebrow: "BUILT FOR CONTROLS DIRECTORS & PLANT CISOS",
    vignettesTitle: "Zero unapproved firmware touches your line.",
    vignettes: [
      {
        eyebrow: "PASSIVE DISCOVERY TO LIVE ACCESS IN 90S",
        title: "Smaller attack surface, focused operator UI.",
        description:
          "The Manufacturing Sector Pack exposes strictly what plant engineers need—EWS browser RDP/VNC, SFTP CDR quarantine, and GuardLogix SIS locks—removing unnecessary enterprise clutter.",
        imageSrc: "/images/solutions/airlock-factory-hero.png",
        imageAlt: "Precision automated assembly cells seen behind dark industrial gallery glass",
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
    primaryCtaLabel: "Inspect 3D Treatment Twin",
    secondaryCtaLabel: "See Before & After",
    quietTrustNote:
      "100% Open-Source MPL-2.0 ($0 Software) · Water Benchmark ~$6,000 Install (~10 Staff, 5 Vendors) + From $800/mo",
    heroImageSrc: "/images/solutions/airlock-water-hero.png",
    heroImageAlt: "Municipal water treatment clearwell basin seen behind dark architectural glass",
    heroVideoSrc: "/media/videos/airlock-water-bg.mp4",
    defaultCdtScene: "water-utility",
    liveGlass: {
      assetTitle: "Clearwell 01 · Chlorine Dosing HMI",
      vendorLine: "Contractor: R. Alvarez (SCADA Support) · 4-Eyes Approved",
      activeAction: "Monitoring turbidity trends · Setpoints Locked Read-Only",
      frozenAction: "Dosing coil write held cleanly · Clearwell operation unaffected",
      initialSeconds: 16 * 60 + 10,
      standingText: "0% standing creds",
    },
    beforeAfter: {
      eyebrow: "AWIA §1433 & EPA CYB-4 ON PUBLIC-WORKS ECONOMICS",
      headline: "Drag to replace public-IP cellular RTUs & $150k/yr PAM quotes.",
      lede: "Compare exposed lift-station modems and overpriced enterprise PAM against 4-eyes chemical dosing safety and Eigenia OneWay outbound telemetry.",
      beforeTag: "BEFORE · EXPOSED CELLULAR RTUS + PAM BLOAT",
      beforeTitle: "Open pump stations. Unaffordable enterprise fees.",
      beforeBullets: [
        "Cellular lift-station modems exposed or managed with shared passwords",
        "Zero real-time guardrails on chlorine/fluoride Modbus coil writes",
        "$150k+/yr incumbent PAM contracts starve municipal treatment budgets",
        "Manual spreadsheet scraping before every EPA Sanitary Survey CYB-4",
      ],
      beforeStatLabel: "LEGACY 5-YR MUNICIPAL PAM TCO",
      beforeStatValue: "$618,000+",
      beforeStatNote: "+ annual license uplifts + cloud lock-in",
      afterTag: "AFTER · EIGENIA AIRLOCK WATER + ONEWAY",
      afterTitle: "4-eyes dosing gate. Turnkey EPA proof.",
      afterBullets: [
        "Outbound TLS/443 lift-station edge tunnels—zero open cellular IPs",
        "Real-time chemical dosing lock + read-only LIMS water quality SQL proxy",
        "Eigenia OneWay streams SCADA telemetry outbound with 0% inbound risk",
        "100% open MPL-2.0 code + CycloneDX SBOM + AI dependency updates",
      ],
      afterStatLabel: "WATER UTILITY BENCHMARK (~10 STAFF · 5 VENDORS)",
      afterStatValue: "~$6,000",
      afterStatNote: "$0 MPL-2.0 software · Commissioning + From $800/mo support",
    },
    vignettesEyebrow: "BUILT FOR WATER DIRECTORS & SCADA SUPERINTENDENTS",
    vignettesTitle: "Life-safety protection built for municipal budgets.",
    vignettes: [
      {
        eyebrow: "RIGHT-CLICK ONBOARDING IN 90 SECONDS",
        title: "Turnkey AWIA §1433 & EPA CYB-4 audit binders.",
        description:
          "Every remote vendor intervention is linked to a Ticket Desk work order, Passkey/TOTP MFA, signed video replay, and Eigenia Cyber Digital Twin provenance.",
        imageSrc: "/images/solutions/airlock-water-hero.png",
        imageAlt: "Water treatment facility clearwell and filtration gallery at twilight",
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
