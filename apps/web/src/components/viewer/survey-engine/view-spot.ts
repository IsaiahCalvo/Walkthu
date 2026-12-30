"use client";

// The exact spot a walk was left at, for a reload. The session next door
// (engine-session.ts) keeps the page and the zoom; landing on those alone put
// the reader back at the top of the page, or a neighbour beside it in Across.
// Survey's engine opens at the spot itself (`startPlace`), as Survey's own tabs
// do (src/tabs/tabStrip.js, savedPlace): moving there after it had opened fitted
// the zoom to the row in view, so a Grid came back 8% bigger (KAL-1054).

import { useCallback, useEffect, useRef, useState, type MutableRefObject } from "react";
import type { SurveyEngineHandle, SurveyEnginePlace, SurveyEngineStartPlace } from "@/vendor/survey-viewer";
import type { ZoomMode } from "../zoom-controls-model";
import type { SheetDocument } from "./sheet-document";

const PREFIX = "walkthrough.viewSpot.v2:";
const SCROLL_REST_MS = 250;
/** The engine lays out the zoom and the panels in this time. */
const SETTLE_MS = 500;
const FIT = { "fit-page": "fitPage", "fit-width": "fitWidth", "fit-height": "fitHeight" } as const;

export type ViewSpot = {
  /** The page the counter named, as the session keeps it. */
  activePageKey: string;
  /** The page in the middle of the view: a neighbour of it, in Double and Grid. */
  pageKey: string;
  /** How the pages stood (`grid down`): a fit in one layout is no fit in another. */
  rows: string;
  place: SurveyEngineStartPlace;
};

/** How the pages stand, as the View card has it. */
type PageRows = { spread: string; scroll: string };
const nameOf = ({ spread, scroll }: PageRows) => `${spread} ${scroll}`;

const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

export function readViewSpot(walkthroughId: string): ViewSpot | null {
  if (typeof window === "undefined") return null;
  try {
    const value = JSON.parse(window.sessionStorage.getItem(PREFIX + walkthroughId) ?? "null") as ViewSpot | null;
    if (!value || typeof value.pageKey !== "string" || typeof value.activePageKey !== "string") return null;
    const { page, x, y } = value.place ?? {};
    return isNumber(page) && page >= 1 && isNumber(x) && isNumber(y) ? value : null;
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

/** What the engine opens at: a zoom of your own by its number, a fit by its name and the size it had. */
export function startPlaceOf({ page, x, y, fit }: SurveyEnginePlace, zoomMode: ZoomMode): SurveyEngineStartPlace {
  return zoomMode === "custom" ? { page, x, y, mode: "manual", scale: fit.scale } : { page, x, y, mode: FIT[zoomMode], fit };
}

/** Keeps the spot as the reader scrolls, and has the engine open there after a reload. */
export function useViewSpot({
  walkthroughId,
  initialActivePageKey,
  engineRef,
  sheetRef,
  activePageKeyRef,
  zoomModeRef,
  rowsRef,
}: {
  walkthroughId: string | undefined;
  /** The page this visit opens on. A link to another page wins over the spot. */
  initialActivePageKey: string | null;
  engineRef: MutableRefObject<SurveyEngineHandle | null>;
  sheetRef: MutableRefObject<SheetDocument | null>;
  activePageKeyRef: MutableRefObject<string | null>;
  zoomModeRef: MutableRefObject<ZoomMode>;
  rowsRef: MutableRefObject<PageRows>;
}) {
  const [opening] = useState(() => {
    const spot = walkthroughId ? readViewSpot(walkthroughId) : null;
    if (!spot || spot.activePageKey !== initialActivePageKey) return null;
    // The layout was changed in another walk since: the same spot, fitted anew.
    if (spot.place.mode !== "manual" && spot.rows !== nameOf(rowsRef.current)) return { ...spot, place: { ...spot.place, fit: undefined } };
    return spot;
  });
  // Nothing is kept until the walk stands where it was left: the opening's own
  // scrolls would write another place over the spot.
  const landedRef = useRef(false);

  useEffect(() => {
    if (!walkthroughId) return;
    let timer = 0;
    const keep = () => {
      window.clearTimeout(timer);
      timer = 0;
      const engine = engineRef.current;
      const activePageKey = activePageKeyRef.current;
      if (!landedRef.current || !engine || !activePageKey || !engine.element?.clientWidth) return;
      const place = engine.getPlace();
      const pageKey = place ? sheetRef.current?.pageKeyAt(place.page) : null;
      if (place && pageKey) writeViewSpot(walkthroughId, { activePageKey, pageKey, rows: nameOf(rowsRef.current), place: startPlaceOf(place, zoomModeRef.current) });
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
  }, [activePageKeyRef, engineRef, rowsRef, sheetRef, walkthroughId, zoomModeRef]);

  const leaveRef = useRef<(() => void) | null>(null);
  /** The walk stands, or a jump goes somewhere else (a link, a Node, a word). */
  const leaveSpot = useCallback(() => {
    leaveRef.current?.();
    landedRef.current = true;
  }, []);

  /** The page the spot was on still has its number: the engine opened there. */
  const openedAtSpot = useCallback((doc: SheetDocument) => !!opening && doc.pageKeyAt(opening.place.page) === opening.pageKey, [opening]);

  /**
   * The engine opened at the spot. A window of another size needs its fit at
   * once. In one of the same size the zoom is already right, and a fit asked
   * for before the later pages' sizes are in is a fit to the wrong row, so it
   * is asked for once they are. The engine also names a neighbour as the page
   * in view while it settles (Double, Grid): `onSettled` names the right one,
   * unless the person has moved by then.
   */
  const settleAtSpot = useCallback(
    ({ refit, onSettled }: { refit: () => void; onSettled: (activePageKey: string) => void }) => {
      if (!opening) return;
      const { fit } = opening.place;
      const view = engineRef.current?.element;
      const sameRoom = !!fit && view?.clientWidth === fit.w && view.clientHeight === fit.h;
      if (!sameRoom) window.setTimeout(refit, 0);
      const events = ["pointerdown", "wheel", "keydown", "touchstart"] as const;
      const leave = () => {
        window.clearTimeout(timer);
        leaveRef.current = null;
        landedRef.current = true;
        events.forEach((name) => window.removeEventListener(name, leave, { capture: true }));
        if (sameRoom) refit();
      };
      const timer = window.setTimeout(() => {
        leave();
        onSettled(opening.activePageKey);
      }, SETTLE_MS);
      leaveRef.current = leave;
      events.forEach((name) => window.addEventListener(name, leave, { capture: true, passive: true }));
    },
    [engineRef, opening],
  );

  useEffect(() => () => leaveRef.current?.(), []);
  return { startPlace: opening?.place ?? null, openedAtSpot, settleAtSpot, leaveSpot };
}
