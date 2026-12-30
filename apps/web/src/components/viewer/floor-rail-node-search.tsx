"use client";

import {
  createContext, useContext, useEffect, useMemo, useState, type ReactNode,
} from "react";
import { formatSuiteLocation } from "@walkthrough/shared";
import { addWalkthroughEventListener } from "@/lib/walkthrough-events";
import type { NodeRecord, NodeTypeRecord } from "@/lib/walkthroughs";
import type { SheetEntry } from "./floor-rail-model";
import { currentLocation } from "./pin-layer/node-location-overrides";
import { useIsReadonly } from "./viewer-mode";
import type { OptimisticPosition } from "./pin-layer/pin-state";
import { ClearSearch } from "@/components/clear-search";

type SearchData = {
  nodes: readonly NodeRecord[];
  positions: ReadonlyMap<string, OptimisticPosition>;
};
const SearchDataContext = createContext<SearchData | null>(null);
const PublishContext = createContext<((data: SearchData | null) => void) | null>(null);

// Scope the live pin list to this viewer. Inactive document tabs stay mounted.
export function NodeSearchProvider({ children }: { children: ReactNode }) {
  const [data, publish] = useState<SearchData | null>(null);
  return (
    <PublishContext.Provider value={publish}>
      <SearchDataContext.Provider value={data}>{children}</SearchDataContext.Provider>
    </PublishContext.Provider>
  );
}

export function usePublishSearchNodes(nodes: SearchData["nodes"], positions: SearchData["positions"]) {
  const publish = useContext(PublishContext);
  useEffect(() => {
    publish?.({ nodes, positions });
    return () => publish?.(null);
  }, [nodes, positions, publish]);
}

const PAGE_SIZE = 100;
const tagOrder = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

export function NodeSearchPanel({ walkthroughId, entries, nodes, nodeTypes, onJump }: {
  walkthroughId: string;
  entries: readonly SheetEntry[];
  nodes: readonly NodeRecord[];
  nodeTypes: readonly Pick<NodeTypeRecord, "id" | "name">[];
  onJump: (node: NodeRecord) => void;
}) {
  const live = useContext(SearchDataContext);
  const readonly = useIsReadonly();
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [category, setCategory] = useState("all");
  const [locationVersion, setLocationVersion] = useState(0);
  useEffect(() => addWalkthroughEventListener("walkthrough.node.updated", ({ detail }) => {
    if (detail.walkthroughId === walkthroughId && "location" in detail.fields) {
      setLocationVersion((value) => value + 1);
    }
  }), [walkthroughId]);

  const rows = useMemo(() => {
    const pages = new Map(entries.map((entry) => [entry.key, entry.sheetNumber]));
    const types = new Map(nodeTypes.map((type) => [type.id, type.name]));
    return (live?.nodes ?? nodes).flatMap((node) => {
      const page = pages.get(`${node.floor_id}:${node.pageIndex}`);
      if (page === undefined) return [];
      const type = node.nodeTypeId && types.has(node.nodeTypeId) ? node.nodeTypeId : "none";
      const name = types.get(type) ?? "No category";
      const location = formatSuiteLocation({
        ...node,
        location: readonly ? node.location : currentLocation(walkthroughId, node.id, node.location ?? ""),
      });
      const text = [node.title, name, location].join(" ").toLowerCase();
      return [{ node, page, type, name, location, text }];
    }).sort((a, b) => a.page - b.page || tagOrder.compare(a.node.title, b.node.title));
    // Location saves update the local override before the server list is refreshed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries, live, nodes, nodeTypes, walkthroughId, locationVersion, readonly]);

  const words = query.trim().toLowerCase().split(/\s+/);
  const matches = rows.filter(({ text }) => words.every((word) => text.includes(word)));
  const counts = new Map<string, number>();
  for (const { type } of matches) counts.set(type, (counts.get(type) ?? 0) + 1);
  const active = rows.some((row) => row.type === category) ? category : "all";
  const results = active === "all" ? matches : matches.filter((row) => row.type === active);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto text-[13px]">
      <div className="grid gap-2 border-b border-[var(--rule)] p-2 phone:px-4">
        <input
          type="search"
          aria-label="Search nodes"
          placeholder="Tag, category or location"
          value={query}
          onChange={(event) => { setQuery(event.target.value); setLimit(PAGE_SIZE); }}
          className="h-[30px] min-w-0 rounded-[6px] border border-[var(--border-strong)] bg-[var(--panel-well)] px-[10px] text-[13px] text-[var(--text-1)] outline-none focus:border-[var(--text-3)] phone:h-[42px] phone:text-base"
        />
        <select
          aria-label="Filter nodes by category"
          value={active}
          onChange={(event) => { setCategory(event.target.value); setLimit(PAGE_SIZE); }}
          className="h-[30px] min-w-0 rounded-[6px] border border-[var(--border)] bg-[var(--bg-chrome)] px-[10px] text-[13px] text-[var(--text-1)] phone:h-[42px] phone:text-base"
        >
          <option value="all">All categories ({matches.length})</option>
          {[...nodeTypes, { id: "none", name: "No category" }].map(({ id, name }) =>
            counts.has(id) || active === id ? (
              <option key={id} value={id}>{name} ({counts.get(id) ?? 0})</option>
            ) : null,
          )}
        </select>
      </div>
      <div role="status" className="px-3 pt-2 text-[12px] text-[var(--text-muted)] phone:px-4">
        {!rows.length ? "No nodes on these pages." : !results.length ? "No matching nodes." :
          `${results.length} ${results.length === 1 ? "node" : "nodes"}`}
        {rows.length && !results.length ? <ClearSearch query={query} onClear={() => { setQuery(""); setLimit(PAGE_SIZE); }} /> : null}
      </div>
      <ul aria-label="Matching nodes" className="p-1 phone:px-2">
        {results.slice(0, limit).map(({ node, name, location, page }) => (
          <li key={node.id}>
            <button
              type="button"
              aria-label={[`${node.title || "Untitled node"} Page ${page}`, name, location].filter(Boolean).join(", ")}
              className="block min-h-11 w-full rounded-md px-2 py-2 text-left hover:bg-[var(--bg-elev-2)]"
              onClick={() => onJump({ ...node, ...live?.positions.get(node.id) })}
            >
              <span className="flex items-baseline justify-between gap-2">
                <span className="truncate font-medium">{node.title || "Untitled node"}</span>
                <span className="shrink-0 text-[12px]">Page {page}</span>
              </span>
              <span className="block break-words text-[12px] text-[var(--text-muted)]">
                {name}{location && ` · ${location}`}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {results.length > limit ? (
        <button
          type="button"
          className="min-h-11 shrink-0 text-[var(--accent)]"
          onClick={() => setLimit((value) => value + PAGE_SIZE)}
        >
          Show more nodes ({results.length - limit} left)
        </button>
      ) : null}
    </div>
  );
}
