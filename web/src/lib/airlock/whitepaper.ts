/**
 * The Airlock whitepaper as data: every figure, table row, price, CVE and reference of
 * "The Architecture of Privileged Access: Cost, Risk, and Physical Safety Across Modern PAM.
 * With Eigenia Airlock" (Jim McKenney, November 2026; HTML and PDF of 30 Nov 2026 in
 * One_PAM/docs/whitepaper-pam-incumbents). One source for /airlock, /platform/airlock,
 * /airlock/whitepaper and the PDF, so they cannot disagree (plan notes/2026-12-03/airlock).
 *
 * Owner rulings (3 Dec 2026): the With Airlock edition is the only source of page content;
 * every competitor sits beside Airlock with its cited prices, bands and CVEs. Text is the
 * paper's, except BeyondTrust feature names, written as "endpoint clients" and "virtual
 * workspaces" (owner: no jump wording). Figures are never typed twice: totals, multiples,
 * variances and year curves are derived here and checked against the paper in tests.
 */

import { times, usd } from "./format";

export type PlatformId = "airlock" | "diy" | "delinea" | "beyondtrust" | "teleport" | "claroty" | "cyberark";
export type RefId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18;

export const PAPER = {
  title: "The Architecture of Privileged Access: Cost, Risk, and Physical Safety Across Modern PAM",
  subtitle: "With Eigenia Airlock",
  author: "Jim McKenney, MBA, BE, BA, GPEN, GSNA",
  published: "November 2026",
  /** The served With Airlock PDF is the v2.2 edition (its cover: "December, 2026 (v2.2 edition)"). */
  edition: "December 2026 (v2.2 edition)",
  pages: 9,
  evidence: "Codebase and SBOM audits, NVD and CISA KEV, vendor sizing documents and a five-year TCO model",
  basis: { operators: 50, assets: 250, fteLoadedPerYear: 150_000 },
} as const;

/** The two published PDFs as served from /downloads/ (owner 3 Dec: With Airlock for everything; Without Airlock as a download only). Pages and bytes: lib/downloads.ts AIRLOCK_DOWNLOADS. */
export const PAPER_PDFS = {
  withAirlock: { file: "Eigenia-Airlock-PAM-Whitepaper-v2.2-With-Airlock.pdf", edition: "With Eigenia Airlock" },
  vendorNeutral: { file: "Eigenia-PAM-Whitepaper-Vendor-Neutral-Edition.pdf", edition: "Vendor-neutral edition" },
} as const;

/**
 * Airlock's price (owner, 3 Dec 2026): from $10,000 to install, based on an average of 8 remote connections, then about
 * $800 a month for maintenance. It replaces the paper's Airlock row ($25k licence, $8k setup, $100k renewals: $214k) in
 * every display. Service calls after setup are part of the monthly maintenance, so no in-house admin time is modelled
 * (owner, 3 Dec 2026); the buyer's own hosts ($6k) stay as the paper models them.
 */
export const AIRLOCK_PRICING = { install: 10_000, monthly: 800, remoteConnections: 8, serviceCallsIncluded: true, asOf: "2026-12-03" } as const;

export type Platform = { id: PlatformId; name: string; short: string; architecture: 1 | 2 | 3 | 4 | 5; driver: string; refs: RefId[] };

/** Figure 1 order (cheapest first) with each platform's primary cost and architecture driver. */
export const PLATFORMS: Platform[] = [
  { id: "airlock", name: "Eigenia Airlock", short: "Airlock", architecture: 5, driver: `$${AIRLOCK_PRICING.install / 1000}k install + $${AIRLOCK_PRICING.monthly}/mo, service calls included`, refs: [1] },
  { id: "diy", name: "DIY OpenSSH + Guacamole", short: "DIY OpenSSH", architecture: 4, driver: "No OT guardrails, 0.30 FTE manual toil", refs: [18] },
  { id: "delinea", name: "Delinea Secret Server", short: "Delinea", architecture: 1, driver: "Windows and MSSQL tax plus tiers, 0.35 FTE", refs: [8] },
  { id: "beyondtrust", name: "BeyondTrust PRA", short: "BeyondTrust", architecture: 2, driver: "Named seats, ATLAS tier and 4-7% uplift", refs: [7] },
  { id: "teleport", name: "Teleport Enterprise", short: "Teleport", architecture: 4, driver: "MAU and TPR meters, Auth and Proxy cluster", refs: [17, 18] },
  { id: "claroty", name: "Claroty xDome SRA", short: "Claroty", architecture: 3, driver: "Site bundles and managed OT asset tiers", refs: [11] },
  { id: "cyberark", name: "CyberArk PAM", short: "CyberArk", architecture: 1, driver: "SI setup (20-100%), 1.0 FTE and 7-8% uplift", refs: [3, 4] },
];

