"use client";

import { useEffect, useState } from "react";
import { isWebFeatureOn } from "@/lib/release-channel";

// Page grid (Nightly, flag "page-grid"), as in Survey: a light grid over
// every page, sized in PDF points so it grows with zoom. Only the screen
// shows it (globals.css); exports, prints and the stored PDF never do.
// Survey also offers a custom size in drawing units from each page's
// scale; Walkthru keeps the three paper sizes.

export type PageGridSize = "off" | "fine" | "normal" | "wide";

export const PAGE_GRID_SIZES: ReadonlyArray<{
  id: Exclude<PageGridSize, "off">;
  label: string;
  hint: string;
  pt: number;
}> = [
  { id: "fine", label: "Fine", hint: "1/4 in", pt: 18 },
  { id: "normal", label: "Normal", hint: "1/2 in", pt: 36 },
  { id: "wide", label: "Wide", hint: "1 in", pt: 72 },
];

const STORAGE_KEY = "walkthrough.pageGrid";
const PAGE_GRID_EVENT = "walkthrough:page-grid";
/** Cell size in PDF points, read by each page's grid (globals.css). */
export const PAGE_GRID_STEP_VAR = "--page-grid-step-pt";

function isPageGridSize(value: unknown): value is PageGridSize {
  return value === "off" || PAGE_GRID_SIZES.some((size) => size.id === value);
}

export function loadPageGrid(): PageGridSize {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return isPageGridSize(saved) ? saved : "off";
  } catch {
    return "off";
  }
}

export function applyPageGrid(size: PageGridSize) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const step = PAGE_GRID_SIZES.find((entry) => entry.id === size)?.pt;
  if (step) {
    root.dataset.pageGrid = "on";
    root.style.setProperty(PAGE_GRID_STEP_VAR, String(step));
  } else {
    delete root.dataset.pageGrid;
    root.style.removeProperty(PAGE_GRID_STEP_VAR);
  }
}

export function setPageGrid(size: PageGridSize): PageGridSize {
  try {
    window.localStorage.setItem(STORAGE_KEY, size);
  } catch {
    // Blocked storage: the grid still shows until the page reloads.
  }
  window.dispatchEvent(new CustomEvent(PAGE_GRID_EVENT, { detail: size }));
  return size;
}

/** [flag on, grid size, set size]. Both start off so the server and the
 * first browser render match; the flag and the saved size load after. */
export function usePageGrid(): [boolean, PageGridSize, (size: PageGridSize) => void] {
  const [enabled, setEnabled] = useState(false);
  const [size, setSize] = useState<PageGridSize>("off");
  useEffect(() => {
    if (!isWebFeatureOn("page-grid")) return;
    queueMicrotask(() => {
      setEnabled(true);
      setSize(loadPageGrid());
    });
    const onEvent = (event: Event) => {
      const next = (event as CustomEvent).detail;
      if (isPageGridSize(next)) setSize(next);
    };
    window.addEventListener(PAGE_GRID_EVENT, onEvent);
    return () => window.removeEventListener(PAGE_GRID_EVENT, onEvent);
  }, []);
  useEffect(() => {
    applyPageGrid(enabled ? size : "off");
  }, [enabled, size]);
  return [enabled, enabled ? size : "off", (next) => setSize(setPageGrid(next))];
}
