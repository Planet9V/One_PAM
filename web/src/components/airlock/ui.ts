/**
 * Eigenia UI plate, chip, segmented control, and button tokens shared across the Airlock kit.
 */

export const PLATE =
  "rounded-[1.75rem] border border-hairline bg-surface p-4 shadow-plate shadow-bezel-inset sm:p-6 lg:p-7";

export const PLATE_HEAD = "mb-5 flex flex-wrap items-center justify-between gap-3";

export const FIG_LABEL =
  "font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-muted";

export const CAP = "mt-5 text-[13px] leading-relaxed text-muted";

export const NOTE = "text-[13px] leading-relaxed text-secondary";

export const CHIP =
  "inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-full border border-hairline bg-subtle px-3.5 py-1 text-[13px] font-medium text-secondary transition-all duration-300 ease-out-soft hover:border-[var(--al-accent-line)] hover:text-primary active:scale-[0.98] aria-pressed:border-dutchOrange aria-pressed:bg-[var(--al-accent-soft)] aria-pressed:text-white aria-selected:border-dutchOrange aria-selected:bg-[var(--al-accent-soft)] aria-selected:text-white";

export const SEG =
  "inline-flex rounded-full border border-hairline bg-canvas p-1";

export const SEG_BTN =
  "min-h-8 cursor-pointer rounded-full px-3 text-[13px] font-medium text-secondary transition-all duration-200 ease-out-soft hover:text-white aria-pressed:bg-surface aria-pressed:text-primary aria-pressed:shadow-sm";

export const BTN_PRI =
  "inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-full bg-dutchOrange px-5 text-sm font-semibold text-white transition-all duration-300 ease-spring hover:bg-dutchOrange-600 active:scale-[0.98]";

export const BTN_SEC =
  "inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-full border border-hairline bg-surface px-5 text-sm font-semibold text-primary transition-all duration-300 ease-out-soft hover:border-dutchOrange/60 hover:text-white active:scale-[0.98]";

export const AIR_RING = "border-dutchOrange bg-[var(--al-accent-soft)]";

export const NUM = "font-mono tabular-nums";
