"use client";

import { useSyncExternalStore } from "react";
import { PHONE_LAYOUT_MEDIA } from "@/lib/phone-layout";
import { isWebFeatureOn } from "@/lib/release-channel";

// Page view (Nightly, flag "page-spreads"), as in Survey: Single (one
// column), Double (pages side by side in pairs, 1-2, 3-4 ...) and Cover
// (page 1 alone on the right, then 2-3, 4-5 ..., like an open book). The
// viewer still scrolls down. One setting for the app, kept on this device.
// A phone always shows Single, as Survey does.

export type PageSpread = "single" | "double" | "cover" | "grid";

export const PAGE_SPREADS: ReadonlyArray<{ id: Exclude<PageSpread, "grid">; label: string }> = [
  { id: "single", label: "Single" },
  { id: "double", label: "Double" },
  { id: "cover", label: "Cover" },
];

const STORAGE_KEY = "walkthrough.pageSpread";
const PHONE_QUERY = PHONE_LAYOUT_MEDIA;

/** Nightly "suite-match": Survey's Pages row adds Grid, N pages to a row
 * (Survey: src/utils/pageSpreads.js, 'grid-N' and 'grid-auto'). */
export const SUITE_PAGE_SPREADS: ReadonlyArray<{ id: PageSpread; label: string }> = [
  ...PAGE_SPREADS,
  { id: "grid", label: "Grid" },
];

export function normalizePageSpread(value: unknown): PageSpread {
  return value === "double" || value === "cover" || value === "grid" ? value : "single";
}

let current: PageSpread | null = null;
const listeners = new Set<() => void>();

function readSaved(): PageSpread {
  try {
    return normalizePageSpread(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return "single";
  }
}

/** The saved choice (Single when the flag is off). */
export function getPageSpread(): PageSpread {
  if (typeof window === "undefined" || !isWebFeatureOn("page-spreads")) return "single";
  if (current === null) current = readSaved();
  // Grid is suite-match's; without it a saved Grid shows as Single.
  if (current === "grid" && !isWebFeatureOn("suite-match")) return "single";
  return current;
}

export function setPageSpread(next: PageSpread) {
  current = normalizePageSpread(next);
  try {
    window.localStorage.setItem(STORAGE_KEY, current);
  } catch {
    // Blocked storage: the view still changes until the page reloads.
  }
  for (const listener of listeners) listener();
}

function isPhone(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia(PHONE_QUERY).matches
    : false;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const media =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia(PHONE_QUERY)
      : null;
  media?.addEventListener?.("change", listener);
  return () => {
    listeners.delete(listener);
    media?.removeEventListener?.("change", listener);
  };
}

/** The saved choice, for the picker. */
export function usePageSpreadSetting(): PageSpread {
  return useSyncExternalStore(subscribe, getPageSpread, () => "single");
}

/** What the canvas lays out now: the saved choice, or Single on a phone,
 * either way up, as Survey's viewer does (PdfjsViewerContainer.jsx:
 * `spreadMode = phoneLayout ? 'single' : pageSpreadSetting`, on the same
 * screen rule). */
export function usePageSpread(): PageSpread {
  return useSyncExternalStore(
    subscribe,
    () => (isPhone() ? "single" : getPageSpread()),
    () => "single",
  );
}

// Nightly "suite-match": Survey's Columns and Scroll rows (Survey:
// AppShell viewCardBody(), pageSpreads.js and pageSpreadSetting.js).
//
// Columns: how many pages a Grid row holds, 2 to 6, or Auto, which takes the
// count from the page count (the square root, rounded up: 10 pages, 4
// across), whatever the window or zoom. Survey starts at 3.
//
export const GRID_COLUMN_CHOICES = [2, 3, 4, 5, 6] as const;
export type GridColumns = "auto" | (typeof GRID_COLUMN_CHOICES)[number];
export const DEFAULT_GRID_COLUMNS: GridColumns = 3;

export type PageScroll = "down" | "across" | "paged";
export const PAGE_SCROLLS: ReadonlyArray<{ id: PageScroll; label: string }> = [
  { id: "down", label: "Down" },
  { id: "across", label: "Across" },
  { id: "paged", label: "Page by page" },
];

const COLUMNS_KEY = "walkthrough.gridColumns";
const SCROLL_KEY = "walkthrough.pageScroll";

export function normalizeGridColumns(value: unknown): GridColumns {
  if (value === "auto") return "auto";
  const n = Number(value);
  return (GRID_COLUMN_CHOICES as readonly number[]).includes(n) ? (n as GridColumns) : DEFAULT_GRID_COLUMNS;
}

export function normalizePageScroll(value: unknown): PageScroll {
  return value === "across" || value === "paged" ? value : "down";
}

/** Auto's column count for this many shown pages. */
export function autoGridColumns(pageCount: number): number {
  return Math.max(1, Math.ceil(Math.sqrt(Math.max(0, Number(pageCount) || 0))));
}

/** Pages a Grid row holds now. */
export function gridColumnCount(columns: GridColumns, pageCount: number): number {
  return columns === "auto" ? autoGridColumns(pageCount) : columns;
}

let columnsNow: GridColumns | null = null;
let scrollNow: PageScroll | null = null;

function readKey<T>(key: string, normalize: (value: unknown) => T): T {
  try {
    return normalize(window.localStorage.getItem(key));
  } catch {
    return normalize(null);
  }
}

function saveKey(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Blocked storage: the view still changes until the page reloads.
  }
}

