"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowDownAZ,
  ArrowUpAZ,
  ChevronDown,
  ChevronRight,
  Columns3,
  Grid2X2,
  Grid3X3,
  LayoutGrid,
  List as ListIcon,
  Search,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  type CollectionFacet,
  type CollectionKanbanColumn,
  type CollectionSortOption,
  type CollectionViewMode,
  filterCollectionItems,
  groupCollectionForKanban,
  readSavedViewMode,
  sortCollectionItems,
  type SortDirection,
  VIEW_MODE_OPTIONS,
  writeSavedViewMode,
} from "./collectionModel";

export interface CollectionListColumn<T> {
  id: string;
  label: string;
  sortId?: string;
  className?: string;
  render: (item: T) => React.ReactNode;
}

export interface CollectionItemVisual {
  title: string;
  subtitle?: string;
  meta?: string;
  icon: React.ReactNode;
  iconBgClass?: string;
  statusLabel?: string;
  statusVariant?: "success" | "warning" | "danger" | "info" | "default";
  statusDotClass?: string;
  badges?: React.ReactNode;
  tags?: string[];
  actions?: React.ReactNode;
}

export interface CollectionExplorerProps<T> {
  items: readonly T[];
  getKey: (item: T) => string;
  getSearchText: (item: T) => string;
  getVisual: (item: T) => CollectionItemVisual;
  storageKey?: string;
  defaultViewMode?: CollectionViewMode;
  availableModes?: readonly CollectionViewMode[];
  searchPlaceholder?: string;
  facets?: readonly CollectionFacet<T>[];
  sortOptions?: readonly CollectionSortOption<T>[];
  defaultSortId?: string;
  defaultSortDirection?: SortDirection;
  kanbanColumns?: readonly CollectionKanbanColumn[];
  getKanbanColumnId?: (item: T) => string;
  hideEmptyKanbanColumns?: boolean;
  onMoveKanbanItem?: (item: T, targetColumnId: string) => void;
  listColumns?: readonly CollectionListColumn<T>[];
  selectedId?: string | null;
  onSelectItem?: (item: T) => void;
  toolbarRight?: React.ReactNode;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: React.ReactNode;
  itemNoun?: string;
}

function ViewModeIcon({ mode, className }: { mode: CollectionViewMode; className?: string }) {
  switch (mode) {
    case "kanban":
      return <Columns3 className={className} />;
    case "cards":
      return <LayoutGrid className={className} />;
    case "list":
      return <ListIcon className={className} />;
    case "icons-sm":
      return <Grid3X3 className={className} />;
    case "icons-lg":
      return <Grid2X2 className={className} />;
  }
}

