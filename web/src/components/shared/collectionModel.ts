export type CollectionViewMode = "kanban" | "cards" | "list" | "icons-sm" | "icons-lg";

export type SortDirection = "asc" | "desc";

export interface CollectionSortOption<T> {
  id: string;
  label: string;
  getValue: (item: T) => string | number;
}

export interface CollectionFacetOption {
  id: string;
  label: string;
  count?: number;
}

export interface CollectionFacet<T> {
  id: string;
  label: string;
  display?: "pills" | "dropdown";
  options: CollectionFacetOption[];
  matches: (item: T, selectedValue: string) => boolean;
}

export interface CollectionKanbanColumn {
  id: string;
  label: string;
  accentClass?: string;
  description?: string;
}

export const VIEW_MODE_OPTIONS: ReadonlyArray<{
  id: CollectionViewMode;
  label: string;
  shortLabel: string;
}> = [
  { id: "kanban", label: "Kanban Board", shortLabel: "Kanban" },
  { id: "cards", label: "Cards Grid", shortLabel: "Cards" },
  { id: "list", label: "Sortable List", shortLabel: "List" },
  { id: "icons-sm", label: "Small Icons", shortLabel: "Small" },
  { id: "icons-lg", label: "Large Icons", shortLabel: "Large" },
];

const VALID_VIEW_MODES = new Set<string>(VIEW_MODE_OPTIONS.map((v) => v.id));

export function isCollectionViewMode(value: string | null | undefined): value is CollectionViewMode {
  return Boolean(value && VALID_VIEW_MODES.has(value));
}

export function readSavedViewMode(
  storageKey: string | undefined,
  fallback: CollectionViewMode
): CollectionViewMode {
  if (!storageKey || typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(`airlock.viewMode.${storageKey}`);
    return isCollectionViewMode(raw) ? raw : fallback;
  } catch {
    return fallback;
  }
}

export function writeSavedViewMode(
  storageKey: string | undefined,
  mode: CollectionViewMode
): void {
  if (!storageKey || typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`airlock.viewMode.${storageKey}`, mode);
  } catch {
    /* ignore storage quota / private mode */
  }
}

export function filterCollectionItems<T>(
  items: readonly T[],
  options: {
    query: string;
    getSearchText: (item: T) => string;
    facets?: readonly CollectionFacet<T>[];
    activeFacets?: Record<string, string>;
  }
): T[] {
  const q = options.query.trim().toLowerCase();
  const facets = options.facets ?? [];
  const activeFacets = options.activeFacets ?? {};

  return items.filter((item) => {
    for (const facet of facets) {
      const selected = activeFacets[facet.id];
      if (selected && selected !== "all" && !facet.matches(item, selected)) {
        return false;
      }
    }
    if (!q) return true;
    const haystack = options.getSearchText(item).toLowerCase();
    const tokens = q.split(/\s+/).filter(Boolean);
    return tokens.every((tok) => {
      const colonIdx = tok.indexOf(":");
      if (colonIdx > 0 && colonIdx < tok.length - 1) {
        const key = tok.slice(0, colonIdx);
        const val = tok.slice(colonIdx + 1);
        const matchedFacet = facets.find((f) => f.id.toLowerCase() === key);
        if (matchedFacet) {
          return matchedFacet.matches(item, val) || haystack.includes(val);
        }
        return haystack.includes(val);
      }
      return haystack.includes(tok);
    });
  });
}

export function sortCollectionItems<T>(
  items: readonly T[],
  sortOption: CollectionSortOption<T> | undefined,
  direction: SortDirection
): T[] {
  if (!sortOption) return [...items];
  const factor = direction === "asc" ? 1 : -1;
  return [...items].sort((a, b) => {
    const av = sortOption.getValue(a);
    const bv = sortOption.getValue(b);
    if (typeof av === "number" && typeof bv === "number") {
      if (Number.isNaN(av) && Number.isNaN(bv)) return 0;
      if (Number.isNaN(av)) return 1;
      if (Number.isNaN(bv)) return -1;
      return (av - bv) * factor;
    }
    return String(av).localeCompare(String(bv), undefined, {
      numeric: true,
      sensitivity: "base",
    }) * factor;
  });
}

export interface GroupedKanbanColumn<T> extends CollectionKanbanColumn {
  items: T[];
}

export function groupCollectionForKanban<T>(
  items: readonly T[],
  columns: readonly CollectionKanbanColumn[],
  getColumnId: (item: T) => string,
  includeUncategorized = true
): GroupedKanbanColumn<T>[] {
  const buckets = new Map<string, T[]>();
  for (const col of columns) {
    buckets.set(col.id, []);
  }
  const extra: T[] = [];

  for (const item of items) {
    const colId = getColumnId(item);
    const bucket = buckets.get(colId);
    if (bucket) {
      bucket.push(item);
    } else if (includeUncategorized) {
      extra.push(item);
    }
  }

  const grouped: GroupedKanbanColumn<T>[] = columns.map((col) => ({
    ...col,
    items: buckets.get(col.id) ?? [],
  }));

  if (includeUncategorized && extra.length > 0) {
    grouped.push({
      id: "__other__",
      label: "Other",
      accentClass: "bg-slate-400",
      items: extra,
    });
  }

  return grouped;
}
