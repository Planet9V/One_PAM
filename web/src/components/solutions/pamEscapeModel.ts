export type IncumbentVendorId =
  | "cyberark_panw"
  | "claroty_xdome"
  | "teleport"
  | "beyondtrust"
  | "delinea";

export interface IncumbentProfile {
  id: IncumbentVendorId;
  label: string;
  baseFiveYearUsd: number;
  annualUpliftPct: string;
  lockInDriver: string;
}

export const COMMODITY_FLOOR_5YR_USD = 81_000;
export const AIRLOCK_BASE_5YR_USD = 214_000;

export const INCUMBENT_PROFILES: Record<IncumbentVendorId, IncumbentProfile> = {
  cyberark_panw: {
    id: "cyberark_panw",
    label: "CyberArk (Palo Alto Networks $25B ELA)",
    baseFiveYearUsd: 1_460_000,
    annualUpliftPct: "7–12%",
    lockInDriver:
      "Post-Feb 2026 PANW ELA bundling, forced SaaS migration, Windows/SQL vault estate + 1.0 FTE.",
  },
  claroty_xdome: {
    id: "claroty_xdome",
    label: "Claroty xDome SRA",
    baseFiveYearUsd: 687_500,
    annualUpliftPct: "6–9%",
    lockInDriver:
      "Cloud-tethered AWS SaaS control plane, site bundles & managed OT asset-tier escalation.",
  },
  teleport: {
    id: "teleport",
    label: "Teleport Enterprise",
    baseFiveYearUsd: 635_000,
    annualUpliftPct: "5–8%",
    lockInDriver:
      "MAU + TPR metered billing & AGPLv3 community commercial-cap (<100 staff / <$10M rev).",
  },
  beyondtrust: {
    id: "beyondtrust",
    label: "BeyondTrust PRA",
    baseFiveYearUsd: 618_000,
    annualUpliftPct: "5–7%",
    lockInDriver:
      "Named-seat + ATLAS traffic cluster fees and dedicated DMZ B-Series appliance overhead.",
  },
  delinea: {
    id: "delinea",
    label: "Delinea Secret Server",
    baseFiveYearUsd: 614_500,
    annualUpliftPct: "5–7%",
    lockInDriver:
      "Paid Windows Server + commercial MSSQL license stack, IIS/.NET sprawl & 0.35 FTE upkeep.",
  },
};

export interface PamEscapeCalculation {
  operators: number;
  assets: number;
  vendor: IncumbentProfile;
  incumbentFiveYearUsd: number;
  airlockFiveYearUsd: number;
  commodityFloorUsd: number;
  fiveYearSavingsUsd: number;
  savingsPct: number;
  incumbentIdiotIndex: number;
  airlockIdiotIndex: number;
}

/**
 * Compute deterministic 5-year TCO comparison grounded in the normalized
 * 50-operator / 250-asset Commodity Floor ($81k) benchmark.
 */
export function calculatePamEscape(
  vendorId: IncumbentVendorId,
  operators: number,
  assets: number
): PamEscapeCalculation {
  const safeOps = Math.max(10, Math.min(500, Math.round(operators)));
  const safeAssets = Math.max(25, Math.min(2000, Math.round(assets)));
  const scaleFactor = 0.5 * (safeOps / 50) + 0.5 * (safeAssets / 250);
  const clampedScale = Math.max(0.45, scaleFactor);

  const vendor = INCUMBENT_PROFILES[vendorId];
  const commodityFloorUsd = Math.round(COMMODITY_FLOOR_5YR_USD * (0.4 + 0.6 * clampedScale));
  const airlockFiveYearUsd = Math.round(AIRLOCK_BASE_5YR_USD * (0.35 + 0.65 * clampedScale));
  const incumbentFiveYearUsd = Math.round(vendor.baseFiveYearUsd * clampedScale);
  const fiveYearSavingsUsd = Math.max(0, incumbentFiveYearUsd - airlockFiveYearUsd);
  const savingsPct =
    incumbentFiveYearUsd > 0 ? Math.round((fiveYearSavingsUsd / incumbentFiveYearUsd) * 100) : 0;

  return {
    operators: safeOps,
    assets: safeAssets,
    vendor,
    incumbentFiveYearUsd,
    airlockFiveYearUsd,
    commodityFloorUsd,
    fiveYearSavingsUsd,
    savingsPct,
    incumbentIdiotIndex: Number((incumbentFiveYearUsd / commodityFloorUsd).toFixed(1)),
    airlockIdiotIndex: Number((airlockFiveYearUsd / commodityFloorUsd).toFixed(1)),
  };
}
