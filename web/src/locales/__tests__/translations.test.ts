import { describe, expect, it } from "vitest";
import { SupportedLocale, translations } from "../translations";

describe("EU 6-locale i18n parity", () => {
  it("keeps identical translation keys across en, nl, de, fr, it, and es", () => {
    const baseKeys = Object.keys(translations.en).sort();
    const locales: SupportedLocale[] = ["nl", "de", "fr", "it", "es"];

    for (const loc of locales) {
      const keys = Object.keys(translations[loc]).sort();
      expect(keys).toEqual(baseKeys);
      for (const k of keys) {
        expect(translations[loc][k].trim().length).toBeGreaterThan(0);
      }
    }
  });
});