export const platform = (id: PlatformId) => PLATFORMS.find((p) => p.id === id)!;

/** The paper's own Airlock row, kept for the record; no page shows it. */
export const PAPER_AIRLOCK_ROW = { y1Licence: 25_000, y1Si: 8_000, y2to5Renewals: 100_000, infra5y: 6_000, fte5y: 75_000 } as const;

/** Table 2: normalized five-year cost model (USD). The floor is not a platform. */
export type CostRow = { y1Licence: number; y1Si: number; y2to5Renewals: number; infra5y: number; fte5y: number };
export const FLOOR: CostRow & { name: string; driver: string } = {
  name: "Commodity Primitives Floor",
  driver: "Bare Linux, PostgreSQL and crypto, no SLA",
  y1Licence: 0, y1Si: 0, y2to5Renewals: 0, infra5y: 6_000, fte5y: 75_000,
};
export const COSTS: Record<PlatformId, CostRow> = {
  airlock: { y1Licence: AIRLOCK_PRICING.monthly * 12, y1Si: AIRLOCK_PRICING.install, y2to5Renewals: AIRLOCK_PRICING.monthly * 48, infra5y: 6_000, fte5y: 0 },
  diy: { y1Licence: 0, y1Si: 15_000, y2to5Renewals: 0, infra5y: 6_000, fte5y: 225_000 },
  delinea: { y1Licence: 55_000, y1Si: 25_000, y2to5Renewals: 240_000, infra5y: 32_000, fte5y: 262_500 },
  beyondtrust: { y1Licence: 65_000, y1Si: 25_000, y2to5Renewals: 285_000, infra5y: 18_000, fte5y: 225_000 },
  teleport: { y1Licence: 70_000, y1Si: 20_000, y2to5Renewals: 305_000, infra5y: 15_000, fte5y: 225_000 },
  claroty: { y1Licence: 85_000, y1Si: 30_000, y2to5Renewals: 370_000, infra5y: 15_000, fte5y: 187_500 },
  cyberark: { y1Licence: 110_000, y1Si: 65_000, y2to5Renewals: 490_000, infra5y: 45_000, fte5y: 750_000 },
};
export const COST_LAYERS = [
  { key: "y1Licence", label: "Year 1 licence or subscription" },
  { key: "y1Si", label: "Year 1 setup and installation" },
  { key: "y2to5Renewals", label: "Years 2-5 renewals, uplift and maintenance" },
  { key: "infra5y", label: "Five-year OS, database and infrastructure" },
  { key: "fte5y", label: "Five-year internal admin FTE ($150k a year)" },
] as const satisfies readonly { key: keyof CostRow; label: string }[];

export const total = (c: CostRow) => c.y1Licence + c.y1Si + c.y2to5Renewals + c.infra5y + c.fte5y;
export const FLOOR_TOTAL = total(FLOOR);
/** The five-suite commercial median (Delinea, BeyondTrust, Teleport, Claroty, CyberArk). */
export const MEDIAN_TOTAL = (() => {
  const t = (["delinea", "beyondtrust", "teleport", "claroty", "cyberark"] as const).map((id) => total(COSTS[id])).sort((a, b) => a - b);
  return t[2];
})();
/** The Complexity Idiot Index multiple: five-year cost over the commodity floor [2]. */
export const multiple = (id: PlatformId) => total(COSTS[id]) / FLOOR_TOTAL;
export const vsMedian = (id: PlatformId) => (total(COSTS[id]) - MEDIAN_TOTAL) / MEDIAN_TOTAL;
/** Year 1 outlay: licence, setup, and a fifth of infrastructure and admin labour (the paper's Y1 outlays). */
export const yearOne = (c: CostRow) => c.y1Licence + c.y1Si + c.infra5y / 5 + c.fte5y / 5;
/** Cumulative spend at the end of year n (1-5), as Figure 4 draws it. */
export const cumulative = (c: CostRow, n: number) => yearOne(c) + (n - 1) * (c.y2to5Renewals / 4 + c.infra5y / 5 + c.fte5y / 5);

