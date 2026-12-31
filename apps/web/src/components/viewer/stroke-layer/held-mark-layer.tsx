"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { libraryThumbnail } from "@/vendor/survey-viewer/src/markLibrary/markLibraryThumbnail.js";
import { reviewStampPreviewItem } from "@/vendor/survey-viewer/src/markLibrary/reviewStamps.js";
import { libraryTexts } from "../library/library-context";
import { StampDrawing } from "./stamp-drawing";
import {
  dropHeldMark,
  endMarkDrag,
  getDraggedMark,
  getHeldMark,
  heldMarkPlaced,
  useHeldMark,
  type HeldMark,
  type SavedItem,
} from "./held-mark";

export type HeldMarkSize = { width: number; height: number; angle: number };

const CONTROL = 'button, input, textarea, select, [role="toolbar"], [contenteditable="true"]';
const SELECTION_HANDLE = "[data-selection-handle], [data-box-move-grip]";
const TAP_SLOP_PX = 10;
const TAP_MS = 500;

/** A press on the picked mark, its handles or a button works that instead of placing. */
function pressGoesThrough(event: PointerEvent) {
  const target = event.target instanceof Element ? event.target : null;
  if (target?.closest(`${SELECTION_HANDLE}, ${CONTROL}`)) return true;
  return [...document.querySelectorAll("[data-stroke-selection] > rect")].some((frame) => {
    const box = frame.getBoundingClientRect();
    return (
      event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom
    );
  });
}

const onCard = (event: Event) => event.target instanceof Element && Boolean(event.target.closest(".stamp-card, [data-mark-library-panel]"));

/**
 * The lift and the click of a press that placed something never reach the
 * page: a click on bare page would drop the new marks' pick. On its own, not
 * the layer's, whose listeners go the moment a one-press mark is spent.
 */
function swallowRestOfPress() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const swallow = (event: Event) => {
    if (onCard(event)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    // The click, if one comes, follows its lift at once.
    if (event.type === "click") stop();
    else timer = setTimeout(stop, 50);
  };
  const stop = () => {
    clearTimeout(timer);
    window.removeEventListener("pointerup", swallow, true);
    window.removeEventListener("click", swallow, true);
    window.removeEventListener("pointerdown", stop, true);
  };
  window.addEventListener("pointerup", swallow, true);
  window.addEventListener("click", swallow, true);
  // The next press is its own.
  window.addEventListener("pointerdown", stop, true);
}

/** A library item as its card pictures it; a dashed box until the picture is drawn. */
function SavedItemGhost({ item }: { item: SavedItem }) {
  const [picture, setPicture] = useState<string | null>(null);
  useEffect(() => {
    let left = false;
    const drawn = item.builtIn ? reviewStampPreviewItem(item, { authorName: libraryTexts().authorName, signedIn: Boolean(libraryTexts().authorName) }) : item;
    void libraryThumbnail(drawn, { px: 320 }).then((url: string | null) => {
      if (!left) setPicture(url);
    });
    return () => {
      left = true;
    };
  }, [item]);
  return picture ? (
    <img src={picture} alt="" className="block h-full w-full max-w-none object-contain" />
  ) : (
    <div className="h-full w-full rounded-[2px] outline-dashed outline-1 outline-[var(--accent)]" />
  );
}

/** A page's place under the pointer; a page scrolled under the bars doesn't count. */
function overPage(event: { clientX: number; clientY: number }) {
  if (typeof document.elementsFromPoint !== "function") return true;
  return document.elementsFromPoint(event.clientX, event.clientY).some((element) => element.closest("[data-page-key]"));
}

/**
 * Survey's MarkLibraryPlacementLayer.jsx: while a stamp or a picture is in
 * hand, a see-through copy follows the pointer over the pages at the size it
 * will land. A mouse or pen press on a page sets it down there and the press
 * never reaches the page's own tools; a press anywhere else, or Escape, lets
 * go. A finger still pans: only a tap places.
 */
