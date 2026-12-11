/**
 * The whitepaper's running text for /airlock/whitepaper, section by section, as the With Airlock edition of
 * 30 Nov 2026 words it (owner, 3 Dec 2026: the page keeps the paper's text). It stays English, as the published
 * treatises do; the page's headings, labels and controls are translated (locale namespace alw).
 *
 * Every figure in the text is filled from ./whitepaper.ts, so the paragraphs, the live figures and the PDF cannot
 * disagree; Airlock's price follows AIRLOCK_PRICING (Eigenia pricing, December 2026). [n] marks a reference.
 */
import { COSTS, FLOOR, FLOOR_TOTAL, MEDIAN_TOTAL, PAPER, multiple, total, vsMedian } from "./whitepaper";
import { pct0, times, usd, usdk } from "./format";

const k = (n: number) => usdk(n);
const median = usd(MEDIAN_TOTAL);
const floor = usd(FLOOR_TOTAL);
const diy = total(COSTS.diy);
const airlockMultiple = times(multiple("airlock"));
const underMedian = pct0(-vsMedian("airlock"));


export const PAPER_TEXT: Record<string, Record<string, string>> = {
  s1: {
    p1: "Every electric utility, manufacturing plant, water authority and modern enterprise faces the same operational tension: the engineers and outside vendors who maintain high-consequence equipment need privileged access at two in the morning, yet one compromised credential or mistimed disconnect can halt production or damage live machinery. [1][12]",
    p2: `Underneath commercial packaging, privileged access management rests on plain computer-science building blocks: multifactor identity verification, authorization rules, temporary credentials, session proxies for SSH, RDP, serial and databases, and tamper-evident audit logs. [1][2] For a ${PAPER.basis.operators}-user, ${PAPER.basis.assets}-asset footprint, raw commodity Linux infrastructure, open cryptography and minimal upkeep total roughly ${floor} over five years (${times(1)}). [2][16]`,
    p3: `This study compares seven widely evaluated options against both that commodity floor and the ${median} five-suite commercial market median: CyberArk PAM, BeyondTrust PRA, Delinea Secret Server, Claroty xDome SRA, Teleport Enterprise, DIY OpenSSH + Guacamole, and Eigenia Airlock. [1][3][17][18]`,
    quote: "In critical infrastructure, privileged access software is judged twice: first by how faithfully its architecture controls cost and attack surface, and second by whether it protects physical equipment when an urgent session goes wrong.",
    p4: "Rather than forcing every enterprise and plant into a single generic ranking, this paper traces where each architecture excels and where its structure creates cost or safety risk. Legacy IT suites still lead complex corporate ERP ecosystems, cloud-native proxies fit Kubernetes fleets, and single-tenant open-core OT architectures cut operational complexity for utilities, plants and air-gapped facilities. [1][4][11][18]",
  },
  s2: {
    p1: "The decisive technical differences across privileged access platforms lie underneath their user interfaces: how many server tiers and paid operating-system or database licenses they require, whether remote sessions depend on a vendor's multi-tenant cloud, and whether buyers can audit the software's source code before deployment. [1][4][7][8][11][17][18]",
    p2: "Cloud-managed platforms simplify multi-site administration when corporate WAN links are healthy. Inside substations and water plants, however, external cloud coupling creates shared blast radius and interrupts emergency access when storms sever external connectivity.",
    p3: "Teleport v16+ restricts free prebuilt binaries to organizations under 100 employees and $10M in revenue (AGPLv3 source), while closed incumbents reveal zero source code. Permissive Apache-2.0 builds like Eigenia Airlock allow full security team inspection and CycloneDX 1.6 SBOM gating without copyleft entanglement.",
  },
  s3: {
    p1: "Initial vendor quotes rarely reflect five-year expenditure. Real ownership cost stacks across five layers: recurring software metering (by user, secret, resource or endpoint), Year-1 implementation consulting, compounding 4% to 8% renewal escalators, required Windows, SQL or appliance compute, and dedicated internal administrator labor. [3][4][8][16]",
    p2: `DIY OpenSSH and Apache Guacamole eliminate commercial license invoices, yet custom LDAP and MFA plumbing, SSH CA scripts, upgrade QA and manual compliance exports push five-year ownership to ${usd(diy)} (${times(multiple("diy"))} raw primitives) while still leaving OT soft exits and tamper-evident logging unbuilt. [18]`,
  },
  s4: {
    p1: "Comparing Year-1 contract quotes misses how costs separate after deployment. Annual 4% to 8% renewal escalators, expansion across monitored assets, and full-time Vault or DBA administration cause budgets to diverge rapidly from Year 2 onward. [3][8][16][18]",
    p2: `Against the ${median} commercial market median, lean open-core OT deployments reduce five-year spend by roughly ${underMedian}. At Eigenia's December 2026 price Airlock comes in at ${airlockMultiple} the commodity floor, below the cost of running bare servers yourself, and still brings real commercial value: regional OT partner SLAs, declarative Sector Packs, cryptographic Merkle trails, and local operational support without multi-quarter global integrator lock-in. [1][12][16]`,
  },
  s5: {
    p1: "Because privileged access systems sit directly in front of every sensitive host and controller, their own software defects immediately become critical breach paths. [5][6][9] Equally serious in industrial environments, IT-centric session termination cuts active TCP sockets mid-write when a timer expires or a command trips a filter. [1]",
    p2: "Monolithic edge appliances and IIS/SOAP web vaults place large closed software stacks directly on internet-facing or DMZ networks. When command-injection or auth-bypass flaws enter CISA's KEV catalog, plant teams face urgent out-of-band maintenance windows across every facility.",
    p3: "Dropping a developer's SSH terminal merely costs unsaved shell history. Dropping an active socket during a protective-relay write or chemical dosing update leaves field controllers in indeterminate states unless Step-Up Freeze controls pause input cleanly without breaking link continuity.",
  },
  s6: {
    p1: "Protocol coverage separates platforms built for corporate offices from those engineered for industrial operations. Table 4 compares daily engineering transports, read-only database masking, SIEM telemetry provenance, and sector compliance support across all seven implementations. [1][4][11][18]",
  },
  s7: {
    p1: "Organizations rarely buy privileged access in a vacuum. A global bank running SAP and thousands of corporate developers prioritizes different engineering strengths than a Kubernetes SaaS team, a cloud-connected industrial conglomerate, or an air-gapped municipal utility. Applying four distinct priority profiles to the single capability matrix in Table 5 produces four distinct architectural leaders. [1][4][11][18]",
  },
  s8: {
    p1: "PAM procurement fails when financial, security, controls engineering and regulatory compliance teams evaluate the same platform using disconnected checklists. Table 6 aligns every leadership discipline onto shared operational facts, followed by five practical verification checks to run before your next contract cycle. [2][12][13][16]",
  },
  s9: {
    p1: "Legacy PAM pricing was built on multi-server deployment friction and artificial scarcity. As transparent, single-tenant architectures and automated compliance checks replace opaque middleware estates, security and engineering leaders have an immediate opening to bring costs back toward physical reality while making critical operations demonstrably safer at two in the morning. [1][2][16]",
    p2: `All five-year TCO estimates model a ${PAPER.basis.operators}-operator, ${PAPER.basis.assets}-asset facility using a ${usd(PAPER.basis.fteLoadedPerYear)} per year loaded FTE rate, public cloud and marketplace pricing tiers, and vendor-published system requirements. The Commodity Primitives Floor (${floor} = ${times(1)}) sums two commodity Linux VMs (${usd(FLOOR.infra5y)}) and 0.10 FTE basic OS maintenance (${usd(FLOOR.fte5y)}) without SLA or compliance packs. The Commercial Market Median (${median}) equals the five-suite median across Delinea (${k(total(COSTS.delinea))}), BeyondTrust (${k(total(COSTS.beyondtrust))}), Teleport (${k(total(COSTS.teleport))}), Claroty (${k(total(COSTS.claroty))}) and CyberArk (${k(total(COSTS.cyberark))}). All Scenario A to D scores in Figure 7 compute deterministically from Table 5.`,
  },
};