/** Section 3: how each platform is metered, as the paper words it. */
export const LICENSING: Record<PlatformId, { text: string; refs: RefId[] }> = {
  cyberark: { text: "AWS Marketplace lists 25 Standard Privilege Cloud users at $44,712 a year ($1,788.48 a user, SaaS only). Enterprise deployments reach $2.4k-$12k a user a year, integrator SOWs add 20%-100%, renewals carry 7%-8% uplifts, and self-hosted Vault, PVWA and PSM fleets consume 1.0+ FTE.", refs: [3, 4, 16] },
  beyondtrust: { text: "Metered by concurrent or named technicians ($500-$2,000+ a user a year) plus B-Series or virtual appliances and Password Safe packs ($30k-$110k+ entry). ATLAS clustering requires Solutions Engineer review, Tier-3 professional services and 4%-7% escalators.", refs: [7, 16] },
  delinea: { text: "Metered by privileged secrets and admin seats. Production on-premises installs prohibit SQL Express, which mandates paid Windows CALs plus SQL Server Standard or Enterprise, DBA upkeep for db_owner DDL updates, and discovery scripts.", refs: [8, 16] },
  claroty: { text: "Enterprise and AWS Marketplace bundles metered by site-size tier and managed OT asset count (10, 30 or hundreds of PLCs, RTUs and HMIs), tied to AWS and Aurora cloud management. Spend climbs quickly across distributed substations.", refs: [11, 16] },
  teleport: { text: "Usage-based MAUs (monthly active users) plus TPRs (Teleport Protected Resources) metered hourly across servers, databases, Kubernetes, apps and MCP nodes. Community binaries cap free commercial use at under 100 staff and under $10M revenue.", refs: [17, 18] },
  diy: { text: "No licence, yet about 0.30 FTE ($225k over five years) maintaining LDAP and MFA plumbing, recordings and OS patches, without OT soft exits.", refs: [18] },
  airlock: {
    text: `From ${usd(AIRLOCK_PRICING.install)} to install (priced on an average of ${AIRLOCK_PRICING.remoteConnections} remote connections), then ${usd(AIRLOCK_PRICING.monthly)} a month for maintenance. Service calls after setup are included, so no in-house admin time is needed. With the same commodity hosts, five years come to ${usd(total(COSTS.airlock))}.`,
    refs: [1],
  },
};

/** Table 1 and Figure 2: the five architectural models. */
export const ARCHITECTURES = [
  { n: 1, name: "Multi-tier enterprise vault", platforms: ["cyberark", "delinea"], prereqs: "Vault 8-60+ cores and 32-256 GB RAM plus PVWA, CPM and PSM on Windows 2019-2025; or Windows GUI plus IIS 10 and paid MSSQL Standard or Enterprise", tenancy: "Enterprise Vault or SaaS; DR Vault or MSSQL AlwaysOn", licence: "Closed binary; 0% inspectable source", airGap: "Supported at high Windows and DBA patch cost", refs: [4, 8] },
  { n: 2, name: "Hardened edge appliance", platforms: ["beyondtrust"], prereqs: "Hardened B-Series or Enterprise virtual appliances, SAN wildcard SSL and Solutions Engineer review for ATLAS", tenancy: "Virtual workspaces; Primary plus Traffic node ATLAS HA", licence: "Closed appliance OS and firmware", airGap: "On-prem supported; DMZ patch cycles", refs: [5, 7] },
  { n: 3, name: "Hybrid cloud SaaS plus edge", platforms: ["claroty", "cyberark"], prereqs: "AWS and Aurora cloud Access Manager plus TLS 1.2+ and SSH2 RSA-4096 local site edge nodes", tenancy: "Multi-tenant SaaS cloud plus redundant site gateways", licence: "Closed proprietary cloud and edge", airGap: "Constrained in true air gaps", refs: [11] },
  { n: 4, name: "Cloud DevOps or DIY open bastion", platforms: ["teleport", "diy"], prereqs: "Linux Auth and Proxy gRPC ring plus reverse host agents; or 2 Linux VMs running OpenSSH and guacd", tenancy: "Multi-cluster or DIY keepalived Linux scripts", licence: "Teleport v16+ (under 100 staff and $10M cap) or AGPLv3; Apache-2.0 DIY", airGap: "Self-hosted viable; DIY lacks compliance packs", refs: [17, 18] },
  { n: 5, name: "Single-tenant OT open core", platforms: ["airlock"], prereqs: "2 slim Linux hosts plus PostgreSQL 18 and Valkey 8; modular JSON sector packs", tenancy: "Strict single-tenant enclave; 2-node VRRP (under 30 s RTO)", licence: "Apache-2.0 and BSD-3; inspectable source and SBOM", airGap: "Native: offline FIDO2 and Merkle Cyber Digital Twin batches", refs: [1, 15] },
] as const;

/** Figure 2: source and licence transparency spectrum. */
export const TRANSPARENCY = [
  { band: "Permissive open core (Apache-2.0 / BSD-3)", platforms: ["airlock", "diy"], refs: [1, 18] },
  { band: "Commercial-capped open core (Teleport v16+)", platforms: ["teleport"], note: "Binaries free only under 100 staff and under $10M revenue; source AGPLv3", refs: [17] },
  { band: "Closed proprietary binaries (0% inspectable)", platforms: ["cyberark", "beyondtrust", "delinea", "claroty"], refs: [4, 7, 8, 11] },
] as const satisfies readonly { band: string; platforms: readonly PlatformId[]; note?: string; refs: readonly RefId[] }[];