function suiteViewsOn(): boolean {
  return typeof window !== "undefined" && isWebFeatureOn("page-spreads") && isWebFeatureOn("suite-match");
}

export function getGridColumns(): GridColumns {
  if (!suiteViewsOn()) return DEFAULT_GRID_COLUMNS;
  if (columnsNow === null) columnsNow = readKey(COLUMNS_KEY, normalizeGridColumns);
  return columnsNow;
}

export function setGridColumns(next: GridColumns) {
  columnsNow = normalizeGridColumns(next);
  saveKey(COLUMNS_KEY, String(columnsNow));
  for (const listener of listeners) listener();
}

export function getPageScroll(): PageScroll {
  if (!suiteViewsOn()) return "down";
  if (scrollNow === null) scrollNow = readKey(SCROLL_KEY, normalizePageScroll);
  return scrollNow;
}

export function setPageScroll(next: PageScroll) {
  scrollNow = normalizePageScroll(next);
  saveKey(SCROLL_KEY, scrollNow);
  for (const listener of listeners) listener();
}

/** The saved column count, for the picker. */
export function useGridColumnsSetting(): GridColumns {
  return useSyncExternalStore(subscribe, getGridColumns, () => DEFAULT_GRID_COLUMNS);
}

/** The saved scroll, for the picker. */
export function usePageScrollSetting(): PageScroll {
  return useSyncExternalStore(subscribe, getPageScroll, () => "down");
}

export function effectivePageScroll(spread: PageSpread, scroll: PageScroll): PageScroll {
  return spread === "grid" && scroll === "paged" ? "down" : scroll;
}

export function spreadIndex(spread: PageSpread, index: number): number {
  if (spread === "double") return Math.floor(index / 2);
  if (spread === "cover") return Math.floor((index + 1) / 2);
  return index;
}

export function spreadStart(spread: PageSpread, group: number): number {
  if (spread === "double") return group * 2;
  if (spread === "cover") return Math.max(0, group * 2 - 1);
  return group;
}
/** What the canvas does now. A phone scrolls down, one page to a row: its
 * View card has no Scroll row, as Survey's. */
export function usePageScroll(): PageScroll {
  return useSyncExternalStore(
    subscribe,
    () => (isPhone() ? "down" : effectivePageScroll(getPageSpread(), getPageScroll())),
    () => "down",
  );
}

/** The canvas wrapper's layout classes. Grid sets its column count inline.
 * Across keeps data-page-spread "single", so a fit still fits one page. */
export function pageLayoutClass(spread: PageSpread, scroll: PageScroll): string {
  if (spread === "grid") return scroll === "across" ? "grid auto-cols-max items-start gap-6" : "grid items-start justify-center gap-6";
  if (scroll === "across" && spread !== "single") return "grid auto-cols-max items-start gap-6";
  if (spread !== "single") return "grid grid-cols-[repeat(2,max-content)] items-start justify-center gap-6";
  return scroll === "across" ? "flex flex-row items-start gap-6" : "flex flex-col items-center gap-6";
}

/** Tests only. */
export function resetPageSpread() {
  current = null;
  columnsNow = null;
  scrollNow = null;
}
