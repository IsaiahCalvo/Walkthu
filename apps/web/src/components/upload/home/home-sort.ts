import type { Walkthrough } from "./home-types";

/** Survey's list sorts (DocumentsLedger): File, Project, Last edited, Size. */
export type HomeSort = {
  key: "name" | "project" | "edited" | "size";
  dir: "asc" | "desc";
};

function timeOf(iso: string | undefined) {
  const ms = iso ? Date.parse(iso) : NaN;
  return Number.isNaN(ms) ? 0 : ms;
}

/**
 * The list in the picked order. Ties keep the order they came in (newest
 * edit first from the server), and a document with no project or no known
 * size sorts after the rest whichever way.
 */
export function sortHomeWalkthroughs<T extends Walkthrough>(list: readonly T[], sort: HomeSort): T[] {
  const sign = sort.dir === "asc" ? 1 : -1;
  const indexed = list.map((item, index) => ({ item, index }));
  indexed.sort((a, b) => {
    let result = 0;
    if (sort.key === "name") {
      result = sign * a.item.name.localeCompare(b.item.name, undefined, { sensitivity: "base", numeric: true });
    } else if (sort.key === "project") {
      const pa = a.item.project?.name ?? "";
      const pb = b.item.project?.name ?? "";
      if (!pa !== !pb) return pa ? -1 : 1;
      result = sign * pa.localeCompare(pb, undefined, { sensitivity: "base", numeric: true });
    } else if (sort.key === "size") {
      const sa = typeof a.item.size_bytes === "number" ? a.item.size_bytes : null;
      const sb = typeof b.item.size_bytes === "number" ? b.item.size_bytes : null;
      if ((sa === null) !== (sb === null)) return sa === null ? 1 : -1;
      result = sign * ((sa ?? 0) - (sb ?? 0));
    } else {
      result = sign * (timeOf(a.item.updated_at) - timeOf(b.item.updated_at));
    }
    return result || a.index - b.index;
  });
  return indexed.map(({ item }) => item);
}