/** Table 3: documented security advisories and exposures. */
export const ADVISORIES = [
  { id: "CVE-2024-12356", alias: "BT24-10", platform: "beyondtrust", mechanism: "Unauthenticated OS command injection (CWE-77) via a malicious client request, under the site user context", scope: "PRA and RS 24.3.1 and earlier; cloud patched 16 Dec 2024; on-prem hotfix", severity: "CVSS 9.8 Critical", kev: "Added to CISA KEV 19 Dec 2024 (BOD 22-01)", refs: [5, 6] },
  { id: "CVE-2024-12908", platform: "delinea", mechanism: "sslauncher:// URI canonicalization client remote code execution", scope: "Protocol handler before 6.0.3.27; fixed 11.7.31", severity: "Client RCE", refs: [9] },
  { id: "CVE-2024-25652", platform: "delinea", mechanism: "Custom Legacy Reports unauthorized active session access", scope: "Secret Server 11.4", severity: "Auth", refs: [9] },
  { id: "CVE-2025-12810", platform: "delinea", mechanism: "On-prem RPC password rotation: improper check-in after retry exhaustion", scope: "11.8.1, 11.9.6 and 11.9.25; fixed 11.9.47+", severity: "Vault integrity", refs: [10] },
  { id: "CVE-2025-6943", platform: "delinea", mechanism: "SQL report privilege flaw exposing restricted database tables", scope: "11.7.49 and earlier; fixed 11.7.60+", severity: "Vault integrity", refs: [10] },
] as const satisfies readonly { id: string; platform: PlatformId; mechanism: string; scope: string; severity: string; kev?: string; alias?: string; refs: readonly RefId[] }[];

/** Table 3: structural exposures that are not CVEs. */
export const EXPOSURES = [
  { platform: "teleport", label: "OT and AGPLv3 gap", text: "The reverse-tunnel agent model and Kubernetes and cloud proxy excel in DevOps, yet lack serial RS-232/485 and five-state PLC soft exits; abrupt session kill on OT targets. Community binary capped under 100 staff and $10M revenue.", refs: [17, 18] },
  { platform: "diy", label: "Audit and drift risk", text: "Lacks dual warnings, command deobfuscation, immutable Merkle audit chains and NERC CIP or IEC 62443 reporting; unchecked key and script sprawl.", refs: [18] },
  { platform: "airlock", label: "0 SBOM violations", text: "Inspectable source; three-tier AI deobfuscation (base64, $IFS, hex); OAuth 2.1 PKCE MCP guard; SIS 403 locks; continuous CI SBOM gate; air-gap native.", refs: [1, 15] },
] as const satisfies readonly { platform: PlatformId; label: string; text: string; refs: readonly RefId[] }[];

/** Table 4: protocol, telemetry, ITSM and compliance coverage. */
export const PROTOCOL_COLUMNS = ["SSH and file staging", "Browser RDP and VNC", "Serial and HTTPS OT", "Historian and database", "SIEM and provenance", "ITSM and regulatory packs"] as const;
export const PROTOCOLS: Record<PlatformId, readonly [string, string, string, string, string, string]> = {
  airlock: ["asyncssh, SHA-256 quarantine and Ed25519 CA", "HTML5 (guacd) with 4-eyes and Step-Up Freeze", "Native RFC 2217 and Telnet WS plus SSRF-locked HTTPS proxy", "Masked read-only SQL proxy (writes blocked)", "OCSF v1.3, RFC 5424 TLS, CEF, OTLP and Cyber Digital Twin Merkle batches", "ServiceNow, Jira, Notion, GitHub plus CIP, 62443 and AWIA"],
  diy: ["OpenSSH keys and manual SCP scripts", "Base guacd HTML5 (no 4-eyes or freeze)", "Manual ser2net hacks; no SSRF lock", "Raw SQL client; no inline masking", "Plain local syslog and rsyslog text logs", "None natively (custom scripts only)"],
  teleport: ["Native Ed25519 short-lived certs (tsh)", "Desktop Access (RDP) plus Auth and Proxy gRPC", "App HTTP proxy; no serial RS-232", "Wire DB proxies (PG, MySQL, MSSQL) plus K8s pods", "JSON, Fluentd and cloud event streams", "Slack, PagerDuty and Jira plugins"],
  claroty: ["Built-in OT file staging and malware scan", "Core HTML5 EWS workflow", "Native web HMI and RSA-4096 tunnels", "EWS and SQL access without inline mask", "Cloud SIEM and Amazon Security Lake", "ServiceNow plus CIP and IEC 62443 OT workflows"],
  beyondtrust: ["Native proxy and endpoint clients", "Core HTML5 and endpoint client", "Web access and endpoint tunnels", "DB tunneling via endpoint clients", "Syslog and SIEM connectors", "ServiceNow and Jira plus vendor audit"],
  cyberark: ["PSMP, PSM SSH and Vault certs", "PSM RDP on a Windows RDSH server farm", "Selenium web connectors; weak serial", "Broad ERP and DB PSM connectors (Oracle, SAP)", "PTA plus Syslog and CEF (heavy setup)", "ServiceNow and Jira plus add-on audit"],
  delinea: ["Web and Secret Launcher SSH", "Proxy Launcher and web RDP", "Browser password filler only", "Vault rotation; no inline SQL mask", "Event pipeline, Syslog and CEF", "ServiceNow and Jira plugins"],
};

