"use client";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { cryptoRandomUuid } from "../stroke-layer/use-stroke-annotation-actions";
import type { GripPress } from "./handle-pair";
import { clampPickMove, holdPick, type PickBox, type PickMover } from "./pick-move";

type Point = { x: number; y: number };
type Held = { mover: PickMover; box: PickBox; pointerId: number; from: Point; clientX: number; clientY: number; moved: boolean };

/** Set while a finger holds the grip below: Escape then puts the marks back and keeps them picked. */
let held = 0;
export const pdfPickGripHeld = () => held > 0;

/**
 * The Move grip for several of the PDF's own marks. The drawing layer draws
 * their frame and its rotate handle, so it draws their grip too, side by side
 * (KAL-1063); the marks themselves move in the PDF's layer.
 */
export function usePdfPickGrip(
  walkthroughId: string,
  pageKey: string,
  /** A spot on the screen in page fractions. */
  toPage: (clientX: number, clientY: number) => Point | null,
): { press: GripPress; dragging: boolean } {
  const drag = useRef<Held | null>(null);
  const [holding, setHolding] = useState(false);
  const [dragging, setDragging] = useState(false);

  const letGo = () => {
    const was = drag.current;
    drag.current = null;
    setHolding(false);
    setDragging(false);
    return was;
  };
  const shift = (now: Held, event: ReactPointerEvent<Element>) => {
    const at = toPage(event.clientX, event.clientY);
    return at && clampPickMove(now.box, at.x - now.from.x, at.y - now.from.y);
  };

  useEffect(() => {
    if (!holding) return;
    held += 1;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      letGo()?.mover.cancel();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      held -= 1;
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [holding]);
  // The layer can go while a finger is down: nothing stays half moved.
  useEffect(() => () => drag.current?.mover.cancel(), []);

  return {
    dragging,
    press: {
      onPointerDown: (event) => {
        if (event.button !== 0 || drag.current) return;
        const from = toPage(event.clientX, event.clientY);
        const pick = from && holdPick(walkthroughId, ["imported"], pageKey);
        if (!pick) return;
        event.stopPropagation();
        event.currentTarget.setPointerCapture?.(event.pointerId);
        drag.current = { ...pick, from, pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY, moved: false };
        setHolding(true);
      },
      onPointerMove: (event) => {
        const now = drag.current;
        if (!now || now.pointerId !== event.pointerId) return;
        if (!now.moved && Math.hypot(event.clientX - now.clientX, event.clientY - now.clientY) <= 3) return;
        now.moved = true;
        setDragging(true);
        const by = shift(now, event);
        if (by) now.mover.preview(by.dx, by.dy);
      },
      onPointerUp: (event) => {
        if (drag.current?.pointerId !== event.pointerId) return;
        const now = letGo()!;
        const by = now.moved ? shift(now, event) : null;
        if (by) now.mover.drop(by.dx, by.dy, cryptoRandomUuid());
        else now.mover.cancel();
      },
      onPointerCancel: (event) => {
        if (drag.current?.pointerId === event.pointerId) letGo()!.mover.cancel();
      },
    },
  };
}
