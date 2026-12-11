"use client";

import { useEffect, useState, type RefObject } from "react";

/**
 * True when the element itself is at least `min` pixels wide. A figure can sit in a full-width band or in the
 * whitepaper's narrower column, so its layout follows its own width, not the screen's. False on the server and
 * before the first measurement, so the first render is the narrow layout, which fits everywhere.
 */
export function useWide(ref: RefObject<HTMLElement | null>, min: number): boolean {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setWide(el.clientWidth >= min);
    read();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, min]);
  return wide;
}
