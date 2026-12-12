import { al } from "./al";
import { alc } from "./alc";
import { alj } from "./alj";
import { all } from "./all";
import { alm } from "./alm";
import { alp } from "./alp";
import { alpk } from "./alpk";
import { alpp } from "./alpp";
import { alw } from "./alw";
import { lppam } from "./lppam";

export const AIRLOCK_EDITORIAL_TRANSLATIONS: {
  en: Record<string, string>;
  nl: Record<string, string>;
} = {
  en: {
    ...al.en,
    ...alc.en,
    ...alj.en,
    ...all.en,
    ...alm.en,
    ...alp.en,
    ...alpk.en,
    ...alpp.en,
    ...alw.en,
    ...lppam.en,
    close_book_cta: "Start 30-Day Pilot",
    nav_platform: "Airlock",
  },
  nl: {
    ...al.nl,
    ...alc.nl,
    ...alj.nl,
    ...all.nl,
    ...alm.nl,
    ...alp.nl,
    ...alpk.nl,
    ...alpp.nl,
    ...alw.nl,
    ...lppam.nl,
    close_book_cta: "Start 30-daagse pilot",
    nav_platform: "Airlock",
  },
};
