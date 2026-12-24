"use client";

import { useSyncExternalStore } from "react";
import type { AnnotationStrokeShape } from "@/lib/walkthroughs";
import { STAMP_BORDER_PX, STAMP_BOX_PT, STAMP_FONT_PX, withStampFormat } from "@/lib/stamp-layout";

/**
 * Stamps, as Survey's Stamp card: pick a tile, click the page, and a boxed
 * stamp lands centred on the click. The tile stays picked, so each click
 * drops another. Escape lets go of the tile.
 *
 * A stamp is a text box with text.kind "stamp": it moves, resizes, deletes,
 * undoes and exports like any other text box.
 */
/** The words a salesperson marks a site with; Walkthru's own. */
export const STAMP_PRESETS = [
  "EXISTING",
  "NEW",
  "REMOVE",
  "RELOCATE",
  "REPLACE",
  "VERIFY ON SITE",
  "BY OTHERS",
  "NOT IN SCOPE",
  "FUTURE",
  "FOR REVIEW",
  "APPROVED",
] as const;

/** Survey's 12 Drawboard review stamp presets, in menu order. */
export const REVIEW_STAMP_PRESETS = [
  "DRAFT ISSUE",
  "FOR REVIEW",
  "CHECK PRINT",
  "PRELIMINARY ISSUE",
  "APPROVED",
  "FOR INFORMATION ONLY",
  "REVISE AND RESUBMIT",
  "REVISED",
  "REJECTED",
  "NOT FOR CONSTRUCTION",
  "FOR CONSTRUCTION",
  "AS-BUILT",
] as const;

/** Survey's stamp red (STAMP_PRESET_COLOUR). */
export const STAMP_COLOR = "#ff4f68";
export const STAMP_MAX_TEXT_LEN = 40;
const PAGE_PX_PER_PT = 4 / 3;

/** The stamp's box, centred on the click and kept on the page. */
export function stampStroke({
  text,
  center,
  pageWidth,
  pageHeight,
}: {
  text: string;
  center: { xPct: number; yPct: number };
  pageWidth: number;
  pageHeight: number;
}): AnnotationStrokeShape | null {
  const value = text.trim();
  if (!value || value.length > STAMP_MAX_TEXT_LEN || !(pageWidth > 0) || !(pageHeight > 0)) return null;
  const widthPct = Math.min(1, (STAMP_BOX_PT.width * PAGE_PX_PER_PT) / pageWidth);
  const heightPct = Math.min(1, (STAMP_BOX_PT.height * PAGE_PX_PER_PT) / pageHeight);
  const left = Math.min(Math.max(center.xPct - widthPct / 2, 0), 1 - widthPct);
  const top = Math.min(Math.max(center.yPct - heightPct / 2, 0), 1 - heightPct);
  const points = [
    { xPct: left, yPct: top },
    { xPct: left + widthPct, yPct: top },
    { xPct: left + widthPct, yPct: top + heightPct },
    { xPct: left, yPct: top + heightPct },
    { xPct: left, yPct: top },
  ];
  return withStampFormat<AnnotationStrokeShape>({
    points,
    geometry: { type: "centerline", segments: [points] },
    color: STAMP_COLOR,
    opacity: 1,
    widthPx: STAMP_BORDER_PX,
    text: { kind: "stamp", value, fontSizePx: STAMP_FONT_PX },
  });
}

// --- Picked stamp -------------------------------------------------------------
// Nothing is picked until a tile is pressed, and the pick goes with the card.

let picked: string | null = null;
// The page under an open Stamp card: it pans until a tile is picked, then it is
// on Select, so the stamp just set down can be moved at once (Survey). A tile
// dragged to the page changes nothing: it stays on Pan.
let pageTool: "pan" | "select" = "pan";
const listeners = new Set<() => void>();

export function getPickedStamp(): string | null {
  return picked;
}

export function setPickedStamp(next: string | null) {
  if (next === picked) return;
  picked = next;
  if (next) pageTool = "select";
  for (const listener of listeners) listener();
}

/** A tile is being dragged to the page: nothing stays picked, and the page's own tool stays as it is (Survey). */
export function startStampDrag() {
  picked = null;
  for (const listener of listeners) listener();
}

/** The Stamp card closed: nothing in hand, and the next one starts on Pan. */
export function closeStampPick() {
  picked = null;
  pageTool = "pan";
  for (const listener of listeners) listener();
}

export function subscribePickedStamp(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function usePickedStamp(): string | null {
  return useSyncExternalStore(subscribePickedStamp, getPickedStamp, () => null);
}

/** The page's own tool while the Stamp card is open. */
export function useStampPageTool<Tool extends string>(activeTool: Tool): Tool | "pan" | "select" {
  const tool = useSyncExternalStore(subscribePickedStamp, () => pageTool, () => "pan" as const);
  return activeTool === "stamp" ? tool : activeTool;
}

/** Drops a stamp in the middle of the page in view: a finger only pans. */
export const PLACE_STAMP_EVENT = "walkthru:place-stamp";
export type PlaceStampRequest = { walkthroughId: string; text: string };
export function requestPlaceStamp(request: PlaceStampRequest) {
  window.dispatchEvent(new CustomEvent<PlaceStampRequest>(PLACE_STAMP_EVENT, { detail: request }));
}

// --- The user's own stamp words ---------------------------------------------
// Saved on the account (preferences.customStamps); the tab shell seeds this
// list and the picker edits it.

let customStamps: readonly string[] = [];
const customListeners = new Set<() => void>();
const NO_STAMPS: readonly string[] = [];

export function setCustomStamps(words: readonly string[]) {
  if (words.length === customStamps.length && words.every((word, i) => word === customStamps[i])) {
    return;
  }
  customStamps = [...words];
  for (const listener of customListeners) listener();
}

export function useCustomStamps(): readonly string[] {
  return useSyncExternalStore(
    (listener) => {
      customListeners.add(listener);
      return () => {
        customListeners.delete(listener);
      };
    },
    () => customStamps,
    () => NO_STAMPS,
  );
}
