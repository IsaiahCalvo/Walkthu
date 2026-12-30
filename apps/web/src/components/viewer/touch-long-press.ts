"use client";

import { useCallback, useEffect, useRef } from "react";

/**
 * The long press that opens a right-click menu by touch, after Survey's
 * utils/touchLongPress.js. A finger or pen held still opens the same menu a
 * right-click opens. iPad Safari sends no `contextmenu` for a held finger, so
 * without this a touch user cannot reach those menus at all.
 *
 *   - 380 ms still, 10 px slop (Survey's numbers: a fingertip always wobbles).
 *   - Moving past the slop, a second finger, lifting first, or the browser
 *     taking the touch for a scroll (pointercancel) cancels it, so it never
 *     fires during a pan, a pinch or a drag.
 *   - A mouse never arms it: it has the right button.
 *   - Android Chrome sends its own `contextmenu` for a held finger. In a list
 *     that one cancels the armed press, so the menu opens once. On the drawing
 *     it is dropped (`isBrowserFingerPress`).
 */
export const LONG_PRESS_MS = 380;
export const LONG_PRESS_MOVE_CANCEL_PX = 10;
/** Menu row height when a finger or pen opened the menu. */
export const TOUCH_MENU_ROW_PX = 44;

export type PressInput = "touch" | "pen";
export type LongPress = { x: number; y: number; input: PressInput };

/** May a contact of this pointer type arm the long press? */
export function longPressMayArm(pointerType: string | undefined): pointerType is PressInput {
  return pointerType === "touch" || pointerType === "pen";
}

/**
 * Android's own long press on the drawing. It comes later than ours and lets
 * the finger wander further, so it opened a menu in the middle of a slow drag.
 * On the drawing ours is the only one. A pen's is left alone: it can be the
 * pen's own button.
 */
export function isBrowserFingerPress(event: MouseEvent): boolean {
  return event.isTrusted && (event as PointerEvent).pointerType === "touch";
}

/** One press at a time. Timers are injected so tests run without a clock. */
export function createLongPressTracker({
  onFire,
  delayMs = LONG_PRESS_MS,
  slopPx = LONG_PRESS_MOVE_CANCEL_PX,
  setTimer = (fn: () => void, ms: number) => window.setTimeout(fn, ms),
  clearTimer = (id: number) => window.clearTimeout(id),
}: {
  onFire: (press: LongPress) => void;
  delayMs?: number;
  slopPx?: number;
  setTimer?: (fn: () => void, ms: number) => number;
  clearTimer?: (id: number) => void;
}) {
  let timer: number | null = null;
  let press: (LongPress & { pointerId: number }) | null = null;
  const cancel = () => {
    if (timer !== null) clearTimer(timer);
    timer = null;
    press = null;
  };
  return {
    start(x: number, y: number, input: PressInput, pointerId: number) {
      cancel();
      press = { x, y, input, pointerId };
      timer = setTimer(() => {
        const fired = press;
        timer = null;
        press = null;
        if (fired) onFire({ x: fired.x, y: fired.y, input: fired.input });
      }, delayMs);
    },
    move(x: number, y: number, pointerId: number) {
      if (!press || pointerId !== press.pointerId) return;
      if (Math.abs(x - press.x) > slopPx || Math.abs(y - press.y) > slopPx) cancel();
    },
    end(pointerId: number) {
      if (press && pointerId === press.pointerId) cancel();
    },
    cancel,
    isArmed: () => press !== null,
  };
}

type PointerLike = {
  pointerType: string;
  pointerId: number;
  clientX: number;
  clientY: number;
  isPrimary?: boolean;
};

/**
 * Pointer handlers that arm a long press on an element. Moves and lifts are
 * also followed on the window, since a finger's events stop reaching an
 * element that re-renders under it. `consumeClick` reports (once) that the
 * click ending this touch belongs to the press and should do nothing.
 */
export function useTouchLongPress(onFire: (press: LongPress) => void) {
  const onFireRef = useRef(onFire);
  useEffect(() => {
    onFireRef.current = onFire;
  }, [onFire]);
  const firedRef = useRef(false);
  const armedRef = useRef<{ cancel: () => void } | null>(null);
  useEffect(() => () => armedRef.current?.cancel(), []);

  const onPointerDown = useCallback(
    (event: PointerLike) => {
      firedRef.current = false;
      // Only the first finger arms; a later one is the start of a pinch.
      if (!longPressMayArm(event.pointerType) || event.isPrimary === false) return;
      armedRef.current?.cancel();
      // The window is followed only while a press is held: every row of Home's
      // list has this hook, and each listener would run on every mouse move.
      const tracker = createLongPressTracker({
        onFire: (press) => {
          stop();
          firedRef.current = true;
          onFireRef.current(press);
        },
      });
      const move = (moved: PointerEvent) => {
        tracker.move(moved.clientX, moved.clientY, moved.pointerId);
        if (!tracker.isArmed()) stop();
      };
      const end = (ended: PointerEvent) => {
        tracker.end(ended.pointerId);
        if (!tracker.isArmed()) stop();
      };
      const stop = () => {
        armedRef.current = null;
        tracker.cancel();
        window.removeEventListener("pointermove", move, true);
        window.removeEventListener("pointerup", end, true);
        window.removeEventListener("pointercancel", end, true);
        window.removeEventListener("pointerdown", stop, true);
      };
      window.addEventListener("pointermove", move, true);
      window.addEventListener("pointerup", end, true);
      window.addEventListener("pointercancel", end, true);
      // Any other contact (a second finger) ends the press.
      window.addEventListener("pointerdown", stop, true);
      armedRef.current = { cancel: stop };
      tracker.start(event.clientX, event.clientY, event.pointerType, event.pointerId);
    },
    [],
  );
  /** Call from onContextMenu: the browser's own long-press menu wins. */
  const cancelForNativeMenu = useCallback(() => armedRef.current?.cancel(), []);
  const consumeClick = useCallback(() => {
    const fired = firedRef.current;
    firedRef.current = false;
    return fired;
  }, []);
  return { onPointerDown, cancelForNativeMenu, consumeClick };
}
