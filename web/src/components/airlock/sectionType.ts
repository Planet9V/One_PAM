/**
 * Standard Eigenia section typography & hero type tokens.
 * Strict upright Charter serif for hero headlines + Inter display-2/display-3 for headings.
 */

export const HERO_SERIF = {
  fontFamily: "var(--font-charter), Charter, 'Bitstream Charter', Georgia, serif",
  fontStyle: "normal",
} as const;

export const HERO_TYPE = {
  eyebrow: "font-mono text-xs uppercase tracking-[0.2em] text-dutchOrange",
  title:
    "font-serif text-balance text-[clamp(32px,3.8vw,48px)] font-normal not-italic leading-[1.06] tracking-[-0.024em] text-primary",
  subtitle:
    "max-w-[760px] font-sans text-pretty font-light text-[clamp(17px,1.9vw,21px)] leading-[1.55] text-secondary",
} as const;

export const SECTION_PAD = "py-20 lg:py-24";
export const SECTION_PAD_COMPACT = "py-14 sm:py-16";

export const EYEBROW =
  "block font-mono text-[10px] sm:text-xs font-semibold uppercase tracking-[0.2em] text-dutchOrange";

export const H2 =
  "font-sans text-display-3 text-primary text-balance break-words";

export const H2_SUB =
  "font-sans text-xl font-semibold tracking-tight text-primary sm:text-2xl";

export const LEAD =
  "max-w-3xl font-sans text-base font-light leading-relaxed text-secondary sm:text-lg";
