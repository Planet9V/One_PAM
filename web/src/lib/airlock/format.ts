/**
 * Number formatting for the Airlock figures (components/airlock). Every figure on the Airlock pages comes from
 * lib/airlock/whitepaper.ts and is formatted here, so a translation string carries a {placeholder}, never a number.
 * English: "$64,000", "0.8x", "+129.9%". Dutch: "$64.000", "0,8x", "+129,9%".
 */
export type Lang = "en" | "nl";

const locale = (lang: Lang) => (lang === "nl" ? "nl-NL" : "en-US");

/** A plain number with a fixed count of decimals in the reader's language. */
export const num = (n: number, decimals = 0, lang: Lang = "en") =>
  n.toLocaleString(locale(lang), { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

/** Whole US dollars: "$64,000". */
export const usd = (n: number, lang: Lang = "en") => `$${num(Math.round(n), 0, lang)}`;

/** Short dollars: "$81k", "$614.5k", "$1.46M". */
export const usdk = (n: number, lang: Lang = "en") =>
  n >= 1_000_000 ? `$${num(n / 1_000_000, 2, lang)}M` : `$${num(n / 1000, n % 1000 ? 1 : 0, lang)}k`;

/** A multiple: "18.0x". */
export const times = (m: number, lang: Lang = "en") => `${num(m, 1, lang)}x`;

/** A signed share of a whole, from a fraction: 1.299 gives "+129.9%"; a value that rounds to zero is "0.0%". */
export const signedPct = (fraction: number, lang: Lang = "en") => {
  const s = num(Math.abs(fraction * 100), 1, lang);
  const zero = Number((fraction * 100).toFixed(1)) === 0;
  return `${zero ? "" : fraction > 0 ? "+" : "-"}${s}%`;
};

/** A share from a fraction, unsigned and whole: 0.14 gives "14%". */
export const pct0 = (fraction: number, lang: Lang = "en") => `${num(Math.round(fraction * 100), 0, lang)}%`;

/** Fills {name} tokens in a translated string. A token with no value is left as it is, so a test can catch it. */
export const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (m, k: string) => (k in values ? String(values[k]) : m));