export function HeldMarkLayer({
  sizeAt,
  place,
  onLetGo,
}: {
  /** The mark's size on the screen at a point, or null off the pages. */
  sizeAt: (held: HeldMark, clientX: number, clientY: number) => HeldMarkSize | null;
  place: (held: HeldMark, clientX: number, clientY: number) => void;
  /** Escape: the pick on the page goes too, as in Survey. */
  onLetGo: () => void;
}) {
  const held = useHeldMark();
  const [ghost, setGhost] = useState<(HeldMarkSize & { x: number; y: number; held: HeldMark }) | null>(null);
  const callbacks = useRef({ sizeAt, place, onLetGo });
  useEffect(() => {
    callbacks.current = { sizeAt, place, onLetGo };
  }, [onLetGo, place, sizeAt]);

  useEffect(() => {
    if (!held) return;
    let tap: { id: number; x: number; y: number; at: number } | null = null;
    const fingers = new Set<number>();
    const placeAt = (clientX: number, clientY: number) => {
      const mark = getHeldMark() ?? held;
      heldMarkPlaced();
      callbacks.current.place(mark, clientX, clientY);
    };
    const onMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const { clientX: x, clientY: y } = event;
      const size = overPage(event) ? callbacks.current.sizeAt(held, x, y) : null;
      setGhost(size ? { ...size, x, y, held } : null);
    };
    const onDown = (event: PointerEvent) => {
      if (getDraggedMark() || onCard(event)) return;
      const onPage = overPage(event) && callbacks.current.sizeAt(held, event.clientX, event.clientY) !== null;
      if (event.pointerType === "touch") {
        // The press itself goes on, so a drag or a pinch still moves the page.
        fingers.add(event.pointerId);
        tap =
          onPage && fingers.size === 1 && !pressGoesThrough(event)
            ? { id: event.pointerId, x: event.clientX, y: event.clientY, at: Date.now() }
            : null;
        return;
      }
      if (!onPage || event.button !== 0 || pressGoesThrough(event)) {
        dropHeldMark();
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      swallowRestOfPress();
      placeAt(event.clientX, event.clientY);
    };
    const onLift = (event: PointerEvent) => {
      const dragged = getDraggedMark();
      if (dragged) {
        const dropped = event.type === "pointerup" && !onCard(event) && overPage(event);
        endMarkDrag();
        if (dropped) callbacks.current.place(dragged, event.clientX, event.clientY);
        return;
      }
      if (event.pointerType !== "touch") return;
      fingers.delete(event.pointerId);
      const start = tap;
      tap = null;
      if (event.type !== "pointerup" || start?.id !== event.pointerId || Date.now() - start.at > TAP_MS) return;
      const { clientX, clientY } = event;
      if (Math.hypot(clientX - start.x, clientY - start.y) > TAP_SLOP_PX) return;
      // After the tap's own click, which would drop the new mark's pick.
      setTimeout(() => placeAt(clientX, clientY), 0);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      event.stopPropagation();
      dropHeldMark();
      callbacks.current.onLetGo();
    };
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointerup", onLift, true);
    window.addEventListener("pointercancel", onLift, true);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointerup", onLift, true);
      window.removeEventListener("pointercancel", onLift, true);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [held]);

  if (!held || ghost?.held !== held) return null;
  return createPortal(
    <div
      aria-hidden="true"
      data-held-mark=""
      style={{
        position: "fixed",
        left: ghost.x - ghost.width / 2,
        top: ghost.y - ghost.height / 2,
        width: ghost.width,
        height: ghost.height,
        transform: ghost.angle ? `rotate(${ghost.angle}deg)` : undefined,
        pointerEvents: "none",
        zIndex: 2147483000,
        opacity: 0.6,
      }}
    >
      {held.kind === "stamp" ? (
        <StampDrawing text={held.text} />
      ) : held.kind === "library" ? (
        <SavedItemGhost key={held.item.id} item={held.item} />
      ) : (
        <img src={held.image.src} alt="" className="block h-full w-full max-w-none" />
      )}
    </div>,
    document.body,
  );
}
