"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useMetaQuery } from "@/hooks/useAirlockQueries";

export type WorkstationPresetId =
  | "sapphire-console"
  | "obsidian-substation"
  | "alabaster-lab"
  | "none-grid"
  | "custom";

export interface WorkstationPresetSpec {
  id: WorkstationPresetId;
  label: string;
  subtitle: string;
  imageUrl: string | null;
  recommendedTheme: "dark" | "light";
}

export const WORKSTATION_PRESETS: WorkstationPresetSpec[] = [
  {
    id: "sapphire-console",
    label: "Sapphire Hardware Monolith",
    subtitle: "CNC anodized bezel + smoked optical glass",
    imageUrl: "/plates/sapphire-console.webp",
    recommendedTheme: "dark",
  },
  {
    id: "obsidian-substation",
    label: "Obsidian Substation Gallery",
    subtitle: "Brutalist concrete + recessed orange datum",
    imageUrl: "/plates/obsidian-substation.webp",
    recommendedTheme: "dark",
  },
  {
    id: "alabaster-lab",
    label: "Alabaster Swiss Lab",
    subtitle: "Daylight architectural concrete + aluminum",
    imageUrl: "/plates/alabaster-lab.webp",
    recommendedTheme: "light",
  },
  {
    id: "none-grid",
    label: "Pure Orthographic Grid",
    subtitle: "Minimalist drafted coordinate plane only",
    imageUrl: null,
    recommendedTheme: "dark",
  },
  {
    id: "custom",
    label: "Custom / Generated Plate",
    subtitle: "Uploaded facility photo or AI/procedural plate",
    imageUrl: null,
    recommendedTheme: "dark",
  },
];

export interface WorkstationCanvasConfig {
  preset: WorkstationPresetId;
  customBackgroundDataUrl: string;
  glassAlpha: number;
  glassBlurPx: number;
  wireframeEnabled: boolean;
  parallaxEnabled: boolean;
}

const DEFAULT_CONFIG: WorkstationCanvasConfig = {
  preset: "sapphire-console",
  customBackgroundDataUrl: "",
  glassAlpha: 0.34,
  glassBlurPx: 14,
  wireframeEnabled: true,
  parallaxEnabled: true,
};

const STORAGE_KEY = "airlock_ws_canvas_v1";

function normalizePreset(value: string | undefined | null): WorkstationPresetId {
  const v = (value || "").trim() as WorkstationPresetId;
  return WORKSTATION_PRESETS.some((p) => p.id === v) ? v : "sapphire-console";
}

interface WorkstationCanvasContextValue {
  config: WorkstationCanvasConfig;
  hasLocalOverride: boolean;
  effectiveBackgroundUrl: (theme: "dark" | "light") => string | null;
  updateLocalConfig: (patch: Partial<WorkstationCanvasConfig>) => void;
  resetLocalOverrides: () => void;
  applyOrgConfig: (patch: Partial<WorkstationCanvasConfig>) => void;
}

const WorkstationCanvasContext = createContext<WorkstationCanvasContextValue | undefined>(
  undefined
);

export function WorkstationCanvasProvider({ children }: { children: React.ReactNode }) {
  const metaQuery = useMetaQuery();
  const [localOverride, setLocalOverride] = useState<Partial<WorkstationCanvasConfig> | null>(
    null
  );
  const [orgConfig, setOrgConfig] = useState<WorkstationCanvasConfig>(DEFAULT_CONFIG);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<WorkstationCanvasConfig>;
        if (parsed && typeof parsed === "object") {
          setLocalOverride(parsed);
        }
      }
    } catch {
      // Ignore corrupt local storage entries
    }
  }, []);

  useEffect(() => {
    const ws = metaQuery.data?.workstation;
    if (!ws) return;
    setOrgConfig({
      preset: normalizePreset(ws.background_preset),
      customBackgroundDataUrl: ws.background_custom_data_url || "",
      glassAlpha:
        typeof ws.glass_alpha === "number"
          ? Math.max(0.15, Math.min(0.75, ws.glass_alpha))
          : DEFAULT_CONFIG.glassAlpha,
      glassBlurPx:
        typeof ws.glass_blur_px === "number"
          ? Math.max(0, Math.min(32, Math.round(ws.glass_blur_px)))
          : DEFAULT_CONFIG.glassBlurPx,
      wireframeEnabled:
        typeof ws.wireframe_enabled === "boolean" ? ws.wireframe_enabled : true,
      parallaxEnabled: typeof ws.parallax_enabled === "boolean" ? ws.parallax_enabled : true,
    });
  }, [metaQuery.data]);

  const config = useMemo<WorkstationCanvasConfig>(
    () => ({
      ...orgConfig,
      ...(localOverride ?? {}),
    }),
    [orgConfig, localOverride]
  );

  // Sync live CSS optical glass variables onto <html>
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--ws-glass-alpha", config.glassAlpha.toFixed(2));
    root.style.setProperty("--ws-glass-blur", `${config.glassBlurPx}px`);
  }, [config.glassAlpha, config.glassBlurPx]);

  const updateLocalConfig = useCallback((patch: Partial<WorkstationCanvasConfig>) => {
    setLocalOverride((prev) => {
      const next = { ...(prev ?? {}), ...patch };
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  }, []);

  const resetLocalOverrides = useCallback(() => {
    setLocalOverride(null);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const applyOrgConfig = useCallback((patch: Partial<WorkstationCanvasConfig>) => {
    setOrgConfig((prev) => ({ ...prev, ...patch }));
    setLocalOverride(null);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const effectiveBackgroundUrl = useCallback(
    (theme: "dark" | "light"): string | null => {
      if (config.preset === "none-grid") return null;
      if (config.preset === "custom") {
        if (config.customBackgroundDataUrl) return config.customBackgroundDataUrl;
        return theme === "light" ? "/plates/alabaster-lab.webp" : "/plates/sapphire-console.webp";
      }
      const found = WORKSTATION_PRESETS.find((p) => p.id === config.preset);
      if (found?.imageUrl) return found.imageUrl;
      return theme === "light" ? "/plates/alabaster-lab.webp" : "/plates/sapphire-console.webp";
    },
    [config.preset, config.customBackgroundDataUrl]
  );

  const value = useMemo(
    () => ({
      config,
      hasLocalOverride: Boolean(localOverride && Object.keys(localOverride).length > 0),
      effectiveBackgroundUrl,
      updateLocalConfig,
      resetLocalOverrides,
      applyOrgConfig,
    }),
    [config, localOverride, effectiveBackgroundUrl, updateLocalConfig, resetLocalOverrides, applyOrgConfig]
  );

  return (
    <WorkstationCanvasContext.Provider value={value}>
      {children}
    </WorkstationCanvasContext.Provider>
  );
}

export function useWorkstationCanvas(): WorkstationCanvasContextValue {
  const ctx = useContext(WorkstationCanvasContext);
  if (!ctx) {
    throw new Error("useWorkstationCanvas must be used within a WorkstationCanvasProvider");
  }
  return ctx;
}
