"use client";

import React, { useEffect, useRef } from "react";

interface ScrollProgressHairlineProps {
  /** Positioning mode: 'fixed' pins to viewport top, 'embedded' sits along a sticky bar's bottom rim. */
  placement?: "fixed" | "embedded";
}

/**
 * Zero-rerender 2px Dutch-Orange scroll reading hairline with leading optical ember.
 * Updates via passive scroll listener + rAF so long commercial and benchmark pages
 * stay silky 60fps with zero React state churn.
 */
export function ScrollProgressHairline({
  placement = "fixed",
}: ScrollProgressHairlineProps) {
  const barRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let rafId = 0;

    const update = () => {
      rafId = 0;
      const el = barRef.current;
      if (!el) return;
      const doc = document.documentElement;
      const maxScroll = Math.max(1, doc.scrollHeight - window.innerHeight);
      const pct = Math.min(1, Math.max(0, window.scrollY / maxScroll));
      el.style.transform = `scaleX(${pct.toFixed(4)})`;
    };

    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(update);
      }
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  const wrapperClass =
    placement === "embedded"
      ? "pointer-events-none absolute inset-x-4 bottom-0 h-[2px] overflow-hidden rounded-full bg-white/[0.06] print:hidden"
      : "pointer-events-none fixed inset-x-0 top-0 z-50 h-[2px] bg-transparent print:hidden";

  return (
    <div className={wrapperClass} aria-hidden="true" data-testid="scroll-progress-hairline">
      <div
        ref={barRef}
        className="h-full w-full origin-left bg-gradient-to-r from-[#C64405] via-[#E05A10] to-[#FF8A4C] shadow-[0_0_8px_rgba(240,100,24,0.75)]"
        style={{ transform: "scaleX(0)" }}
      />
    </div>
  );
}
