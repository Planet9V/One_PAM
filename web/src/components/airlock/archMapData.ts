/**
 * The ArchitectureMap's structure (owner-approved mockup of 3 Dec 2026, j3.js): who connects, the gate's five
 * controls, what they reach, where the evidence goes, the "Today" paths and flags, the six controls of the stepper
 * and the three consequences. Labels are keys in locales/platform/alm.ts (al_m_*); figures (CVE, CVSS, KEV date,
 * copyleft count) are filled from lib/airlock/whitepaper.ts by mapValues().
 */
import { ADVISORIES, AIRLOCK_CODE } from "@/lib/airlock/whitepaper";
import type { Lang } from "@/lib/airlock/format";

export type MapMode = "today" | "airlock";

export const USERS = ["eng", "ven", "ai"] as const;
export const IDS = ["sso", "mfa"] as const;
export const CONTROLS = ["appr", "vault", "broker", "sent", "rec"] as const;
/** The broker's protocol pills, keys al_m_pr_1..6. */
export const PROTOCOL_PILLS = [1, 2, 3, 4, 5, 6] as const;
export const ASSETS = ["relay", "hmi", "plc", "hist", "sw", "derms", "sis"] as const;
export const EVIDENCE = ["siem", "itsm", "cdt", "comp"] as const;
export const WAYS = ["vpn", "rdt", "tun"] as const;
export const FLAGS = ["pw", "noappr", "norec", "timer", "cve"] as const;

/** Label key of a map node, by its id. */
export const LABEL: Record<string, string> = {
  ...Object.fromEntries(USERS.map((k) => [k, `al_m_u_${k}`])),
  ...Object.fromEntries(IDS.map((k) => [k, `al_m_id_${k}`])),
  ...Object.fromEntries(CONTROLS.map((k) => [k, `al_m_c_${k}`])),
  ...Object.fromEntries(ASSETS.map((k) => [k, `al_m_a_${k}`])),
  ...Object.fromEntries(EVIDENCE.map((k) => [k, `al_m_e_${k}`])),
  ...Object.fromEntries(WAYS.map((k) => [k, `al_m_w_${k}`])),
  ...Object.fromEntries(FLAGS.map((k) => [k, `al_m_f_${k}`])),
  ha: "al_m_ha_t",
};

/** Explanation keys: [what it does / what goes wrong, what it stops / with Airlock]. A Today node is a way or a flag. */
export const explainKeys = (k: string) => [`al_m_x_${k}_a`, `al_m_x_${k}_b`] as const;
export const isTodayNode = (k: string) => (WAYS as readonly string[]).includes(k) || (FLAGS as readonly string[]).includes(k);

/** The six controls of the stepper, and the map nodes each one lights. */
export const STEPS: { keys: string[]; items: number }[] = [
  { keys: ["sso", "mfa"], items: 3 },
  { keys: ["appr"], items: 5 },
  { keys: ["vault"], items: 3 },
  { keys: ["broker"], items: 6 },
  { keys: ["sent"], items: 3 },
  { keys: ["rec", "siem", "itsm", "cdt", "comp"], items: 5 },
];

const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The advisory on CISA's KEV catalog (Table 3). */
const kevAdvisory = () => ADVISORIES.find((a): a is Extract<(typeof ADVISORIES)[number], { kev: string }> => "kev" in a)!;

/** "19 December 2024" from the data module's KEV text, written in the reader's language. */
export function kevDate(lang: Lang): string {
  const kev = kevAdvisory().kev;
  const m = kev.match(/(\d{1,2}) (\w{3}) (\d{4})/);
  if (!m) return "";
  const d = new Date(Date.UTC(Number(m[3]), MONTHS_EN.indexOf(m[2]), Number(m[1])));
  return d.toLocaleDateString(lang === "nl" ? "nl-NL" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

/** The values the map's strings take: the KEV-listed advisory, the Delinea advisories, Airlock's copyleft count. */
export function mapValues(lang: Lang): Record<string, string | number> {
  const kevd = kevAdvisory();
  const delinea = ADVISORIES.filter((a) => a.platform === "delinea").map((a) => a.id);
  const and = lang === "nl" ? " en " : " and ";
  return {
    cve: kevd.id,
    cvss: (kevd.severity.match(/\d+(\.\d+)?/)?.[0] ?? "").replace(".", lang === "nl" ? "," : "."),
    kev: kevDate(lang),
    delinea: delinea.slice(0, -1).join(", ") + and + delinea[delinea.length - 1],
    copyleft: AIRLOCK_CODE.v22.copyleft,
  };
}