/** Table 5: the unweighted ten-dimension capability matrix (0-10). */
export const DIMENSIONS = [
  "OT/ICS physical safety (soft exits and SIS locks)",
  "Simplicity, low footprint and code auditability",
  "Five-year TCO and renewal fee predictability",
  "Licensing and supply-chain sovereignty",
  "Enterprise, ERP, K8s and protocol breadth",
  "Active AI inspection, deobfuscation and graph cuts",
  "Identity, certs, workforce SSO and offline MFA",
  "SIEM, provenance (Cyber Digital Twin), ITSM and audit bundles",
  "Single-tenant air-gap and practical HA continuity",
  "Ecosystem maturity, discovery and field mileage",
] as const;
type Ten = readonly [number, number, number, number, number, number, number, number, number, number];
export const SCORES: Record<PlatformId, Ten> = {
  airlock: [9.6, 9.4, 9.3, 9.6, 7.6, 9.2, 8.5, 9.3, 8.8, 6.2],
  diy: [2.0, 8.2, 8.4, 9.8, 5.8, 1.5, 5.5, 3.2, 7.5, 5.8],
  teleport: [3.0, 7.2, 5.5, 4.2, 9.0, 4.8, 9.4, 7.4, 8.0, 8.9],
  claroty: [7.8, 4.2, 4.5, 4.5, 8.7, 4.5, 8.1, 8.4, 6.5, 9.3],
  beyondtrust: [5.5, 4.5, 5.0, 4.5, 8.6, 4.0, 8.6, 7.8, 7.8, 9.0],
  cyberark: [4.5, 2.5, 2.2, 4.0, 9.5, 4.5, 9.6, 8.6, 8.2, 9.8],
  delinea: [3.5, 4.0, 5.2, 4.0, 7.8, 3.5, 9.0, 7.5, 7.2, 8.8],
};

/** Figure 6: the six radar axes, as dimension indexes into Table 5. */
export const RADAR_AXES = [
  { label: "OT physical safety", dim: 0 },
  { label: "Simplicity and auditability", dim: 1 },
  { label: "Five-year TCO predictability", dim: 2 },
  { label: "Supply-chain sovereignty", dim: 3 },
  { label: "Active AI and deobfuscation", dim: 5 },
  { label: "Air-gap HA continuity", dim: 8 },
] as const;

