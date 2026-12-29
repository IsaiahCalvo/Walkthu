import { useCallback, useEffect, useState, useSyncExternalStore, type RefObject } from "react";
import { DEFAULT_HOME_SORT, readHomeSort, writeHomeSort, type HomeSort } from "./home-sort";

/**
 * Home's list columns and list sizes, the same in Survey, Walkthru and Plot
 * (KAL-907 round 4, Survey's homeLibrary.js). Walkthru has no sheet number
 * and no review status, so it has no Sheet or Status column.
 */
export type HomeColumnKey = "file" | "project" | "opened" | "created" | "edited" | "size" | "labels";

export type HomeColumn = {
  key: HomeColumnKey;
  label: string;
  /** One line in plain words, under the column's name in Filter. */
  explainer?: string;
  /** File is always shown. */
  locked?: boolean;
};

/** The Columns list in Filter, in the order the spec gives. */
export const HOME_COLUMNS: readonly HomeColumn[] = [
  { key: "file", label: "File", locked: true },
  { key: "project", label: "Project" },
  { key: "created", label: "Created", explainer: "When the file was added" },
  { key: "opened", label: "Last opened", explainer: "When you last opened it" },
  { key: "edited", label: "Last edited" },
  { key: "size", label: "Size" },
  { key: "labels", label: "Labels" },
];

/** Saved per device, the same key in all three apps. */
export const HOME_COLUMNS_KEY = "kalvoe.home.columns";

/** The default set, the same in all three: Created is off. */
export const DEFAULT_HOME_COLUMNS: readonly HomeColumnKey[] = ["file", "project", "opened", "edited", "size", "labels"];

const KNOWN = new Set<HomeColumnKey>(HOME_COLUMNS.map(({ key }) => key));

type KeyStore = Pick<Storage, "getItem" | "setItem"> | null | undefined;

function localStore(): KeyStore {
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

/** The shown columns, File always among them; the default set when nothing
 * (or nothing readable) is saved. */
export function readHomeColumns(storage: KeyStore = localStore()): HomeColumnKey[] {
  try {
    const raw = storage?.getItem(HOME_COLUMNS_KEY);
    if (!raw) return [...DEFAULT_HOME_COLUMNS];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...DEFAULT_HOME_COLUMNS];
    const keys = parsed.filter((key): key is HomeColumnKey => typeof key === "string" && KNOWN.has(key as HomeColumnKey));
    return ["file", ...keys.filter((key) => key !== "file")];
  } catch {
    return [...DEFAULT_HOME_COLUMNS];
  }
}

export function writeHomeColumns(keys: readonly HomeColumnKey[], storage: KeyStore = localStore()): void {
  try {
    const shown = ["file", ...keys.filter((key) => key !== "file" && KNOWN.has(key))];
    storage?.setItem(HOME_COLUMNS_KEY, JSON.stringify([...new Set(shown)]));
  } catch {
    // Private mode: the pick lasts this visit only.
  }
}

/** The list sizes, as Survey's view menu names them. */
export type HomeDensity = "large" | "medium" | "compact" | "tiles";

export const LIST_DENSITIES: ReadonlyArray<[HomeDensity, string]> = [
  ["large", "Large list"],
  ["medium", "Medium list"],
  ["compact", "Compact list"],
  ["tiles", "Tiles"],
];

/** Each list size's row: its picture's height, the row's padding above and
 * below, and the row's height (Survey's DENSITY_ROW). Medium is the list as
 * it always was. */
export const DENSITY_ROW: Record<Exclude<HomeDensity, "tiles">, { thumb: number; pad: number; height: number }> = {
  large: { thumb: 46, pad: 18, height: 76 },
  medium: { thumb: 30, pad: 12, height: 50 },
  compact: { thumb: 18, pad: 6, height: 32 },
};

export const HOME_LIST_VIEW_KEY = "walkthru.home.listView";
/** Walkthru's old list / grid switch: a saved grid becomes Tiles. */
const OLD_LAYOUT_KEY = "walkthrough.homeLayout";

const isDensity = (value: unknown): value is HomeDensity =>
  LIST_DENSITIES.some(([key]) => key === value);

export function readHomeDensity(storage: KeyStore = localStore()): HomeDensity {
  try {
    const raw = storage?.getItem(HOME_LIST_VIEW_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { density?: unknown } | null;
      if (isDensity(parsed?.density)) return parsed.density;
    }
    if (storage?.getItem(OLD_LAYOUT_KEY) === "grid") return "tiles";
  } catch {
    // Fall through to the default.
  }
  return "medium";
}

export function writeHomeDensity(density: HomeDensity, storage: KeyStore = localStore()): void {
  try {
    storage?.setItem(HOME_LIST_VIEW_KEY, JSON.stringify({ density }));
  } catch {
    // Private mode: the pick lasts this visit only.
  }
}

/**
 * The list's columns for the room it has (Survey's homeLedgerColumns): the
 * shown columns in their fixed order, then dropped one at a time as the list
 * narrows (Size, Created, Project, Last edited, Labels, Last opened), so the
 * name keeps at least 160px and the row's ⋯ stays on screen.
 */
