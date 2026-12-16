"use client";

import React, { useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  GripVertical,
  Layers,
  Plus,
  Search,
  Server,
  X,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import type { AssetItem, AssetReachabilityItem } from "@/lib/api";
import { friendlySiteName } from "@/lib/workflowStudio";
import {
  ITIL_BLOCK_CATALOG,
  ITIL_CATEGORIES,
  type ItilBlockDefinition,
  type ItilCategory,
} from "./itilCatalog";
import { ItilCategoryIcon } from "./ItilNodeCard";

interface ItilLibrarySidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  assets: readonly AssetItem[];
  reachMap: Record<string, AssetReachabilityItem | undefined>;
  onAddBlock: (block: ItilBlockDefinition) => void;
  onAddEquipment: (asset: AssetItem) => void;
  onOpenNewEquipment: () => void;
}

export function ItilLibrarySidebar({
  collapsed,
  onToggleCollapse,
  assets,
  reachMap,
  onAddBlock,
  onAddEquipment,
  onOpenNewEquipment,
}: ItilLibrarySidebarProps) {
  const [search, setSearch] = useState("");
  const [openCategories, setOpenCategories] = useState<Record<string, boolean>>({
    initiation: true,
    approval: true,
    delivery: true,
    target: true,
  });
  const [equipmentOpen, setEquipmentOpen] = useState(true);

  const q = search.trim().toLowerCase();

  const filteredBlocksByCat = useMemo(() => {
    const map: Record<ItilCategory, ItilBlockDefinition[]> = {
      initiation: [],
      approval: [],
      window: [],
      delivery: [],
      target: [],
      provisioning: [],
      notification: [],
      closeout: [],
    };
    for (const blk of ITIL_BLOCK_CATALOG) {
      if (
        !q ||
        `${blk.label} ${blk.description} ${blk.category} ${blk.blockType}`
          .toLowerCase()
          .includes(q)
      ) {
        map[blk.category].push(blk);
      }
    }
    return map;
  }, [q]);

  const filteredAssets = useMemo(() => {
    if (!q) return assets.slice(0, 18);
    return assets
      .filter((a) =>
        `${a.name} ${a.id} ${a.zone} ${a.protocols.join(" ")}`.toLowerCase().includes(q)
      )
      .slice(0, 18);
  }, [assets, q]);

  if (collapsed) {
    return (
      <div className="flex w-10 shrink-0 flex-col items-center gap-3 border-r border-hairline bg-surface py-3">
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Expand ITIL Process Library"
          aria-label="Expand ITIL Process Library"
          className="cursor-pointer rounded-md p-1.5 text-muted hover:bg-subtle hover:text-primary"
        >
          <ChevronRight className="size-4" />
        </button>
        <Layers className="size-4 text-dutchOrange" />
      </div>
    );
  }

  return (
    <aside
      data-testid="itil-library-sidebar"
      className="flex w-[280px] shrink-0 flex-col border-r border-hairline bg-surface"
    >
      <div className="flex items-center justify-between gap-2 border-b border-hairline px-3 py-2.5">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-primary">
          <Layers className="size-4 text-dutchOrange" />
          <span>ITIL Process Library</span>
        </div>
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Collapse Library"
          aria-label="Collapse Library"
          className="cursor-pointer rounded p-1 text-muted hover:bg-subtle hover:text-primary"
        >
          <ChevronLeft className="size-3.5" />
        </button>
      </div>

      <div className="border-b border-hairline p-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search blocks or PLC/HMI..."
            aria-label="Search ITIL blocks or equipment"
            className="h-8 pl-8 pr-7 text-xs"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer text-muted hover:text-primary"
            >
              <X className="size-3" />
            </button>
          )}
        </div>
        <p className="mt-1.5 text-[11px] text-muted">
          Drag any card onto the canvas (or click to append).
        </p>
      </div>

      <div className="flex-1 space-y-1 overflow-y-auto p-2.5">
        {ITIL_CATEGORIES.map((cat) => {
          const blocks = filteredBlocksByCat[cat.id];
          if (blocks.length === 0) return null;
          const isOpen = Boolean(q) || Boolean(openCategories[cat.id]);
          return (
            <div key={cat.id} className="rounded-lg border border-hairline/70 bg-subtle/40">
              <button
                type="button"
                onClick={() =>
                  setOpenCategories((prev) => ({ ...prev, [cat.id]: !prev[cat.id] }))
                }
                className="flex w-full cursor-pointer items-center justify-between gap-2 px-2.5 py-2 text-left text-xs font-semibold text-primary hover:bg-subtle"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className={`size-2 shrink-0 rounded-full ${cat.dotClass}`} />
                  <ItilCategoryIcon category={cat.id} className="size-3.5 shrink-0 text-secondary" />
                  <span className="truncate">{cat.label}</span>
                </span>
                <ChevronDown
                  className={`size-3.5 shrink-0 text-muted transition-transform ${
                    isOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {isOpen && (
                <div className="space-y-1.5 border-t border-hairline/60 p-2">
                  {blocks.map((blk) => (
                    <div
                      key={blk.blockType}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData(
                          "application/airlock-itil-block",
                          JSON.stringify({ type: "block", blockType: blk.blockType })
                        );
                        e.dataTransfer.effectAllowed = "move";
                      }}
                      onClick={() => onAddBlock(blk)}
                      className="flex cursor-grab items-start justify-between gap-2 rounded-lg border border-hairline bg-surface px-2.5 py-2 text-xs transition-colors hover:border-dutchOrange/60 active:cursor-grabbing"
                    >
                      <div className="flex min-w-0 items-start gap-1.5">
                        <GripVertical className="mt-0.5 size-3.5 shrink-0 text-muted" />
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-primary">{blk.label}</div>
                          <div className="line-clamp-2 text-[11px] leading-snug text-secondary">
                            {blk.description}
                          </div>
                        </div>
                      </div>
                      <Plus className="mt-0.5 size-3.5 shrink-0 text-dutchOrange" />
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}

        {/* Live OT Equipment Drawer */}
        <div className="rounded-lg border border-hairline/70 bg-subtle/40">
          <div className="flex items-center justify-between gap-1 px-2.5 py-2">
            <button
              type="button"
              onClick={() => setEquipmentOpen((o) => !o)}
              className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left text-xs font-semibold text-primary"
            >
              <Server className="size-3.5 shrink-0 text-rose-500" />
              <span className="truncate">Live OT Equipment ({assets.length})</span>
            </button>
            <button
              type="button"
              onClick={onOpenNewEquipment}
              className="cursor-pointer rounded px-1.5 py-0.5 text-[11px] font-semibold text-dutchOrange hover:bg-subtle"
            >
              + New
            </button>
          </div>

          {(equipmentOpen || Boolean(q)) && (
            <div className="max-h-[260px] space-y-1.5 overflow-y-auto border-t border-hairline/60 p-2">
              {filteredAssets.map((asset) => {
                const online = reachMap[asset.id]?.reachable === true;
                return (
                  <div
                    key={asset.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData(
                        "application/airlock-itil-block",
                        JSON.stringify({ type: "equipment", assetId: asset.id })
                      );
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    onClick={() => onAddEquipment(asset)}
                    className="flex cursor-grab items-center justify-between gap-2 rounded-lg border border-hairline bg-surface px-2.5 py-1.5 text-xs transition-colors hover:border-dutchOrange/60 active:cursor-grabbing"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className={`size-2 shrink-0 rounded-full ${
                          online ? "bg-emerald-500" : "bg-muted/50"
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="truncate font-medium text-primary">{asset.name}</div>
                        <div className="truncate font-mono text-[10px] text-muted">
                          {asset.protocols[0] || "OT"} · {friendlySiteName(asset.zone)}
                        </div>
                      </div>
                    </div>
                    <Plus className="size-3.5 shrink-0 text-muted" />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
