"use client";

import { useEffect, useState, type RefObject } from "react";
import { isWebFeatureOn } from "@/lib/release-channel";
import {
  DEFAULT_PAGE_GRID_SETTINGS,
  PAGE_GRID_EVENT,
  PAGE_GRID_KEY,
  PAGE_GRID_PAGE_VAR,
  PAGE_GRID_SETTINGS_EVENT,
  PAGE_GRID_SETTINGS_KEY,
  applyPageGrid,
  applyPageGridSettings,
  loadPageGrid as loadSurveyPageGrid,
  loadPageGridSettings,
  pageGridStepForScale,
  setPageGrid,
  setPageGridSettings,
} from "@/vendor/survey-viewer/src/utils/pageGrid.js";

// Page grid: Survey's own utils/pageGrid.js and its card
// (components/PageGridSettings.jsx), mirrored. Change the sizes in Survey. A
// light grid over every page, sized in PDF points so it grows with zoom, or
// in drawing units from each page's scale. Only the screen shows it
// (styles/pageGrid.css; globals.css for the react-pdf pages); exports, prints
// and the stored PDF never do. Walkthru's part is the choice saved before the
// mirror and the two hooks below.

export {
  PAGE_GRID_DENSITIES,
  applyPageGrid,
  loadPageGridSettings,
  setPageGrid,
  setPageGridSettings,
} from "@/vendor/survey-viewer/src/utils/pageGrid.js";

const OLD_KEY = "walkthrough.pageGrid";

/** Is the grid on? A size saved under Walkthru's old key moves over once. */
export function loadPageGrid(): boolean {
  try {
    const old = window.localStorage.getItem(OLD_KEY);
    if (old !== null) {
      window.localStorage.removeItem(OLD_KEY);
      if (window.localStorage.getItem(PAGE_GRID_KEY) === null && ["fine", "normal", "wide"].includes(old)) {
        window.localStorage.setItem(PAGE_GRID_KEY, "1");
        window.localStorage.setItem(
          PAGE_GRID_SETTINGS_KEY,
          JSON.stringify({ ...DEFAULT_PAGE_GRID_SETTINGS, density: old }),
        );
      }
    }
  } catch {
    // Blocked storage: starts off.
  }
  return loadSurveyPageGrid();
}

/** [flag on, grid on, turn on or off]. Both start off so the server and the
 * first browser render match; the flag and the saved choice load after. */
export function usePageGrid(): [boolean, boolean, () => void] {
  const [enabled, setEnabled] = useState(false);
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!isWebFeatureOn("page-grid")) return;
    queueMicrotask(() => {
      setEnabled(true);
      setOn(loadPageGrid());
      applyPageGridSettings(loadPageGridSettings());
    });
    const onEvent = (event: Event) => setOn(Boolean((event as CustomEvent).detail));
    window.addEventListener(PAGE_GRID_EVENT, onEvent);
    return () => window.removeEventListener(PAGE_GRID_EVENT, onEvent);
  }, []);
  useEffect(() => {
    applyPageGrid(enabled && on);
  }, [enabled, on]);
  return [enabled, enabled && on, () => setOn(setPageGrid(!on))];
}

/**
 * A spacing in feet or metres follows the page's own drawing scale: writes
 * this page's step on the engine's page div, as Survey's viewer does
 * (applyPageGridPageSteps), and takes it off for a paper size.
 */
export function usePageGridStep(
  layerRef: RefObject<Element | null>,
  scale: { ptPerUnit: number; unit: string } | null | undefined,
) {
  const ptPerUnit = scale?.ptPerUnit;
  const unit = scale?.unit;
  useEffect(() => {
    const page = layerRef.current?.closest<HTMLElement>(".survey-pdfjs-page-div");
    if (!page) return;
    const apply = () => {
      const step = ptPerUnit && unit ? pageGridStepForScale(loadPageGridSettings(), { ptPerUnit, unit }) : null;
      if (step) page.style.setProperty(PAGE_GRID_PAGE_VAR, String(step));
      else page.style.removeProperty(PAGE_GRID_PAGE_VAR);
    };
    apply();
    window.addEventListener(PAGE_GRID_SETTINGS_EVENT, apply);
    return () => window.removeEventListener(PAGE_GRID_SETTINGS_EVENT, apply);
  }, [layerRef, ptPerUnit, unit]);
}