const COLUMN_WIDTH: Record<Exclude<HomeColumnKey, "file">, number> = {
  project: 120, opened: 108, created: 104, edited: 110, size: 72, labels: 156,
};
const COLUMN_ORDER: ReadonlyArray<Exclude<HomeColumnKey, "file">> = ["project", "opened", "created", "edited", "size", "labels"];
const DROP_ORDER: ReadonlyArray<Exclude<HomeColumnKey, "file">> = ["size", "created", "project", "edited", "labels", "opened"];
// Check, ⋯, and the row's 2px left edge (the previewed bar).
const FIXED = 32 + 36 + 2;
export const NAME_MIN = 160;

export type LedgerColumns = {
  keys: Array<Exclude<HomeColumnKey, "file">>;
  template: string;
};

export function homeLedgerColumns({
  width = 0,
  shown,
  thumb = DENSITY_ROW.medium.thumb,
}: {
  /** The list's content width; 0 while unknown (every shown column stays). */
  width?: number;
  shown: Iterable<HomeColumnKey>;
  thumb?: number;
}): LedgerColumns {
  const wanted = new Set(shown);
  const keys = COLUMN_ORDER.filter((key) => wanted.has(key));
  const kept = new Set(keys);
  const need = () => FIXED + thumb + 24 + NAME_MIN + [...kept].reduce((sum, key) => sum + COLUMN_WIDTH[key], 0);
  if (width > 0) {
    for (const key of DROP_ORDER) {
      if (need() <= width) break;
      kept.delete(key);
    }
  }
  const visible = keys.filter((key) => kept.has(key));
  // Too narrow even with File alone: the name gives way, so ⋯ stays in reach.
  const nameMin = width > 0 && need() > width ? "0" : `${NAME_MIN}px`;
  const template = ["32px", `${thumb + 24}px`, `minmax(${nameMin}, 2fr)`, ...visible.map((key) => `${COLUMN_WIDTH[key]}px`), "36px"].join(" ");
  return { keys: visible, template };
}

// Both saved picks are shared by every Home list on the page (the list, its
// heads, the skeleton), so they live in one store each.
function makeStore<T>(read: () => T, write: (value: T) => void, fallback: T, event: string) {
  // The last pick this visit; it outlives storage a private window refuses.
  let snapshot: T | null = null;
  const get = () => {
    if (snapshot === null) snapshot = read();
    return snapshot;
  };
  const subscribe = (onChange: () => void) => {
    const fromOtherTab = () => {
      snapshot = null;
      onChange();
    };
    window.addEventListener(event, onChange);
    window.addEventListener("storage", fromOtherTab);
    return () => {
      window.removeEventListener(event, onChange);
      window.removeEventListener("storage", fromOtherTab);
    };
  };
  const set = (value: T) => {
    snapshot = value;
    write(value);
    window.dispatchEvent(new Event(event));
  };
  const reset = () => {
    snapshot = null;
  };
  return { get, subscribe, set, reset, server: () => fallback };
}

const columnsStore = makeStore<HomeColumnKey[]>(() => readHomeColumns(), (keys) => writeHomeColumns(keys), [...DEFAULT_HOME_COLUMNS], "kalvoe-home-columns-change");
const densityStore = makeStore<HomeDensity>(() => readHomeDensity(), (density) => writeHomeDensity(density), "medium", "walkthru-home-density-change");
const sortStore = makeStore<HomeSort>(() => readHomeSort(), (sort) => writeHomeSort(sort), DEFAULT_HOME_SORT, "walkthru-home-sort-change");

export function useHomeColumns(): [HomeColumnKey[], (keys: HomeColumnKey[]) => void] {
  const keys = useSyncExternalStore(columnsStore.subscribe, columnsStore.get, columnsStore.server);
  const set = useCallback((next: HomeColumnKey[]) => columnsStore.set(next), []);
  return [keys, set];
}

export function useHomeDensity(): [HomeDensity, (density: HomeDensity) => void] {
  const density = useSyncExternalStore(densityStore.subscribe, densityStore.get, densityStore.server);
  const set = useCallback((next: HomeDensity) => densityStore.set(next), []);
  return [density, set];
}

/** The list's order, kept on this device (Survey #2611). */
export function useHomeSort(): [HomeSort, (sort: HomeSort) => void] {
  const sort = useSyncExternalStore(sortStore.subscribe, sortStore.get, sortStore.server);
  const set = useCallback((next: HomeSort) => sortStore.set(next), []);
  return [sort, set];
}

/** Tests: forget what this visit picked. */
export function resetHomeListStores() {
  columnsStore.reset();
  densityStore.reset();
  sortStore.reset();
}

/** The content-box width of an element, kept as it resizes (Survey's
 * contentBoxWidth: no border, padding or scrollbar); 0 until measured. */
export function useContentWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      // Behind another section it has no width at all. The columns stay as
      // they were, or every row is drawn anew on the way out and back (KAL-1054).
      if (typeof el.checkVisibility === "function" && !el.checkVisibility()) return;
      const style = getComputedStyle(el);
      const px = (value: string) => parseFloat(value) || 0;
      const inner = el.clientWidth - px(style.paddingLeft) - px(style.paddingRight);
      setWidth(Math.max(0, Math.round(inner)));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}
