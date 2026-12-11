import type { Lang } from "./format";

export type DownloadItem = {
  id: string;
  file: string;
  pages: number;
  bytes: number;
  titleKey: string;
  bodyKey: string;
};

/**
 * Staged downloadable Airlock collateral & whitepaper files served under `/downloads/`.
 * Sizes are measured directly from `web/public/downloads/`.
 */
export const AIRLOCK_DOWNLOADS: DownloadItem[] = [
  {
    id: "airlock-wp",
    file: "PAM-Comparison-Whitepaper-With-Airlock-Jim-McKenney.pdf",
    pages: 9,
    bytes: 2050552,
    titleKey: "al_pp_dl_with",
    bodyKey: "al_pp_dl_with",
  },
  {
    id: "airlock-wp-neutral",
    file: "PAM-Comparison-Whitepaper-Without-Airlock-Jim-McKenney.pdf",
    pages: 9,
    bytes: 2000563,
    titleKey: "al_pp_dl_neutral",
    bodyKey: "al_pp_dl_neutral",
  },
  {
    id: "airlock-brochure",
    file: "Eigenia-Airlock-v2.6-Product-Sales-Brochure-4Page.pdf",
    pages: 4,
    bytes: 1286023,
    titleKey: "al_pp_dl_brochure",
    bodyKey: "al_pp_dl_brochure",
  },
  {
    id: "airlock-spec",
    file: "Eigenia-Airlock-v2.6-Technical-Specification.pdf",
    pages: 2,
    bytes: 798984,
    titleKey: "al_pp_dl_sheet",
    bodyKey: "al_pp_dl_sheet",
  },
  {
    id: "airlock-diode",
    file: "Eigenia-Diode-PAM-Architecture-Sheet.pdf",
    pages: 3,
    bytes: 568724,
    titleKey: "al_pp_dl_lab",
    bodyKey: "al_pp_dl_lab",
  },
];

export function formatMegabytes(bytes: number, lang: Lang = "en"): string {
  const mb = (bytes / 1_000_000).toFixed(1);
  return lang === "nl" ? `${mb.replace(".", ",")} MB` : `${mb} MB`;
}
