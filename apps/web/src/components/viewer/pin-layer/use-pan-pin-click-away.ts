"use client";

import { useEffect, useEffectEvent, type RefObject } from "react";
import { hasPanAnnotationAtPoint } from "../stroke-layer/pan-annotation-hit";
import { isPanTextTarget } from "../survey/utils/panTextSelect";

export function usePanPinClickAway(overlayRef: RefObject<HTMLElement | null>, enabled: boolean, onClickAway: () => void) {
  const dismiss = useEffectEvent(onClickAway);
  useEffect(() => {
    const page = overlayRef.current?.closest<HTMLElement>("[data-page-key]");
    if (!enabled || !page) return;
    const viewport = page.closest<HTMLElement>('[data-testid="viewer-viewport"]') ?? page;
    let press: { id: number; x: number; y: number; moved: boolean } | null = null;
    const down = (event: PointerEvent) => {
      if (event.button !== 0 || !(event.target instanceof Element)
        || event.target.closest("button,input,a,textarea,select,[contenteditable=true],[data-no-pan]")
        || isPanTextTarget(event.target) || hasPanAnnotationAtPoint(viewport, event)) return;
      press = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
    };
    const move = (event: PointerEvent) => {
      if (press?.id === event.pointerId && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 4) press.moved = true;
    };
    const end = (event: PointerEvent) => {
      if (!press || press.id !== event.pointerId) return;
      const clicked = event.type === "pointerup" && !press.moved
        && Math.hypot(event.clientX - press.x, event.clientY - press.y) <= 4;
      press = null;
      if (clicked) dismiss();
    };
    const cancel = () => { press = null; };
    // Pan captures at the viewport, so pointerup need not return to this page.
    page.addEventListener("pointerdown", down, true);
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", end, true);
    window.addEventListener("pointercancel", end, true);
    window.addEventListener("blur", cancel);
    return () => {
      page.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", end, true);
      window.removeEventListener("pointercancel", end, true);
      window.removeEventListener("blur", cancel);
    };
  }, [enabled, overlayRef]);
}