export function CollectionExplorer<T>({
  items,
  getKey,
  getSearchText,
  getVisual,
  storageKey,
  defaultViewMode = "kanban",
  availableModes,
  searchPlaceholder = "Search items...",
  facets = [],
  sortOptions = [],
  defaultSortId,
  defaultSortDirection = "asc",
  kanbanColumns = [],
  getKanbanColumnId,
  hideEmptyKanbanColumns = false,
  onMoveKanbanItem,
  listColumns,
  selectedId,
  onSelectItem,
  toolbarRight,
  emptyTitle = "No matching items",
  emptyDescription = "Try clearing filters or adjusting your search query.",
  emptyAction,
  itemNoun = "items",
}: CollectionExplorerProps<T>) {
  const allowedModes = useMemo<CollectionViewMode[]>(() => {
    const base = availableModes
      ? [...availableModes]
      : VIEW_MODE_OPTIONS.map((v) => v.id);
    if (kanbanColumns.length === 0 || !getKanbanColumnId) {
      return base.filter((m) => m !== "kanban");
    }
    return base;
  }, [availableModes, kanbanColumns.length, getKanbanColumnId]);

  const effectiveDefaultMode = allowedModes.includes(defaultViewMode)
    ? defaultViewMode
    : (allowedModes[0] ?? "cards");

  const [viewMode, setViewMode] = useState<CollectionViewMode>(effectiveDefaultMode);
  const [query, setQuery] = useState("");
  const [activeFacets, setActiveFacets] = useState<Record<string, string>>({});
  const [sortId, setSortId] = useState<string>(defaultSortId || sortOptions[0]?.id || "");
  const [sortDir, setSortDir] = useState<SortDirection>(defaultSortDirection);
  const [collapsedCols, setCollapsedCols] = useState<Record<string, boolean>>({});
  const [draggingKey, setDraggingKey] = useState<string | null>(null);
  const [dragOverColId, setDragOverColId] = useState<string | null>(null);

  useEffect(() => {
    const saved = readSavedViewMode(storageKey, effectiveDefaultMode);
    if (allowedModes.includes(saved)) {
      setViewMode(saved);
    }
  }, [storageKey, effectiveDefaultMode, allowedModes]);

  const handleSetViewMode = (mode: CollectionViewMode) => {
    setViewMode(mode);
    writeSavedViewMode(storageKey, mode);
  };

  const activeSortOption = useMemo(
    () => sortOptions.find((s) => s.id === sortId) ?? sortOptions[0],
    [sortOptions, sortId]
  );

  const filteredItems = useMemo(
    () =>
      filterCollectionItems(items, {
        query,
        getSearchText,
        facets,
        activeFacets,
      }),
    [items, query, getSearchText, facets, activeFacets]
  );

  const sortedItems = useMemo(
    () => sortCollectionItems(filteredItems, activeSortOption, sortDir),
    [filteredItems, activeSortOption, sortDir]
  );

  const groupedColumns = useMemo(() => {
    if (!getKanbanColumnId || kanbanColumns.length === 0) return [];
    const grouped = groupCollectionForKanban(sortedItems, kanbanColumns, getKanbanColumnId);
    return hideEmptyKanbanColumns ? grouped.filter((g) => g.items.length > 0) : grouped;
  }, [sortedItems, kanbanColumns, getKanbanColumnId, hideEmptyKanbanColumns]);

  const hasActiveFilters =
    query.trim().length > 0 ||
    Object.values(activeFacets).some((v) => v && v !== "all");

  const clearAllFilters = () => {
    setQuery("");
    setActiveFacets({});
  };

  const toggleHeaderSort = (targetSortId?: string) => {
    if (!targetSortId) return;
    if (sortId === targetSortId) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortId(targetSortId);
      setSortDir("asc");
    }
  };

  const handleKanbanDrop = (targetColumnId: string) => {
    setDragOverColId(null);
    if (!draggingKey || !onMoveKanbanItem) return;
    const found = items.find((it) => getKey(it) === draggingKey);
    setDraggingKey(null);
    if (found && getKanbanColumnId?.(found) !== targetColumnId) {
      onMoveKanbanItem(found, targetColumnId);
    }
  };

  return (
    <div className="space-y-3" data-testid={storageKey ? `collection-${storageKey}` : "collection-explorer"}>
      {/* Unified Search, Sort & 5-Mode View Switcher Toolbar */}
      <div className="flex flex-col gap-2.5 rounded-xl border border-hairline bg-subtle p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Search Input */}
          <div className="relative min-w-[210px] flex-1 max-w-sm">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              className="h-8 pl-8 pr-7 text-xs"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer rounded p-0.5 text-muted hover:text-primary"
              >
                <X className="size-3" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Sort Controls */}
            {sortOptions.length > 0 && (
              <div className="flex items-center gap-1">
                <Select value={activeSortOption?.id ?? ""} onValueChange={setSortId}>
                  <SelectTrigger
                    aria-label="Sort items by"
                    className="h-8 w-[148px] bg-surface text-xs"
                  >
                    <SelectValue placeholder="Sort by" />
                  </SelectTrigger>
                  <SelectContent>
                    {sortOptions.map((opt) => (
                      <SelectItem key={opt.id} value={opt.id}>
                        Sort: {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="size-8 cursor-pointer bg-surface p-0"
                  title={sortDir === "asc" ? "Ascending (click for descending)" : "Descending (click for ascending)"}
                  aria-label={sortDir === "asc" ? "Sort ascending" : "Sort descending"}
                  onClick={() => setSortDir((d) => (d === "asc" ? "desc" : "asc"))}
                >
                  {sortDir === "asc" ? (
                    <ArrowUpAZ className="size-3.5 text-secondary" />
                  ) : (
                    <ArrowDownAZ className="size-3.5 text-dutchOrange" />
                  )}
                </Button>
              </div>
            )}

            {/* 5-Mode View Switcher */}
            <div
              role="group"
              aria-label="View mode"
              className="inline-flex items-center rounded-lg border border-hairline bg-surface p-0.5"
            >
              {VIEW_MODE_OPTIONS.filter((opt) => allowedModes.includes(opt.id)).map((opt) => {
                const active = viewMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`view-mode-${opt.id}`}
                    aria-pressed={active}
                    title={opt.label}
                    onClick={() => handleSetViewMode(opt.id)}
                    className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-[11px] font-medium transition-colors ${
                      active
                        ? "bg-dutchOrange text-white shadow-xs"
                        : "text-secondary hover:bg-subtle hover:text-primary"
                    }`}
                  >
                    <ViewModeIcon mode={opt.id} className="size-3.5 shrink-0" />
                    <span className="hidden xl:inline">{opt.shortLabel}</span>
                  </button>
                );
              })}
            </div>

            {toolbarRight}
          </div>
        </div>

        {/* Facet Filter Pills & Compact Dropdown Chips + Active Count */}
        {(facets.length > 0 || hasActiveFilters) && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline/70 pt-2">
            <div className="flex flex-wrap items-center gap-2">
              {facets.map((facet) => {
                const selectedVal = activeFacets[facet.id] ?? "all";
                if (facet.display === "dropdown") {
                  const isFiltered = selectedVal !== "all";
                  return (
                    <div key={facet.id} className="inline-flex items-center">
                      <Select
                        value={selectedVal}
                        onValueChange={(val) =>
                          setActiveFacets((prev) => ({ ...prev, [facet.id]: val }))
                        }
                      >
                        <SelectTrigger
                          aria-label={`Filter by ${facet.label}`}
                          data-testid={`dropdown-facet-${facet.id}`}
                          className={`h-7 w-auto min-w-[124px] gap-1.5 rounded-full px-2.5 text-[11px] font-medium ${
                            isFiltered
                              ? "border-dutchOrange/60 bg-dutchOrange/12 text-dutchOrange"
                              : "border-hairline bg-surface text-secondary hover:text-primary"
                          }`}
                        >
                          <span className="text-[10px] font-semibold uppercase tracking-wider opacity-70">
                            {facet.label}:
                          </span>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {facet.options.map((opt) => (
                            <SelectItem key={opt.id} value={opt.id}>
                              {opt.label}
                              {opt.count !== undefined ? ` (${opt.count})` : ""}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  );
                }
                return (
                  <div key={facet.id} className="flex flex-wrap items-center gap-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                      {facet.label}:
                    </span>
                    {facet.options.map((opt) => {
                      const active = selectedVal === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            setActiveFacets((prev) => ({ ...prev, [facet.id]: opt.id }))
                          }
                          className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                            active
                              ? "border-dutchOrange/50 bg-dutchOrange/12 text-dutchOrange"
                              : "border-hairline bg-surface text-secondary hover:border-dutchOrange/30 hover:text-primary"
                          }`}
                        >
                          <span>{opt.label}</span>
                          {opt.count !== undefined && (
                            <span className="font-mono text-[10px] opacity-75">{opt.count}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>

            <div className="flex items-center gap-2 text-[11px] text-muted">
              <span className="font-mono">
                {sortedItems.length} / {items.length} {itemNoun}
              </span>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="cursor-pointer font-medium text-dutchOrange hover:underline"
                >
                  Reset filters
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Empty State */}
      {sortedItems.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-hairline bg-subtle/40 p-6 text-xs">
          <div>
            <div className="font-semibold text-primary">{emptyTitle}</div>
            <p className="mt-0.5 text-secondary">{emptyDescription}</p>
          </div>
          <div className="flex items-center gap-2">
            {hasActiveFilters && (
              <Button type="button" size="sm" variant="outline" onClick={clearAllFilters}>
                Clear Filters
              </Button>
            )}
            {emptyAction}
          </div>
        </div>
      ) : viewMode === "kanban" && groupedColumns.length > 0 ? (
        /* 1. KANBAN BOARD VIEW */
        <div className="flex gap-3 overflow-x-auto pb-2">
          {groupedColumns.map((col) => {
            const collapsed = Boolean(collapsedCols[col.id]);
            const isDropTarget = dragOverColId === col.id;
            return (
              <div
                key={col.id}
                onDragOver={(e) => {
                  if (!onMoveKanbanItem) return;
                  e.preventDefault();
                  setDragOverColId(col.id);
                }}
                onDragLeave={() => {
                  if (dragOverColId === col.id) setDragOverColId(null);
                }}
                onDrop={(e) => {
                  if (!onMoveKanbanItem) return;
                  e.preventDefault();
                  handleKanbanDrop(col.id);
                }}
                className={`flex shrink-0 flex-col rounded-xl border bg-subtle/40 transition-colors ${
                  collapsed ? "w-12" : "w-[300px] sm:w-[320px]"
                } ${
                  isDropTarget
                    ? "border-dutchOrange bg-dutchOrange/5"
                    : "border-hairline"
                }`}
              >
                <div className="flex items-center justify-between gap-2 border-b border-hairline px-3 py-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedCols((prev) => ({ ...prev, [col.id]: !prev[col.id] }))
                    }
                    className="flex min-w-0 cursor-pointer items-center gap-2 text-left"
                    title={collapsed ? `Expand ${col.label}` : `Collapse ${col.label}`}
                  >
                    {collapsed ? (
                      <ChevronRight className="size-3.5 shrink-0 text-muted" />
                    ) : (
                      <ChevronDown className="size-3.5 shrink-0 text-muted" />
                    )}
                    <span
                      className={`size-2 shrink-0 rounded-full ${col.accentClass ?? "bg-dutchOrange"}`}
                    />
                    {!collapsed && (
                      <span className="truncate text-xs font-semibold text-primary">
                        {col.label}
                      </span>
                    )}
                  </button>
                  {!collapsed && (
                    <Badge variant="default" className="font-mono text-[10px]">
                      {col.items.length}
                    </Badge>
                  )}
                </div>

                {!collapsed && (
                  <div className="flex flex-1 flex-col gap-2 p-2.5">
                    {col.items.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-hairline/80 px-3 py-5 text-center text-[11px] text-muted">
                        No {itemNoun} in {col.label}
                      </div>
                    ) : (
                      col.items.map((item) => {
                        const key = getKey(item);
                        const v = getVisual(item);
                        const selected = selectedId === key;
                        return (
                          <div
                            key={key}
                            draggable={Boolean(onMoveKanbanItem)}
                            onDragStart={() => setDraggingKey(key)}
                            onDragEnd={() => {
                              setDraggingKey(null);
                              setDragOverColId(null);
                            }}
                            onClick={onSelectItem ? () => onSelectItem(item) : undefined}
                            className={`rounded-lg border bg-surface p-3 shadow-xs transition-colors ${
                              onSelectItem ? "cursor-pointer" : ""
                            } ${
                              selected
                                ? "border-dutchOrange ring-1 ring-dutchOrange/30"
                                : "border-hairline hover:border-dutchOrange/40"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex min-w-0 items-start gap-2">
                                <div
                                  className={`mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md ${
                                    v.iconBgClass ?? "bg-subtle text-dutchOrange"
                                  }`}
                                >
                                  {v.icon}
                                </div>
                                <div className="min-w-0">
                                  <div className="truncate text-xs font-semibold text-primary">
                                    {v.title}
                                  </div>
                                  {v.subtitle && (
                                    <div className="truncate text-[11px] text-secondary">
                                      {v.subtitle}
                                    </div>
                                  )}
                                </div>
                              </div>
                              {v.statusLabel && (
                                <Badge variant={v.statusVariant ?? "default"} className="shrink-0">
                                  {v.statusLabel}
                                </Badge>
                              )}
                            </div>

                            {v.meta && (
                              <div className="mt-2 truncate font-mono text-[10px] text-muted">
                                {v.meta}
                              </div>
                            )}

                            {(v.badges || (v.tags && v.tags.length > 0)) && (
                              <div className="mt-2 flex flex-wrap items-center gap-1">
                                {v.badges}
                                {(v.tags ?? []).slice(0, 3).map((tag) => (
                                  <span
                                    key={tag}
                                    className="rounded border border-hairline bg-subtle px-1.5 py-0.5 text-[10px] text-secondary"
                                  >
                                    {tag}
                                  </span>
                                ))}
                              </div>
                            )}

                            {v.actions && (
                              <div
                                className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-hairline/70 pt-2"
                                onClick={(e) => e.stopPropagation()}
                              >
                                {v.actions}
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : viewMode === "cards" ? (
        /* 2. CARDS GRID VIEW */
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {sortedItems.map((item) => {
            const key = getKey(item);
            const v = getVisual(item);
            const selected = selectedId === key;
            return (
              <div
                key={key}
                onClick={onSelectItem ? () => onSelectItem(item) : undefined}
                className={`flex flex-col justify-between rounded-xl border bg-surface p-3.5 shadow-xs transition-colors ${
                  onSelectItem ? "cursor-pointer" : ""
                } ${
                  selected
                    ? "border-dutchOrange ring-1 ring-dutchOrange/30"
                    : "border-hairline hover:border-dutchOrange/40"
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div
                        className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${
                          v.iconBgClass ?? "bg-subtle text-dutchOrange"
                        }`}
                      >
                        {v.icon}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-primary">
                          {v.title}
                        </div>
                        {v.subtitle && (
                          <div className="truncate text-[11px] text-secondary">{v.subtitle}</div>
                        )}
                      </div>
                    </div>
                    {v.statusLabel && (
                      <Badge variant={v.statusVariant ?? "default"} className="shrink-0">
                        {v.statusLabel}
                      </Badge>
                    )}
                  </div>

                  {v.meta && (
                    <div className="mt-2.5 truncate font-mono text-[11px] text-muted">{v.meta}</div>
                  )}

                  {(v.badges || (v.tags && v.tags.length > 0)) && (
                    <div className="mt-2 flex flex-wrap items-center gap-1">
                      {v.badges}
                      {(v.tags ?? []).slice(0, 4).map((tag) => (
                        <span
                          key={tag}
                          className="rounded border border-hairline bg-subtle px-1.5 py-0.5 text-[10px] text-secondary"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {v.actions && (
                  <div
                    className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-hairline/70 pt-2.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {v.actions}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : viewMode === "list" ? (
        /* 3. SORTABLE COMPACT LIST VIEW */
        <div className="overflow-x-auto rounded-xl border border-hairline bg-surface">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-hairline bg-subtle/60 text-[10px] font-semibold uppercase tracking-wider text-muted">
                {listColumns && listColumns.length > 0 ? (
                  <>
                    {listColumns.map((col) => (
                      <th key={col.id} className={`px-3 py-2 ${col.className ?? ""}`}>
                        {col.sortId ? (
                          <button
                            type="button"
                            onClick={() => toggleHeaderSort(col.sortId)}
                            className="inline-flex cursor-pointer items-center gap-1 hover:text-primary"
                          >
                            <span>{col.label}</span>
                            {sortId === col.sortId && (
                              <span className="text-dutchOrange">
                                {sortDir === "asc" ? "↑" : "↓"}
                              </span>
                            )}
                          </button>
                        ) : (
                          col.label
                        )}
                      </th>
                    ))}
                    <th className="px-3 py-2 text-right">Actions</th>
                  </>
                ) : (
                  <>
                    <th className="px-3 py-2">Item</th>
                    <th className="px-3 py-2">Details</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2 text-right">Actions</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline/70">
              {sortedItems.map((item) => {
                const key = getKey(item);
                const v = getVisual(item);
                const selected = selectedId === key;
                return (
                  <tr
                    key={key}
                    onClick={onSelectItem ? () => onSelectItem(item) : undefined}
                    className={`transition-colors ${onSelectItem ? "cursor-pointer" : ""} ${
                      selected ? "bg-dutchOrange/8" : "hover:bg-subtle/60"
                    }`}
                  >
                    {listColumns && listColumns.length > 0 ? (
                      <>
                        {listColumns.map((col) => (
                          <td key={col.id} className={`px-3 py-2 align-middle ${col.className ?? ""}`}>
                            {col.render(item)}
                          </td>
                        ))}
                        <td
                          className="px-3 py-2 text-right align-middle"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex flex-wrap items-center justify-end gap-1">
                            {v.actions}
                          </div>
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-2">
                            <div
                              className={`flex size-6 shrink-0 items-center justify-center rounded ${
                                v.iconBgClass ?? "bg-subtle text-dutchOrange"
                              }`}
                            >
                              {v.icon}
                            </div>
                            <div className="min-w-0">
                              <div className="truncate font-semibold text-primary">{v.title}</div>
                              {v.subtitle && (
                                <div className="truncate text-[11px] text-secondary">
                                  {v.subtitle}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] text-muted">
                          {v.meta || "—"}
                        </td>
                        <td className="px-3 py-2">
                          {v.statusLabel && (
                            <Badge variant={v.statusVariant ?? "default"}>{v.statusLabel}</Badge>
                          )}
                        </td>
                        <td
                          className="px-3 py-2 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex flex-wrap items-center justify-end gap-1">
                            {v.actions}
                          </div>
                        </td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : viewMode === "icons-sm" ? (
        /* 4. SMALL ICONS COMPACT GRID VIEW */
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
          {sortedItems.map((item) => {
            const key = getKey(item);
            const v = getVisual(item);
            const selected = selectedId === key;
            return (
              <div
                key={key}
                onClick={onSelectItem ? () => onSelectItem(item) : undefined}
                title={`${v.title}${v.subtitle ? ` — ${v.subtitle}` : ""}`}
                className={`group flex flex-col items-center rounded-lg border bg-surface px-2.5 py-3 text-center transition-colors ${
                  onSelectItem ? "cursor-pointer" : ""
                } ${
                  selected
                    ? "border-dutchOrange ring-1 ring-dutchOrange/30"
                    : "border-hairline hover:border-dutchOrange/40 hover:bg-subtle/40"
                }`}
              >
                <div className="relative">
                  <div
                    className={`flex size-9 items-center justify-center rounded-lg ${
                      v.iconBgClass ?? "bg-subtle text-dutchOrange"
                    }`}
                  >
                    {v.icon}
                  </div>
                  {v.statusDotClass && (
                    <span
                      className={`absolute -right-1 -top-1 size-2.5 rounded-full ring-2 ring-surface ${v.statusDotClass}`}
                    />
                  )}
                </div>
                <div className="mt-2 w-full truncate text-[11px] font-semibold text-primary">
                  {v.title}
                </div>
                <div className="mt-0.5 w-full truncate text-[10px] text-muted">
                  {v.statusLabel || v.subtitle || v.meta}
                </div>
                {v.actions && (
                  <div
                    className="mt-2 flex flex-wrap items-center justify-center gap-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {v.actions}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        /* 5. LARGE ICONS VISUAL TILE VIEW */
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {sortedItems.map((item) => {
            const key = getKey(item);
            const v = getVisual(item);
            const selected = selectedId === key;
            return (
              <div
                key={key}
                onClick={onSelectItem ? () => onSelectItem(item) : undefined}
                className={`flex flex-col items-center justify-between rounded-xl border bg-surface p-4 text-center shadow-xs transition-colors ${
                  onSelectItem ? "cursor-pointer" : ""
                } ${
                  selected
                    ? "border-dutchOrange ring-1 ring-dutchOrange/30"
                    : "border-hairline hover:border-dutchOrange/40"
                }`}
              >
                <div className="flex w-full flex-col items-center">
                  <div className="relative">
                    <div
                      className={`flex size-14 items-center justify-center rounded-2xl border border-hairline/70 shadow-xs [&_svg]:size-6 ${
                        v.iconBgClass ?? "bg-subtle text-dutchOrange"
                      }`}
                    >
                      {v.icon}
                    </div>
                    {v.statusDotClass && (
                      <span
                        className={`absolute -right-1 -top-1 size-3.5 rounded-full ring-2 ring-surface ${v.statusDotClass}`}
                      />
                    )}
                  </div>

                  {v.statusLabel && (
                    <Badge variant={v.statusVariant ?? "default"} className="mt-3">
                      {v.statusLabel}
                    </Badge>
                  )}

                  <div className="mt-2 w-full truncate text-sm font-semibold text-primary">
                    {v.title}
                  </div>
                  {v.subtitle && (
                    <div className="mt-0.5 w-full truncate text-xs text-secondary">
                      {v.subtitle}
                    </div>
                  )}
                  {v.meta && (
                    <div className="mt-1 w-full truncate font-mono text-[10px] text-muted">
                      {v.meta}
                    </div>
                  )}
                </div>

                {v.actions && (
                  <div
                    className="mt-3 flex w-full flex-wrap items-center justify-center gap-1.5 border-t border-hairline/70 pt-3"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {v.actions}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
