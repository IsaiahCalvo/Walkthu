"use client";

import { useEffect, useState, type CSSProperties } from "react";
import {
  getPaperOverlay,
  PAPER_NONE,
  PAPER_OVERLAY_EVENT,
  paperOverlayVars,
  setPaperOverlay,
} from "@/vendor/survey-viewer/src/utils/paperOverlays.js";

// Paper (a pattern laid over every page): Survey's own utils/paperOverlays.js,
// mirrored (KAL-966). Change the papers in Survey. Walkthru's part is the CSS
// that lays them (paper-overlays.css), on each page's [data-pdf-page-paper]
// layer, and the React hook below. Session only: a reload brings the plain
// page back.
export * from "@/vendor/survey-viewer/src/utils/paperOverlays.js";
export type { PaperGroup, PaperKind, PaperLayer } from "@/vendor/survey-viewer/src/utils/paperOverlays.js";

/** The swatch's own vars, at a bit under a third of the paper's size. */
export function paperSwatchStyle(id: string): CSSProperties {
  return { ...paperOverlayVars(id), "--paper-swatch-s": 0.3 } as CSSProperties;
}

/** [the paper showing, pick one]. */
export function usePaperOverlay(): [string, (id: string) => void] {
  const [value, setValue] = useState(getPaperOverlay);
  useEffect(() => {
    const onEvent = (event: Event) => setValue(String((event as CustomEvent).detail || PAPER_NONE));
    window.addEventListener(PAPER_OVERLAY_EVENT, onEvent);
    return () => window.removeEventListener(PAPER_OVERLAY_EVENT, onEvent);
  }, []);
  return [value, (id: string) => setValue(setPaperOverlay(id))];
}
