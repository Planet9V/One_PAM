"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { SupportedLocale, translations } from "@/locales/translations";

interface LanguageContextValue {
  locale: SupportedLocale;
  setLocale: (locale: SupportedLocale) => void;
  t: (key: string) => string;
}

const LanguageContext = createContext<LanguageContextValue | undefined>(undefined);

const VALID_LOCALES = new Set<SupportedLocale>(["en", "nl", "de", "fr", "it", "es"]);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<SupportedLocale>("en");

  useEffect(() => {
    try {
      const saved = localStorage.getItem("airlock_locale") as SupportedLocale | null;
      if (saved && VALID_LOCALES.has(saved)) {
        setLocaleState(saved);
      }
    } catch {
      // Ignore storage access errors in locked-down browsers
    }
  }, []);

  const setLocale = (next: SupportedLocale) => {
    setLocaleState(next);
    try {
      localStorage.setItem("airlock_locale", next);
    } catch {
      // Ignore storage write errors
    }
  };

  const t = (key: string): string => {
    const dict = translations[locale] || translations.en;
    return dict[key] || translations.en[key] || key;
  };

  return (
    <LanguageContext.Provider value={{ locale, setLocale, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error("useLanguage must be used within a LanguageProvider");
  }
  return ctx;
}
