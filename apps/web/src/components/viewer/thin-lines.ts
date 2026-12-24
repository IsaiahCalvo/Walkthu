"use client";

import { useEffect, useState } from "react";
import {
  THIN_LINES_EVENT,
  THIN_LINES_KEY,
  THIN_LINE_LEVELS as SURVEY_THIN_LINE_LEVELS,
  applyThinLines,
  ensureThinLinesFilters,
  loadThinLines as loadSurveyThinLines,
  normalizeThinLines as normalizeSurveyThinLines,
  setThinLines as setSurveyThinLines,
} from "@/vendor/survey-viewer/src/utils/thinLines.js";

// Thin PDF lines: Survey's own utils/thinLines.js, mirrored. Change the
// levels in Survey. Walkthru's part is the CSS that lays the filter on its
// page pictures (thin-lines.css, vendor/survey-viewer/walkthru-engine.css),
// the level saved before the mirror, and the hook below. "Ignore line
// weight" beside it is Survey's too (utils/pdfLineWeight.js).
export {
  THIN_LINES_ATTR,
  THIN_LINES_DEFS_ID,
  THIN_LINES_EVENT,
  THIN_LINES_KEY,
  applyThinLines,
  ensureThinLinesFilters,
  thinLinesFilterMarkup,
} from "@/vendor/survey-viewer/src/utils/thinLines.js";

export type ThinLinesLevel = "off" | "thin" | "medium" | "thick";

type Level = Readonly<{ id: ThinLinesLevel; label: string; from?: number; to?: number; mix?: number }>;
export const THIN_LINE_LEVELS: ReadonlyArray<Level> = SURVEY_THIN_LINE_LEVELS;

const OLD_KEY = "walkthrough.thinLines";

export function normalizeThinLines(value: unknown): ThinLinesLevel {
  return normalizeSurveyThinLines(value) as ThinLinesLevel;
}

/** The saved level. One saved under Walkthru's old key moves over once. */
export function loadThinLines(): ThinLinesLevel {
  try {
    const old = window.localStorage.getItem(OLD_KEY);
    if (old !== null) {
      window.localStorage.removeItem(OLD_KEY);
      if (window.localStorage.getItem(THIN_LINES_KEY) === null) {
        window.localStorage.setItem(THIN_LINES_KEY, normalizeThinLines(old));
      }
    }
  } catch {
    // Blocked storage: starts off.
  }
  return loadSurveyThinLines() as ThinLinesLevel;
}

/** Pick a level: saves, applies, and tells every picker on screen. */
export function setThinLines(value: unknown): ThinLinesLevel {
  return setSurveyThinLines(value) as ThinLinesLevel;
}

/** [flag on, level, pick]. Starts off so the server and the first browser
 * render match; the flag and the saved level load after. */
export function useThinLines(enabled: boolean): [ThinLinesLevel, (level: ThinLinesLevel) => void] {
  const [value, setValue] = useState<ThinLinesLevel>("off");
  useEffect(() => {
    if (!enabled) return;
    queueMicrotask(() => setValue(loadThinLines()));
    const onEvent = (event: Event) => setValue(normalizeThinLines((event as CustomEvent).detail));
    window.addEventListener(THIN_LINES_EVENT, onEvent);
    return () => window.removeEventListener(THIN_LINES_EVENT, onEvent);
  }, [enabled]);
  useEffect(() => {
    applyThinLines(enabled ? value : "off");
  }, [enabled, value]);
  // The erode radius is in device pixels: rebuild it when the ratio moves
  // (browser zoom, a window dragged to another screen).
  useEffect(() => {
    if (!enabled || value === "off" || typeof window === "undefined" || !window.matchMedia) return;
    let query: MediaQueryList | null = null;
    const watch = () => {
      ensureThinLinesFilters();
      query?.removeEventListener?.("change", watch);
      query = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
      query.addEventListener?.("change", watch);
    };
    watch();
    return () => query?.removeEventListener?.("change", watch);
  }, [enabled, value]);
  return [enabled ? value : "off", (level: ThinLinesLevel) => setValue(setThinLines(level))];
}
