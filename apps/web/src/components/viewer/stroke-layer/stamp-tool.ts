"use client";

import { useSyncExternalStore } from "react";
import type { AnnotationStrokeShape } from "@/lib/walkthroughs";
import { stampTextWidth } from "@/lib/stamp-layout";

/**
 * Stamps, after Survey's Stamp picker: pick a word, click the page, and a
 * boxed stamp lands centred on the click. The tool stays on, so each click
 * drops another. Survey's presets are review words (DRAFT ISSUE, AS-BUILT…);
 * Walkthru's are the words a salesperson marks a site with.
 *
 * A stamp is a text box with text.kind "stamp": it moves, resizes, deletes,
 * undoes and exports like any other text box.
 */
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

export const STAMP_DEFAULT_COLOR = "#e5484d";
// The words and border scale with the box (stamp-layout.ts); these are the
// stored values the save check asks for.
export const STAMP_FONT_PX = 15;
export const STAMP_BORDER_PX = 2;
export const STAMP_MAX_TEXT_LEN = 40;
const STAMP_MIN_WIDTH = 96;
const STAMP_HEIGHT = 40;

/** The stamp's box, centred on the click and kept on the page. */
export function stampStroke({
  text,
  color,
  center,
  pageWidth,
  pageHeight,
}: {
  text: string;
  color: string;
  center: { xPct: number; yPct: number };
  pageWidth: number;
  pageHeight: number;
}): AnnotationStrokeShape | null {
  const value = text.trim();
  if (!value || value.length > STAMP_MAX_TEXT_LEN || pageWidth <= 0 || pageHeight <= 0) return null;
  // Room for the words at full height: font 0.38 h, border 0.05 h a side,
  // 0.2 h of air a side (stampLayout).
  const widthPx = Math.max(
    STAMP_MIN_WIDTH,
    Math.ceil(stampTextWidth(value, STAMP_HEIGHT * 0.38) + STAMP_HEIGHT * 0.5 + 2),
  );
  const widthPct = Math.min(1, widthPx / pageWidth);
  const heightPct = Math.min(1, STAMP_HEIGHT / pageHeight);
  const left = Math.min(Math.max(center.xPct - widthPct / 2, 0), 1 - widthPct);
  const top = Math.min(Math.max(center.yPct - heightPct / 2, 0), 1 - heightPct);
  const points = [
    { xPct: left, yPct: top },
    { xPct: left + widthPct, yPct: top },
    { xPct: left + widthPct, yPct: top + heightPct },
    { xPct: left, yPct: top + heightPct },
    { xPct: left, yPct: top },
  ];
  return {
    points,
    geometry: { type: "centerline", segments: [points] },
    color,
    opacity: 1,
    widthPx: STAMP_BORDER_PX,
    text: { kind: "stamp", value, fontSizePx: STAMP_FONT_PX },
  };
}

// --- Picked stamp -------------------------------------------------------------

export type StampChoice = { text: string; color: string };

const STORAGE_KEY = "walkthru.stamp-tool.v1";
const listeners = new Set<() => void>();
let choice: StampChoice = { text: STAMP_PRESETS[0], color: STAMP_DEFAULT_COLOR };
let loaded = false;

function load() {
  if (loaded) return;
  loaded = true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Partial<StampChoice>;
    // A preset or one of the user's own words (up to STAMP_MAX_TEXT_LEN letters).
    const text =
      typeof parsed.text === "string" && parsed.text.trim() && parsed.text.length <= STAMP_MAX_TEXT_LEN
        ? parsed.text.trim()
        : choice.text;
    const color =
      typeof parsed.color === "string" && /^#[0-9a-f]{6}$/i.test(parsed.color)
        ? parsed.color
        : choice.color;
    choice = { text, color };
  } catch {
    // Private windows and blocked storage keep the defaults.
  }
}

export function getStampChoice(): StampChoice {
  if (typeof window !== "undefined") load();
  return choice;
}

export function setStampChoice(patch: Partial<StampChoice>) {
  const current = getStampChoice();
  const next = { ...current, ...patch };
  if (next.text === current.text && next.color === current.color) return;
  choice = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(choice));
  } catch {
    // Storage is a convenience only.
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const SERVER_CHOICE: StampChoice = { text: STAMP_PRESETS[0], color: STAMP_DEFAULT_COLOR };

export function useStampChoice(): StampChoice {
  return useSyncExternalStore(subscribe, getStampChoice, () => SERVER_CHOICE);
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

/** Tests only. */
export function resetStampChoice() {
  choice = { ...SERVER_CHOICE };
  loaded = false;
  for (const listener of listeners) listener();
}
