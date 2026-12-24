import type { Walkthrough } from "./home-types";

/** Survey's list sorts (homeLibrary.js HOME_SORTS): File, Project, Last
 * opened, Created, Last edited, Pages, Size. Pages is the plan's page
 * (floor) count. */
export type HomeSort = {
  key: "name" | "project" | "opened" | "created" | "edited" | "pages" | "size";
  dir: "asc" | "desc";
};

export const HOME_SORTS: ReadonlyArray<[HomeSort["key"], string]> = [
  ["name", "File"],
  ["project", "Project"],
  ["opened", "Last opened"],
  ["created", "Created"],
  ["edited", "Last edited"],
  ["pages", "Pages"],
  ["size", "Size"],
];

/** A key's first click: newest or biggest first for dates and sizes, a to
 * z for words (Survey's firstSortDir). */
export function firstSortDir(key: HomeSort["key"]): HomeSort["dir"] {
  return key === "name" || key === "project" ? "asc" : "desc";
}

/** A click on a column head: the other way round on the same key, else the
 * key's first way. */
export function nextHomeSort(current: HomeSort, key: HomeSort["key"]): HomeSort {
  return current.key === key
    ? { key, dir: current.dir === "asc" ? "desc" : "asc" }
    : { key, dir: firstSortDir(key) };
}

/** The picked order stays on this device, as Survey's (homeLibrary.js
 * HOME_SORT_KEY): the same key and words in all three apps. */
export const HOME_SORT_KEY = "kalvoe.home.sort";
export const DEFAULT_HOME_SORT: HomeSort = { key: "edited", dir: "desc" };

type KeyStore = Pick<Storage, "getItem" | "setItem"> | null | undefined;

function localStore(): KeyStore {
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

export function readHomeSort(storage: KeyStore = localStore()): HomeSort {
  try {
    const saved = JSON.parse(storage?.getItem(HOME_SORT_KEY) ?? "null") as Partial<HomeSort> | null;
    const known = HOME_SORTS.find(([key]) => key === saved?.key);
    if (known && (saved?.dir === "asc" || saved?.dir === "desc")) return { key: known[0], dir: saved.dir };
  } catch {
    // Private mode, or not our JSON.
  }
  return DEFAULT_HOME_SORT;
}

export function writeHomeSort(sort: HomeSort, storage: KeyStore = localStore()): void {
  try {
    storage?.setItem(HOME_SORT_KEY, JSON.stringify({ key: sort.key, dir: sort.dir }));
  } catch {
    // Private mode: the pick lasts this visit only.
  }
}

function timeOf(iso: string | undefined) {
  const ms = iso ? Date.parse(iso) : NaN;
  return Number.isNaN(ms) ? 0 : ms;
}

/**
 * The list in the picked order. Ties keep the order they came in (newest
 * edit first from the server). A document with no project, no known size,
 * never opened or no known date sorts after the rest whichever way.
 */
export function sortHomeWalkthroughs<T extends Walkthrough>(list: readonly T[], sort: HomeSort): T[] {
  const sign = sort.dir === "asc" ? 1 : -1;
  const indexed = list.map((item, index) => ({ item, index }));
  const byTime = (a: string | undefined, b: string | undefined): number | null => {
    const x = timeOf(a);
    const y = timeOf(b);
    if (!x !== !y) return x ? -1 : 1;
    return sign * (x - y);
  };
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
    } else if (sort.key === "pages") {
      const pa = typeof a.item.stats?.floors === "number" ? a.item.stats.floors : null;
      const pb = typeof b.item.stats?.floors === "number" ? b.item.stats.floors : null;
      if ((pa === null) !== (pb === null)) return pa === null ? 1 : -1;
      result = sign * ((pa ?? 0) - (pb ?? 0));
    } else if (sort.key === "opened") {
      const r = byTime(a.item.opened_at, b.item.opened_at);
      if (r !== null && !timeOf(a.item.opened_at) !== !timeOf(b.item.opened_at)) return r;
      result = r ?? 0;
    } else if (sort.key === "created") {
      const r = byTime(a.item.created_at, b.item.created_at);
      if (r !== null && !timeOf(a.item.created_at) !== !timeOf(b.item.created_at)) return r;
      result = r ?? 0;
    } else {
      result = sign * (timeOf(a.item.updated_at) - timeOf(b.item.updated_at));
    }
    return result || a.index - b.index;
  });
  return indexed.map(({ item }) => item);
}
