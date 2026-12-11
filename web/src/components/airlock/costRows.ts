/**
 * The rows the cost figures draw (TcoRace, IdiotIndexDial, CostTrajectory): every platform of Figure 1 plus the
 * commodity floor, in the mockup's order (Airlock, the floor, then the paper's Figure 1 order). Every number is read
 * from lib/airlock/whitepaper.ts; nothing here is typed.
 */
import { COSTS, FLOOR, PAPER, FLOOR_TOTAL, MEDIAN_TOTAL, PLATFORMS, total, type CostRow, type PlatformId } from "@/lib/airlock/whitepaper";

export type CostRowId = PlatformId | "floor";
export type CostFigRow = { id: CostRowId; name: string; short: string; cost: CostRow; total: number; multiple: number; vsMedian: number };

const row = (id: CostRowId, name: string, short: string, cost: CostRow): CostFigRow => {
  const tt = total(cost);
  return { id, name, short, cost, total: tt, multiple: tt / FLOOR_TOTAL, vsMedian: (tt - MEDIAN_TOTAL) / MEDIAN_TOTAL };
};

/** Names of the floor come from t() (al_c_floor_name, al_c_floor_short); the empty strings are filled by the caller. */
export const COST_ROWS: CostFigRow[] = [
  row("airlock", PLATFORMS[0].name, PLATFORMS[0].short, COSTS.airlock),
  row("floor", "", "", FLOOR),
  ...PLATFORMS.filter((p) => p.id !== "airlock").map((p) => row(p.id, p.name, p.short, COSTS[p.id])),
];

/** The axis ceiling of the cost figures: the largest five-year total rounded up to the next $300,000. */
export const COST_MAX = Math.ceil(Math.max(...COST_ROWS.map((r) => r.total)) / 300_000) * 300_000;

/** The five Table 2 layers in drawing order, each with its colour variable (globals.css --al-l1 to --al-l5). */
export const LAYER_KEYS = ["y1Licence", "y1Si", "y2to5Renewals", "infra5y", "fte5y"] as const satisfies readonly (keyof CostRow)[];
export const LAYER_COLOR: Record<(typeof LAYER_KEYS)[number], string> = {
  y1Licence: "var(--al-l1)",
  y1Si: "var(--al-l2)",
  y2to5Renewals: "var(--al-l3)",
  infra5y: "var(--al-l4)",
  fte5y: "var(--al-l5)",
};

/** A row's display names, with the floor's from the translation. */
export const rowName = (r: CostFigRow, t: (k: string) => string) => (r.id === "floor" ? t("al_c_floor_name") : r.name);
export const rowShort = (r: CostFigRow, t: (k: string) => string) => (r.id === "floor" ? t("al_c_floor_short") : r.short);

/** Bar colour of a row: Airlock orange, the floor hatched, every competitor the one muted grey. */
export const rowColor = (id: CostRowId) => (id === "airlock" ? "var(--color-accent)" : id === "floor" ? "var(--al-floor)" : "var(--al-comp)");

/** The floor's share of one full-time admin (0.10 in the paper). */
export const FTE_SHARE = FLOOR.fte5y / 5 / PAPER.basis.fteLoadedPerYear;
