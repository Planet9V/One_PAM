"use client";

import { useEffect, useRef, type RefObject } from "react";

/**
 * Calls `onView` once, the first time the element is at least 20% on screen. Without IntersectionObserver (jsdom,
 * old browsers) it does nothing: the figure already shows its final state, so nothing is lost.
 */
export function useInViewOnce(ref: RefObject<Element | null>, onView: () => void, enabled = true) {
  const cb = useRef(onView);
  cb.current = onView;
  useEffect(() => {
    const el = ref.current;
    if (!enabled || !el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (es) => {
        if (es.some((e) => e.isIntersecting)) {
          io.disconnect();
          cb.current();
        }
      },
      { threshold: 0.2 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [ref, enabled]);
}

/** The language of the page as the formatters take it. */
export const fmtLang = (language: string): "en" | "nl" => (language === "nl" ? "nl" : "en");