export type ScenarioId = "A" | "B" | "C" | "D";
export type Scenario = {
  id: ScenarioId;
  name: string;
  focus: string;
  /** The weights the paper prints (dimension index to share). */
  publishedWeights: Partial<Record<number, number>>;
  /** Figure 7 scores as published: the authority for every preset. */
  published: Record<PlatformId, number>;
  /**
   * Full ten weights, in whole percentages. The paper prints only the leading weights; the rest were
   * solved (3 Dec 2026) so that Table 5 reproduces all 28 published scores exactly at two decimals.
   * Used only when a visitor moves a slider; label them as fitted, never as the author's.
   */
  fittedWeights: Ten;
  note: string;
};
export const SCENARIOS: Scenario[] = [
  { id: "A", name: "Corporate IT and enterprise ERP", focus: "ERP and mainframe breadth, identity, ecosystem", publishedWeights: { 4: 0.28, 6: 0.24, 9: 0.24 },
    published: { cyberark: 8.74, teleport: 8.45, claroty: 8.12, beyondtrust: 8.11, airlock: 7.88, delinea: 7.86, diy: 5.56 },
    fittedWeights: [0, 0.02, 0.04, 0.02, 0.28, 0.04, 0.24, 0.1, 0.02, 0.24], note: "SAP and Oracle depth sustains CyberArk's lead." },
  { id: "B", name: "Cloud-native DevOps and Kubernetes", focus: "Short-lived certs, Kubernetes and cloud, ecosystem", publishedWeights: { 6: 0.3, 4: 0.26, 9: 0.18 },
    published: { teleport: 8.45, cyberark: 8.3, airlock: 8.06, beyondtrust: 7.89, claroty: 7.79, delinea: 7.69, diy: 5.93 },
    fittedWeights: [0, 0.08, 0.06, 0.02, 0.26, 0.02, 0.3, 0.06, 0.02, 0.18], note: "Kubernetes and SPIFFE certs favor Teleport." },
  { id: "C", name: "Cloud-managed commercial OT", focus: "OT discovery, protocols, safety, audit", publishedWeights: { 9: 0.32, 4: 0.22, 0: 0.18, 7: 0.16 },
    published: { claroty: 8.54, cyberark: 8.42, beyondtrust: 7.97, airlock: 7.91, teleport: 7.6, delinea: 7.37, diy: 4.72 },
    fittedWeights: [0.18, 0, 0.02, 0, 0.22, 0, 0.1, 0.16, 0, 0.32], note: "Claroty's cloud OT asset platform leads." },
  { id: "D", name: "Sovereign critical infrastructure OT", focus: "OT safety, simplicity and TCO, air gap, AI and SBOM balanced", publishedWeights: { 0: 0.14 },
    published: { airlock: 8.9, claroty: 6.47, teleport: 6.45, beyondtrust: 6.27, cyberark: 5.89, diy: 5.74, delinea: 5.73 },
    fittedWeights: [0.14, 0.12, 0.12, 0.1, 0.1, 0.1, 0.1, 0.08, 0.08, 0.06], note: "Offline OT resilience and TCO favor Airlock." },
];
/** A weighted score from Table 5; weights are normalised so sliders need not sum to 1. */
export const weighted = (id: PlatformId, w: readonly number[]) => {
  const sum = w.reduce((a, b) => a + b, 0) || 1;
  return SCORES[id].reduce((s, v, i) => s + v * (w[i] ?? 0), 0) / sum;
};
export const ranking = (w: readonly number[]) =>
  (Object.keys(SCORES) as PlatformId[]).map((id) => ({ id, score: weighted(id, w) })).sort((a, b) => b.score - a.score);

/** Figure 5: the five-state OT soft exit, against an abrupt drop. */
export const SOFT_EXIT = [
  { n: 1, name: "Observe and Warn", detail: "Three-tier Sentinel inspection and logs" },
  { n: 2, name: "Dual Warning", detail: "The technician and the authorizer are both alerted" },
  { n: 3, name: "Graceful Exit", detail: "A 60-second save and pause window" },
  { n: 4, name: "Step-Up Freeze", detail: "Input locked; the link to the controller stays alive" },
  { n: 5, name: "Gated E-Stop", detail: "Human override only" },
] as const;
export const ABRUPT_DROP = [
  { name: "Active PLC or relay write", detail: "Studio 5000, SEL-451 or chemical dosing" },
  { name: "Blind TTL kill and process drop", detail: "No pause window, no authorizer check" },
  { name: "Controller fault or bricked flash risk", detail: "Unattended valve or substation bay outage" },
] as const;

/** Section 8, Table 6: how each leadership function evaluates privileged access. */
export const LEADERSHIP = [
  { role: "Board, CFO and procurement", concern: "Five-year total cost and renewal predictability", yardstick: "Variance against the $635k median and multiple over the $81k floor", observed: "CyberArk (+130%) and multi-tier vaults absorb FTEs; DIY hides $225k of labour without SLAs", standard: "Require full five-year loaded TCO (SI, OS and DB, FTEs, uplifts) in bids", refs: [16] },
  { role: "CISO and security architecture", concern: "Blast radius, SBOM hygiene and AI and MCP defense", yardstick: "Source visibility, CycloneDX 1.6 SBOM and the CISA KEV record", observed: "DMZ edge appliances demand urgent patching; Teleport fits K8s; Airlock inspects MCP", standard: "Require CycloneDX SBOMs and explicit cloud-decoupled fail-open", refs: [1, 6, 15] },
  { role: "Plant controls and OT engineering", concern: "Protecting relays and valves during live work", yardstick: "Five-state soft exit against blind disconnect, and LAN uptime in storms", observed: "IT suites and DIY sever live sockets; Claroty and Eigenia Airlock prioritize OT workflows", standard: "Test Step-Up Freeze and serial RTU continuity with engineers before cutover", refs: [1, 11] },
  { role: "NERC CIP, IEC 62443 and insurance auditors", concern: "Provable non-repudiation and ESP enforcement", yardstick: "Tamper-evident Merkle trails and sector rule packs", observed: "DIY bastion logging lacks proof chains; incumbents require paid audit add-ons", standard: "Verify offline cryptographic log validation and read-only SIS locks", refs: [12, 13, 14, 15] },
] as const satisfies readonly { role: string; concern: string; yardstick: string; observed: string; standard: string; refs: readonly RefId[] }[];

