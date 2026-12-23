"use client";

import { useSyncExternalStore } from "react";
import type { StrokeImage } from "@/lib/inserted-image";
import { getPickedStamp, setPickedStamp, startStampDrag, subscribePickedStamp } from "./stamp-tool";

// What the pointer holds until a press on a page sets it down, as Survey's
// markLibraryPlacement.js: the picked stamp tile (kept for the next press), a
// picture just added (one press), or a stamp tile being dragged.
export type HeldMark = { kind: "stamp"; text: string } | { kind: "image"; image: StrokeImage };

const DRAG_START_PX = 6;
let image: HeldMark | null = null;
let drag: HeldMark | null = null;
let stamp: (HeldMark & { kind: "stamp" }) | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

function subscribe(listener: () => void) {
  listeners.add(listener);
  const off = subscribePickedStamp(listener);
  return () => {
    listeners.delete(listener);
    off();
  };
}

/** The mark in hand. The same object until it changes. */
export function getHeldMark(): HeldMark | null {
  if (drag || image) return drag ?? image;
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
  setPickedStamp(null);
  emit();
}

/** One was set down: a picture is spent, a stamp tile stays for the next press. */
export function heldMarkPlaced() {
  if (!image) return;
  image = null;
  emit();
}

export const getDraggedMark = () => drag;

export function endMarkDrag() {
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
