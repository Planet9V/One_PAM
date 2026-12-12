"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useReducedMotionSafe } from "@/components/airlock/useReducedMotionSafe";

export interface UseAutoStepInViewOptions {
  /** Total number of steps or slides to cycle through. */
  count: number;
  /** Interval between automatic step advances in milliseconds. Defaults to 4500ms. */
  intervalMs?: number;
  /** Initial active index. Defaults to 0. */
  initialIndex?: number;
  /** Master toggle to enable/disable auto-stepping (for example, on landing vs docs). */
  enabled?: boolean;
  /** Whether to loop back to index 0 after the final step. Defaults to true. */
  loop?: boolean;
  /** Callback fired whenever auto-stepping advances the active index. */
  onAutoAdvance?: (nextIndex: number) => void;
}

/** Pure helper: computes whether auto-stepping should run given explicit choice and motion preference. */
export function isAutoStepActive(
  enabled: boolean,
  count: number,
  userChoice: "play" | "pause" | null,
  reducedMotion: boolean
): boolean {
  return (
    enabled &&
    count > 1 &&
    (userChoice === "play" || (userChoice === null && !reducedMotion))
  );
}

/** Pure helper: advances the step index with optional wrap-around. */
export function advanceAutoStepIndex(
  current: number,
  count: number,
  loop: boolean
): { nextIndex: number; finished: boolean } {
  if (count <= 1) return { nextIndex: current, finished: false };
  const next = current + 1;
  if (next >= count) {
    return loop
      ? { nextIndex: 0, finished: false }
      : { nextIndex: current, finished: true };
  }
  return { nextIndex: next, finished: false };
}

/**
 * Drives viewport-gated automatic progression for interactive walkthrough sections.
 * Auto-stepping runs only while the container is visible in the viewport, pauses
 * temporarily on pointer hover or keyboard focus, pauses permanently when the user
 * manually selects a step or pauses playback, and respects `prefers-reduced-motion`.
 */
export function useAutoStepInView<T extends HTMLElement = HTMLDivElement>({
  count,
  intervalMs = 4500,
  initialIndex = 0,
  enabled = true,
  loop = true,
  onAutoAdvance,
}: UseAutoStepInViewOptions) {
  const reduce = useReducedMotionSafe();
  const containerRef = useRef<T | null>(null);
  const [active, setActive] = useState(initialIndex);
  const [inView, setInView] = useState(false);
  const [hold, setHold] = useState(false);
  const [userChoice, setUserChoice] = useState<"play" | "pause" | null>(null);
  const [tickKey, setTickKey] = useState(0);

  const onAutoAdvanceRef = useRef(onAutoAdvance);
  onAutoAdvanceRef.current = onAutoAdvance;

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          setInView(entry.isIntersecting);
        }
      },
      { threshold: 0.18 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const playing = isAutoStepActive(enabled, count, userChoice, reduce);

  const running = playing && inView && !hold;

  useEffect(() => {
    if (!running || count <= 1) return;
    const id = window.setInterval(() => {
      setActive((prev) => {
        const { nextIndex, finished } = advanceAutoStepIndex(prev, count, loop);
        if (finished) {
          setUserChoice("pause");
          return prev;
        }
        onAutoAdvanceRef.current?.(nextIndex);
        return nextIndex;
      });
      setTickKey((k) => k + 1);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [running, count, intervalMs, loop]);

  /** User manually selects a step — switches to that index and pauses auto-stepping. */
  const select = useCallback((index: number) => {
    setActive(index);
    setUserChoice("pause");
    setTickKey((k) => k + 1);
  }, []);

  /** Programmatically updates active index without altering play/pause state. */
  const setActiveSilent = useCallback((index: number) => {
    setActive(index);
    setTickKey((k) => k + 1);
  }, []);

  /** Toggles between auto-playing and paused states. */
  const togglePlay = useCallback(() => {
    setUserChoice((prev) => {
      const currentlyPlaying =
        enabled && (prev === "play" || (prev === null && !reduce));
      return currentlyPlaying ? "pause" : "play";
    });
    setTickKey((k) => k + 1);
  }, [enabled, reduce]);

  const hoverProps = {
    onPointerEnter: () => setHold(true),
    onPointerLeave: () => setHold(false),
    onFocusCapture: () => setHold(true),
    onBlurCapture: (e: React.FocusEvent<HTMLElement>) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
        setHold(false);
      }
    },
  };

  return {
    containerRef,
    active,
    inView,
    playing,
    running,
    hold,
    pausedByUser: userChoice === "pause",
    tickKey,
    select,
    togglePlay,
    setActiveSilent,
    hoverProps,
  };
}