/** Section 8: five questions to audit your PAM stack before renewal (a 30-minute diagnostic). */
export const RENEWAL_QUESTIONS = [
  { title: "Separate licensing rent from real operational labour", question: "How much five-year spend funds Windows and SQL licences, external integrator retainers, internal admins and 4%-8% uplifts instead of field risk reduction?", check: "Add five-year SI fees, internal FTE burn and OS and DB licences to your quote and compare against the $81k floor and the $635k median.", refs: [2, 4, 8, 16] },
  { title: "Verify code and licence sovereignty before trusting domain keys", question: "Can your security engineers inspect software dependencies through a CycloneDX SBOM without hitting commercial employee or revenue cliffs?", check: "Request a machine-readable SBOM, the full server topology count and licensing thresholds in writing.", refs: [1, 15, 17] },
  { title: "Test WAN loss and perimeter exposure under storm conditions", question: "Do substations stay recoverable if external cloud links drop during an outage or DMZ appliances enter urgent patching?", check: "Run a supervised break-glass OT access drill with the corporate WAN disconnected to verify true local autonomy.", refs: [5, 6, 11] },
  { title: "Observe live OT session termination physics firsthand", question: "When a timer expires or an unsafe write occurs during Studio 5000 or relay programming, does your PAM drop the connection or freeze safely?", check: "Walk a live EWS or serial RTU session with controls engineering to inspect dual warnings and freeze-without-drop.", refs: [1, 18] },
  { title: "Evaluate obfuscation and autonomous agent controls beyond passwords", question: "If you run DIY OpenSSH and Guacamole, DevOps tools or legacy vaults, what stops concealed shell commands or unscoped API agents?", check: "Replay one obfuscated command test and verify sub-second detection, SQL write blocking and Merkle chain output.", refs: [1, 15, 18] },
] as const satisfies readonly { title: string; question: string; check: string; refs: readonly RefId[] }[];

/** Section 8: summary of best-fit environments. */
export const BEST_FIT = [
  { platforms: ["cyberark", "delinea"], text: "Sound investments inside Fortune 500 corporate IT estates needing SAP, Oracle and mainframe connectors and Windows endpoint discovery.", refs: [4, 8] },
  { platforms: ["teleport"], text: "Excels for cloud-native engineering teams standardizing Kubernetes and short-lived database certificates.", refs: [18] },
  { platforms: ["claroty"], text: "Serves industrial plants deeply integrated into Claroty's cloud OT asset platform.", refs: [11] },
  { platforms: ["diy"], text: "Fits small Linux labs without regulatory OT liability.", refs: [18] },
  { platforms: ["airlock"], text: `For air-gapped utilities, water districts and sovereign OT plants, Eigenia Airlock combines the lowest operational overhead (${times(multiple("airlock"))}) with native soft exits and SBOM proof.`, refs: [1] },
] as const satisfies readonly { platforms: readonly PlatformId[]; text: string; refs: readonly RefId[] }[];

/** Section 9: the first-principles transition playbook. */
export const PLAYBOOK = [
  "Audit five-year loaded TCO before every renewal",
  "Match architecture to IT, K8s, cloud OT or air-gap fit",
  "Mandate CycloneDX SBOMs and five-state OT soft exits",
  "Pilot single-tenant control on one live OT zone",
] as const;

/**
 * Airlock's own code facts. The paper audited commit dcc0474 [1]; the v2.2 edition re-measured tag
 * v2.2.0 (commit d142968) on 3 Dec 2026: backend Python lines under api/src (all lines), top-level
 * modules under api/src/onepam, Alembic migration files, [project] dependencies in api/pyproject.toml,
 * and the repository's own gate (scripts/generate_sbom_and_check_licenses.py --check), which
 * reproduces the paper's 53 components at dcc0474.
 */
export const AIRLOCK_CODE = {
  paper: { commit: "dcc0474", totalLoc: 40_272, backendPythonLoc: 18_925, modules: 17, migrations: 7, pypiDeps: 25, sbomComponents: 53, copyleft: 0 },
  v22: { tag: "v2.2.0", commit: "d142968", measured: "2026-12-03", backendPythonLoc: 26_660, modules: 17, migrations: 10, pypiDeps: 26, sbomComponents: 54, copyleft: 0 },
} as const;

