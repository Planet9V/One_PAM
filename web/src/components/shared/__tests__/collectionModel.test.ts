import { describe, expect, it } from "vitest";
import {
  type CollectionFacet,
  type CollectionKanbanColumn,
  type CollectionSortOption,
  filterCollectionItems,
  groupCollectionForKanban,
  isCollectionViewMode,
  sortCollectionItems,
  VIEW_MODE_OPTIONS,
} from "../collectionModel";

interface SampleItem {
  id: string;
  name: string;
  zone: string;
  status: "online" | "offline" | "pending";
  latencyMs: number;
}

const SAMPLE_ITEMS: SampleItem[] = [
  { id: "a1", name: "Substation EMS HMI", zone: "energy", status: "online", latencyMs: 12 },
  { id: "a2", name: "Water Intake PLC", zone: "water", status: "offline", latencyMs: 999 },
  { id: "a3", name: "Reactor Control HMI", zone: "chemical", status: "online", latencyMs: 4 },
  { id: "a4", name: "Depot SCADA Gateway", zone: "transit", status: "pending", latencyMs: 31 },
];

describe("collectionModel", () => {
  it("exposes all 5 required view modes", () => {
    expect(VIEW_MODE_OPTIONS.map((v) => v.id)).toEqual([
      "kanban",
      "cards",
      "list",
      "icons-sm",
      "icons-lg",
    ]);
    expect(isCollectionViewMode("kanban")).toBe(true);
    expect(isCollectionViewMode("icons-sm")).toBe(true);
    expect(isCollectionViewMode("icons-lg")).toBe(true);
    expect(isCollectionViewMode("unknown")).toBe(false);
  });

  it("filters by free-text query and multiple facets", () => {
    const facets: CollectionFacet<SampleItem>[] = [
      {
        id: "status",
        label: "Status",
        options: [
          { id: "all", label: "All" },
          { id: "online", label: "Online" },
          { id: "offline", label: "Offline" },
        ],
        matches: (item, val) => item.status === val,
      },
      {
        id: "zone",
        label: "Zone",
        options: [
          { id: "all", label: "All" },
          { id: "energy", label: "Energy" },
          { id: "chemical", label: "Chemical" },
        ],
        matches: (item, val) => item.zone === val,
      },
    ];

    const onlineOnly = filterCollectionItems(SAMPLE_ITEMS, {
      query: "",
      getSearchText: (i) => `${i.name} ${i.zone} ${i.status}`,
      facets,
      activeFacets: { status: "online", zone: "all" },
    });
    expect(onlineOnly.map((i) => i.id)).toEqual(["a1", "a3"]);

    const queryAndFacet = filterCollectionItems(SAMPLE_ITEMS, {
      query: "reactor",
      getSearchText: (i) => `${i.name} ${i.zone}`,
      facets,
      activeFacets: { status: "online", zone: "chemical" },
    });
    expect(queryAndFacet.map((i) => i.id)).toEqual(["a3"]);

    const predicateMatch = filterCollectionItems(SAMPLE_ITEMS, {
      query: "zone:energy status:online",
      getSearchText: (i) => `${i.name} ${i.zone} ${i.status}`,
      facets,
      activeFacets: {},
    });
    expect(predicateMatch.map((i) => i.id)).toEqual(["a1"]);
  });

  it("sorts numerically and alphabetically in ascending and descending order", () => {
    const byName: CollectionSortOption<SampleItem> = {
      id: "name",
      label: "Name",
      getValue: (i) => i.name,
    };
    const byLatency: CollectionSortOption<SampleItem> = {
      id: "latency",
      label: "Latency",
      getValue: (i) => i.latencyMs,
    };

    expect(sortCollectionItems(SAMPLE_ITEMS, byName, "asc").map((i) => i.id)).toEqual([
      "a4",
      "a3",
      "a1",
      "a2",
    ]);
    expect(sortCollectionItems(SAMPLE_ITEMS, byName, "desc").map((i) => i.id)).toEqual([
      "a2",
      "a1",
      "a3",
      "a4",
    ]);
    expect(sortCollectionItems(SAMPLE_ITEMS, byLatency, "asc").map((i) => i.id)).toEqual([
      "a3",
      "a1",
      "a4",
      "a2",
    ]);
    expect(sortCollectionItems(SAMPLE_ITEMS, byLatency, "desc").map((i) => i.id)).toEqual([
      "a2",
      "a4",
      "a1",
      "a3",
    ]);
  });

  it("groups items into Kanban columns and collects unmatched items into Other", () => {
    const columns: CollectionKanbanColumn[] = [
      { id: "online", label: "Online" },
      { id: "offline", label: "Offline" },
    ];
    const grouped = groupCollectionForKanban(SAMPLE_ITEMS, columns, (i) => i.status);
    expect(grouped.map((g) => [g.id, g.items.length])).toEqual([
      ["online", 2],
      ["offline", 1],
      ["__other__", 1],
    ]);
  });
});
