"use client";

import { useEffect, useRef, type RefObject } from "react";

/** Parts that take their own press. */
const OWN_PRESS =
  "[data-selection-handle], [data-box-move-grip], [data-poly-vertex], [data-add-vertex], [data-pin-id], button, input, textarea, select, a, [contenteditable='true'], [role='menu'], [role='dialog']";
const MARK = "[data-pdf-imported-annotation-id]";

/**
 * The PDF's own marks under Pan. The page engine keeps Pan's presses, so a
 * quick click is read on the way down, as the drawing layer reads its own
 * (stroke-layer.tsx): the mark pressed, or null for the page round the marks.
 */
export function usePanClicks(
  on: boolean,
  layer: RefObject<HTMLElement | null>,
  onClick: (id: string | null, event: PointerEvent) => void,
) {
  const click = useRef(onClick);
  useEffect(() => {
    click.current = onClick;
  });
  useEffect(() => {
    if (!on) return;
    let press: { event: PointerEvent; id: string | null } | null = null;
    const onDown = (event: PointerEvent) => {
      press = null;
      const target = event.target instanceof Element ? event.target : null;
      const page = layer.current?.closest("[data-page-key]") ?? layer.current;
      if (event.button !== 0 || !target || !page?.contains(target)) return;
      const mark = target.closest(MARK);
      const own = mark && layer.current?.contains(mark) ? mark.getAttribute("data-pdf-imported-annotation-id") : null;
      if (!own && target.closest(OWN_PRESS)) return;
      press = { event, id: own };
    };
    const strayed = (event: PointerEvent, from: PointerEvent) =>
      Math.hypot(event.clientX - from.clientX, event.clientY - from.clientY) > (from.pointerType === "touch" ? 8 : 4);
    const onMove = (event: PointerEvent) => {
      if (press?.event.pointerId === event.pointerId && strayed(event, press.event)) press = null;
    };
    const onUp = (event: PointerEvent) => {
      const held = press;
      press = null;
      if (!held || held.event.pointerId !== event.pointerId || strayed(event, held.event)) return;
      // A held finger opens the menu.
      if (held.event.pointerType === "touch" && event.timeStamp - held.event.timeStamp > 350) return;
      click.current(held.id, event);
    };
    const drop = () => { press = null; };
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointermove", onMove, { capture: true, passive: true });
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", drop, true);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", drop, true);
    };
  }, [on, layer]);
}