/** References [1]-[18], as the served v2.2 PDF prints them ([1] is the v2.2.0 re-measure; the 30 Nov edition cited its audit of dcc0474). */
export const REFERENCES: Record<RefId, string> = {
  1: "McKenney, J. Empirical Codebase Audit of Eigenia Airlock (One_PAM, tag v2.2.0, commit d142968, re-measured 3 Dec 2026): 26,660 backend Python LOC across 17 modules; 10 Alembic migrations; 54 SBOM components, 0 copyleft, 5-state OT Soft-Exit Guard, OAuth 2.1 PKCE MCP proxy, and 2-node VRRP/PG18 HA (Nov 2026).",
  2: "McKenney, J. The Complexity Idiot Index: Why AI Is Repricing Software. Critical Infrastructure and Cyber-Physical Economics Whitepaper Series (Nov 2026).",
  3: "Amazon Web Services Marketplace and Procurement Benchmarks, CyberArk Privilege Cloud Standard (25-user annual block: $44,712 a year USD; $1,788.48 a user a year, SaaS entitlement only), 2025-2026.",
  4: "CyberArk Software Ltd., PAM Self-Hosted System Requirements: Digital Vault (8-60+ cores, 32-256+ GB RAM, RAID-10), PVWA/IIS, CPM, and PSM Windows Server 2019/2022/2025 RDSH architecture guidelines.",
  5: "BeyondTrust Corp., Security Advisory BT24-10 (CVE-2024-12356, CWE-77): Unauthenticated OS command injection in Privileged Remote Access and Remote Support 24.3.1 and earlier; cloud patch 16 Dec 2024 and on-prem hotfixes.",
  6: "NIST NVD and CISA Known Exploited Vulnerabilities (KEV) Catalog, CVE-2024-12356: CVSS v3.1 base score 9.8 Critical (AV:N/AC:L/PR:N/UI:N); added 19 Dec 2024 under Binding Operational Directive 22-01.",
  7: "BeyondTrust Documentation, ATLAS Scaling Architecture and B-Series / Virtual Appliance Sizing: Primary and Traffic nodes, Tier-3 PS clustering, and SAN wildcard SSL certificate requirements.",
  8: "Delinea Inc., Secret Server On-Premises System Requirements: Windows Server 2019-2025 GUI, IIS 10 (.NET 4.8+), paid SQL Server Standard or Enterprise (Express disallowed in production), SQL_Latin1_General_CP1_CI_AS, db_owner DDL role.",
  9: "NIST NVD and Delinea Security Advisories, CVE-2024-25652 (Secret Server 11.4 Custom Legacy Reports session access) and CVE-2024-12908 (sslauncher:// protocol handler URI canonicalization RCE; fixed 11.7.31 / 6.0.3.27+).",
  10: "Delinea Security Advisories and CVE Records, CVE-2025-12810 (On-Prem RPC password rotation check-in flaw on 11.8.1/11.9.6/11.9.25; fixed 11.9.47+) and CVE-2025-6943 (SQL report privilege flaw, 11.7.49 and earlier; fixed 11.7.60+).",
  11: "Claroty Ltd. and AWS Case Architecture, Claroty xDome Secure Access (SRA): AWS/Aurora cloud Access Manager, TLS v1.2+ user tunnel, local Site Edge gateway SSH2 RSA-4096 multiplexed transport, and Amazon Security Lake telemetry.",
  12: "North American Electric Reliability Corporation (NERC), CIP-003-9 (Security Management Controls) and CIP-005-7 (Electronic Security Perimeter(s)) official reliability standards.",
  13: "International Electrotechnical Commission (IEC), IEC 62443-3-3: Industrial communication networks, Network and system security, Part 3-3: System security requirements and security levels.",
  14: "U.S. EPA and Safe Drinking Water Act (SDWA §1433, enacted via America's Water Infrastructure Act of 2018 §2013), Community Water System Risk and Resilience Assessments and Emergency Response Plans.",
  15: "Technical and Telemetry Standards Verified in Eigenia Airlock: OWASP CycloneDX v1.6 SBOM, OCSF v1.3, RFC 5424 TLS Syslog, RFC 6238 TOTP, and OAuth 2.1 PKCE (RFC 7636 S256).",
  16: "Normalized Five-Year TCO Model (McKenney, Nov 2026): 50 operators, 250 assets, $150k a year loaded FTE, Commodity Floor ($81k), and five-suite Commercial Median ($635k).",
  17: "Teleport (Gravitational Inc.), Teleport Community Edition Licensing Terms (v16+): free prebuilt binaries capped at under 100 employees AND under $10M USD annual revenue; source governed under AGPLv3.",
  18: "Teleport Enterprise Architecture and OpenSSH/Guacamole Reference: MAU and TPR billing, Auth/Proxy gRPC CA certificates; Apache Guacamole (Apache-2.0 guacd) and OpenSSH bastion engineering FTE benchmarks.",
};
