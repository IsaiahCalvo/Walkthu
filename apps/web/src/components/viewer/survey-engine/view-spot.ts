"use client";

// The exact spot a walk was left at, for a reload. The session next door
// (engine-session.ts) keeps the page and the zoom; landing on those alone put
// the reader back at the top of the page, or a neighbour beside it in Across.
// Kept as the page point in the middle of the view, so it still means the same
// place when the window came back another size.

import { useCallback, useEffect, useRef, useState, type MutableRefObject } from "react";
import type { SurveyEngineHandle } from "@/vendor/survey-viewer";
import type { SheetDocument } from "./sheet-document";

const PREFIX = "walkthrough.viewSpot.v1:";
const SCROLL_REST_MS = 250;
/** Frames to hold the spot while the engine lays out the zoom and the panels (about half a second). */
const HOLD_FRAMES = 30;

export type ViewSpot = {
  pageKey: string;
  /** Shares of the page's drawn width and height, from its corner. Past 0 to 1 is beside the page. */
  x: number;
  y: number;
};

export function readViewSpot(walkthroughId: string): ViewSpot | null {
  if (typeof window === "undefined") return null;
  try {
    const value = JSON.parse(window.sessionStorage.getItem(PREFIX + walkthroughId) ?? "null") as Record<string, unknown> | null;
    if (!value || typeof value.pageKey !== "string") return null;
    if (!Number.isFinite(value.x) || !Number.isFinite(value.y)) return null;
    return { pageKey: value.pageKey, x: value.x as number, y: value.y as number };
  } catch {
    return null;
  }
}

function writeViewSpot(walkthroughId: string, spot: ViewSpot) {
  try {
    window.sessionStorage.setItem(PREFIX + walkthroughId, JSON.stringify(spot));
  } catch {
    // Private mode or a full quota: the walk opens at the top of its page.
  }
}

function boxes(engine: SurveyEngineHandle, pageNumber: number) {
  const scroller = engine.element;
  const page = scroller?.querySelector<HTMLElement>(`.survey-pdfjs-page-div[data-page-number="${pageNumber}"]`);
  if (!scroller || !page) return null;
  const view = scroller.getBoundingClientRect();
  const box = page.getBoundingClientRect();
  if (!(view.width > 0) || !(box.width > 0) || !(box.height > 0)) return null;
  return { scroller, view, box };
}

/** The page point in the middle of the view, or null while the page has no place. */
export function spotInView(engine: SurveyEngineHandle, pageNumber: number, pageKey: string): ViewSpot | null {
  const at = boxes(engine, pageNumber);
  if (!at) return null;
  return {
    pageKey,
    x: (at.view.left + at.view.width / 2 - at.box.left) / at.box.width,
    y: (at.view.top + at.view.height / 2 - at.box.top) / at.box.height,
  };
}

/** Scrolls so that page point is in the middle of the view again. */
export function showSpot(engine: SurveyEngineHandle, pageNumber: number, spot: ViewSpot) {
  const at = boxes(engine, pageNumber);
  if (!at) return;
  const across = at.box.left + spot.x * at.box.width - (at.view.left + at.view.width / 2);
  const down = at.box.top + spot.y * at.box.height - (at.view.top + at.view.height / 2);
  // Under a pixel is the browser's own rounding: asking again would never end it.
  if (Math.abs(across) >= 1) at.scroller.scrollLeft += across;
  if (Math.abs(down) >= 1) at.scroller.scrollTop += down;
}

/** Keeps the spot as the reader scrolls, and gives it back once after a reload. */
export function useViewSpot({
  walkthroughId,
  engineRef,
  sheetRef,
  activePageKeyRef,
}: {
  walkthroughId: string | undefined;
  engineRef: MutableRefObject<SurveyEngineHandle | null>;
  sheetRef: MutableRefObject<SheetDocument | null>;
  activePageKeyRef: MutableRefObject<string | null>;
}) {
  const [opening] = useState(() => (walkthroughId ? readViewSpot(walkthroughId) : null));
  // Nothing is kept until the walk stands where it was left: the opening's own
  // scrolls would write the top of the page over the spot.
  const landedRef = useRef(false);

  useEffect(() => {
    if (!walkthroughId) return;
    let timer = 0;
    const keep = () => {
      window.clearTimeout(timer);
      timer = 0;
      const engine = engineRef.current;
      const pageKey = activePageKeyRef.current;
      const pageNumber = pageKey ? (sheetRef.current?.pageNumberOf(pageKey) ?? 0) : 0;
      if (!landedRef.current || !engine || !pageKey || !pageNumber) return;
      const spot = spotInView(engine, pageNumber, pageKey);
      if (spot) writeViewSpot(walkthroughId, spot);
    };
    // A scroll event does not bubble, so it is caught on the way down.
    const onScroll = (event: Event) => {
      if (event.target !== engineRef.current?.element) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(keep, SCROLL_REST_MS);
    };
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    window.addEventListener("pagehide", keep);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("scroll", onScroll, { capture: true });
      window.removeEventListener("pagehide", keep);
    };
  }, [activePageKeyRef, engineRef, sheetRef, walkthroughId]);

  const leaveRef = useRef<(() => void) | null>(null);
  /** A jump somewhere else (a link, a Node, a word): the spot no longer holds the view. */
  const leaveSpot = useCallback(() => leaveRef.current?.(), []);

  /**
   * The opening has landed on page `pageKey`: go on to the spot, and hold it
   * while the zoom is laid out. The engine names a neighbour as the page in
   * view while it settles (Double, Grid), so `onHeld` names the right one after.
   * It also learns the sizes of the later pages only now, and a fit taken
   * before that is a fit to the wrong pages: `refit` asks again.
   */
  const landOnSpot = useCallback(
    (
      engine: SurveyEngineHandle,
      doc: SheetDocument,
      pageKey: string | null,
      { refit, onHeld }: { refit: () => void; onHeld: (pageKey: string) => void },
    ) => {
      const pageNumber = opening && opening.pageKey === pageKey ? doc.pageNumberOf(opening.pageKey) : 0;
      if (!opening || !pageNumber) {
        landedRef.current = true;
        return;
      }
      // Whatever the person does first wins over the spot.
      const events = ["pointerdown", "wheel", "keydown", "touchstart"] as const;
      const leave = () => {
        leaveRef.current = null;
        landedRef.current = true;
        events.forEach((name) => window.removeEventListener(name, leave, { capture: true }));
      };
      leaveRef.current = leave;
      events.forEach((name) => window.addEventListener(name, leave, { capture: true, passive: true }));
      let frames = 0;
      let laidOut = "";
      const hold = () => {
        if (leaveRef.current !== leave) return;
        if (sheetRef.current !== doc) return leave();
        const size = `${engine.element?.scrollWidth} ${engine.element?.scrollHeight}`;
        if (laidOut && size !== laidOut) refit();
        laidOut = size;
        showSpot(engine, pageNumber, opening);
        if ((frames += 1) > HOLD_FRAMES) {
          leave();
          onHeld(opening.pageKey);
          return;
        }
        requestAnimationFrame(hold);
      };
      hold();
    },
    [opening, sheetRef],
  );

  useEffect(() => leaveSpot, [leaveSpot]);
  return { landOnSpot, leaveSpot };
}
