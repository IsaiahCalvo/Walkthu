"use client";

import { useSyncExternalStore } from "react";
import type { StrokeImage } from "@/lib/inserted-image";
import type { MarkAudio } from "@/lib/survey-tool-marks";
import type { LibraryPayload } from "../library/marks-to-library";
import {
  disarmLibraryItem,
  endLibraryDrag,
  getArmedLibraryItem,
  getLibraryDrag,
  subscribeLibraryPlacement,
} from "@/vendor/survey-viewer/src/markLibrary/markLibraryPlacement.js";
import { getPickedStamp, setPickedStamp, startStampDrag, subscribePickedStamp } from "./stamp-tool";

// What the pointer holds until a press on a page sets it down, as Survey's
// markLibraryPlacement.js: the picked stamp tile (kept for the next press), a
// picture just added (one press), a signature from its card (kept, as a stamp
// tile), an item of the mark library (one press, or kept with Shift) or a
// tile of any being dragged.
export type HeldMark =
  | { kind: "stamp"; text: string }
  | { kind: "image"; image: StrokeImage; audio?: MarkAudio; subject?: string }
  | { kind: "library"; item: SavedItem };

/** An item of Survey's mark library, or one of its built-in review stamps. */
export type SavedItem = { id: string; library?: string; builtIn?: boolean; payload: LibraryPayload };

/** What Survey's Signature card and Audio note hand over to be placed: a picture sized in points. */
export type LibraryItem = {
  payload: { items: { object: { src: string; width: number; height: number; data?: { audio?: MarkAudio; signature?: boolean } } }[] };
};

const isSavedItem = (item: LibraryItem | SavedItem): item is SavedItem =>
  "id" in item && Boolean(item.library || item.builtIn);

const fromLibrary = new WeakMap<object, HeldMark>();
/** A card's item as the mark in hand. The same object for the same item. */
export function libraryMark(item: LibraryItem | SavedItem): HeldMark | null {
  const known = fromLibrary.get(item);
  if (known) return known;
  if (isSavedItem(item)) {
    const saved: HeldMark = { kind: "library", item };
    fromLibrary.set(item, saved);
    return saved;
  }
  const object = item.payload.items[0]?.object;
  if (!object) return null;
  const pixels = (points: number) => Math.max(1, Math.round(points / 0.75));
  const mark: HeldMark = {
    kind: "image",
    image: { src: object.src, width: pixels(object.width), height: pixels(object.height) },
    ...(object.data?.audio ? { audio: object.data.audio } : {}),
    ...(object.data?.signature ? { subject: "Signature" } : {}),
  };
  fromLibrary.set(item, mark);
  return mark;
}
const libraryDrag = () => {
  const item = getLibraryDrag()?.item as LibraryItem | undefined;
  return item ? libraryMark(item) : null;
};

const DRAG_START_PX = 6;
let image: HeldMark | null = null;
let drag: HeldMark | null = null;
let stamp: (HeldMark & { kind: "stamp" }) | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

function subscribe(listener: () => void) {
  listeners.add(listener);
  const off = subscribePickedStamp(listener);
  const offLibrary = subscribeLibraryPlacement(listener);
  return () => {
    listeners.delete(listener);
    off();
    offLibrary();
  };
}

/** The mark in hand. The same object until it changes. */
export function getHeldMark(): HeldMark | null {
  const dragged = getDraggedMark();
  if (dragged || image) return dragged ?? image;
  const armed = getArmedLibraryItem()?.item as LibraryItem | undefined;
  if (armed) return libraryMark(armed);
  const text = getPickedStamp();
  if (!text) stamp = null;
  else if (stamp?.text !== text) stamp = { kind: "stamp", text };
  return stamp;
}

export function useHeldMark(): HeldMark | null {
  return useSyncExternalStore(subscribe, getHeldMark, () => null);
}

export function holdImage(next: StrokeImage) {
  image = { kind: "image", image: next };
  emit();
}

/** Lets go of everything in hand. */
export function dropHeldMark() {
  image = null;
  drag = null;
  endLibraryDrag();
  disarmLibraryItem();
  setPickedStamp(null);
  emit();
}

/** One was set down: a picture or a library item is spent; a stamp tile, a signature or an item picked with Shift stays for the next press. */
export function heldMarkPlaced() {
  if (getArmedLibraryItem() && !getArmedLibraryItem()?.keep) disarmLibraryItem();
  if (!image) return;
  image = null;
  emit();
}

export const getDraggedMark = () => drag ?? libraryDrag();

export function endMarkDrag() {
  endLibraryDrag();
  if (!drag) return;
  drag = null;
  emit();
}

/**
 * Watches a mouse or pen press on a stamp tile: a few pixels on, it is a drag.
 * `press.dragging` then tells the tile's own click to do nothing. A finger
 * only scrolls the card.
 */
export function watchStampDrag(
  event: { button: number; pointerType: string; pointerId: number; clientX: number; clientY: number },
  text: string,
): { dragging: boolean } {
  const press = { dragging: false };
  if (event.button !== 0 || event.pointerType === "touch") return press;
  const { clientX, clientY, pointerId } = event;
  const stop = () => {
    window.removeEventListener("pointermove", onMove, true);
    window.removeEventListener("pointerup", stop, true);
    window.removeEventListener("pointercancel", stop, true);
  };
  const onMove = (move: PointerEvent) => {
    if (move.pointerId !== pointerId) return;
    if (Math.hypot(move.clientX - clientX, move.clientY - clientY) < DRAG_START_PX) return;
    stop();
    press.dragging = true;
    drag = { kind: "stamp", text };
    startStampDrag();
    emit();
  };
  window.addEventListener("pointermove", onMove, true);
  window.addEventListener("pointerup", stop, true);
  window.addEventListener("pointercancel", stop, true);
  return press;
}
