"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { AssetItem } from "@/lib/api";
import type { ClientSectorKey } from "@/lib/sectorDemos";

export interface GrantDrawerPrefill {
  assetId?: string;
  vendorEmail?: string;
  reason?: string;
  mode?: "direct" | "approval";
}

export interface AddEquipmentPrefill {
  zone?: string;
  onCreated?: (asset: AssetItem) => void;
}

interface DemoOpsContextValue {
  grantDrawerOpen: boolean;
  grantPrefill: GrantDrawerPrefill;
  openGrantDrawer: (prefill?: GrantDrawerPrefill) => void;
  closeGrantDrawer: () => void;

  addEquipmentOpen: boolean;
  addEquipmentPrefill: AddEquipmentPrefill;
  openAddEquipmentDrawer: (prefill?: AddEquipmentPrefill) => void;
  closeAddEquipmentDrawer: () => void;

  tourOpen: boolean;
  tourMinimized: boolean;
  tourSectorKey: ClientSectorKey;
  tourStepIndex: number;
  visitedRoutes: ReadonlySet<string>;
  startTour: (sectorKey?: ClientSectorKey) => void;
  setTourSectorKey: (key: ClientSectorKey) => void;
  setTourStepIndex: (index: number) => void;
  setTourMinimized: (minimized: boolean) => void;
  closeTour: () => void;
  recordVisitedRoute: (route: string) => void;
}

const DemoOpsContext = createContext<DemoOpsContextValue | null>(null);

const TOUR_STORAGE_KEY = "airlock_guided_tour_v1";

export function DemoOpsProvider({ children }: { children: React.ReactNode }) {
  const [grantDrawerOpen, setGrantDrawerOpen] = useState(false);
  const [grantPrefill, setGrantPrefill] = useState<GrantDrawerPrefill>({});

  const [addEquipmentOpen, setAddEquipmentOpen] = useState(false);
  const [addEquipmentPrefill, setAddEquipmentPrefill] = useState<AddEquipmentPrefill>({});

  const [tourOpen, setTourOpen] = useState(false);
  const [tourMinimized, setTourMinimized] = useState(false);
  const [tourSectorKey, setTourSectorKeyState] = useState<ClientSectorKey>("multi_sector");
  const [tourStepIndex, setTourStepIndexState] = useState(0);
  const [visitedRoutes, setVisitedRoutes] = useState<Set<string>>(() => new Set(["/"]));

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = window.sessionStorage.getItem(TOUR_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        open?: boolean;
        minimized?: boolean;
        sectorKey?: ClientSectorKey;
        stepIndex?: number;
      };
      if (parsed.open) setTourOpen(true);
      if (parsed.minimized) setTourMinimized(true);
      if (parsed.sectorKey) setTourSectorKeyState(parsed.sectorKey);
      if (typeof parsed.stepIndex === "number") setTourStepIndexState(parsed.stepIndex);
    } catch {
      /* ignore malformed storage */
    }
  }, []);

  const persistTour = useCallback(
    (next: {
      open: boolean;
      minimized: boolean;
      sectorKey: ClientSectorKey;
      stepIndex: number;
    }) => {
      if (typeof window === "undefined") return;
      try {
        window.sessionStorage.setItem(TOUR_STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* ignore quota errors */
      }
    },
    []
  );

  const openGrantDrawer = useCallback((prefill: GrantDrawerPrefill = {}) => {
    setGrantPrefill(prefill);
    setGrantDrawerOpen(true);
  }, []);

  const closeGrantDrawer = useCallback(() => {
    setGrantDrawerOpen(false);
  }, []);

  const openAddEquipmentDrawer = useCallback((prefill: AddEquipmentPrefill = {}) => {
    setAddEquipmentPrefill(prefill);
    setAddEquipmentOpen(true);
  }, []);

  const closeAddEquipmentDrawer = useCallback(() => {
    setAddEquipmentOpen(false);
  }, []);

  const startTour = useCallback(
    (sectorKey?: ClientSectorKey) => {
      const targetKey = sectorKey ?? tourSectorKey;
      setTourSectorKeyState(targetKey);
      setTourStepIndexState(0);
      setTourMinimized(false);
      setTourOpen(true);
      persistTour({ open: true, minimized: false, sectorKey: targetKey, stepIndex: 0 });
    },
    [persistTour, tourSectorKey]
  );

  const setTourSectorKey = useCallback(
    (key: ClientSectorKey) => {
      setTourSectorKeyState(key);
      setTourStepIndexState(0);
      persistTour({ open: tourOpen, minimized: tourMinimized, sectorKey: key, stepIndex: 0 });
    },
    [persistTour, tourMinimized, tourOpen]
  );

  const setTourStepIndex = useCallback(
    (index: number) => {
      const clamped = Math.max(0, Math.min(5, index));
      setTourStepIndexState(clamped);
      persistTour({
        open: tourOpen,
        minimized: tourMinimized,
        sectorKey: tourSectorKey,
        stepIndex: clamped,
      });
    },
    [persistTour, tourMinimized, tourOpen, tourSectorKey]
  );

  const setTourMinimizedWrapped = useCallback(
    (minimized: boolean) => {
      setTourMinimized(minimized);
      persistTour({
        open: tourOpen,
        minimized,
        sectorKey: tourSectorKey,
        stepIndex: tourStepIndex,
      });
    },
    [persistTour, tourOpen, tourSectorKey, tourStepIndex]
  );

  const closeTour = useCallback(() => {
    setTourOpen(false);
    setTourMinimized(false);
    persistTour({
      open: false,
      minimized: false,
      sectorKey: tourSectorKey,
      stepIndex: tourStepIndex,
    });
  }, [persistTour, tourSectorKey, tourStepIndex]);

  const recordVisitedRoute = useCallback((route: string) => {
    setVisitedRoutes((prev) => {
      if (prev.has(route)) return prev;
      const next = new Set(prev);
      next.add(route);
      return next;
    });
  }, []);

  return (
    <DemoOpsContext.Provider
      value={{
        grantDrawerOpen,
        grantPrefill,
        openGrantDrawer,
        closeGrantDrawer,
        addEquipmentOpen,
        addEquipmentPrefill,
        openAddEquipmentDrawer,
        closeAddEquipmentDrawer,
        tourOpen,
        tourMinimized,
        tourSectorKey,
        tourStepIndex,
        visitedRoutes,
        startTour,
        setTourSectorKey,
        setTourStepIndex,
        setTourMinimized: setTourMinimizedWrapped,
        closeTour,
        recordVisitedRoute,
      }}
    >
      {children}
    </DemoOpsContext.Provider>
  );
}

export function useDemoOps(): DemoOpsContextValue {
  const ctx = useContext(DemoOpsContext);
  if (!ctx) {
    throw new Error("useDemoOps must be used inside DemoOpsProvider");
  }
  return ctx;
}
