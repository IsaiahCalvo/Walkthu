"use client";

import { useEffect, type RefObject } from "react";

/**
 * Keeps a field in sight while a phone's keyboard is up: when it takes focus,
 * and again each time the keyboard changes the visible part of the screen
 * (visualViewport resize), it scrolls to the middle of what is left. iOS
 * otherwise leaves a field low on the page under the keyboard (KAL-933).
 */
export function keepFieldInView(field: Element | null) {
  if (!field || typeof field.scrollIntoView !== "function") return;
  field.scrollIntoView({ block: "center", inline: "nearest" });
}

/** keepFieldInView for whatever field inside `box` has focus, while `on`. */
export function useKeepFocusedFieldInView(box: RefObject<HTMLElement | null>, on = true) {
  useEffect(() => {
    if (!on || typeof window === "undefined") return;
    const node = box.current;
    if (!node) return;
    const focused = () => {
      const at = document.activeElement;
      return at instanceof HTMLElement && node.contains(at) && /^(INPUT|TEXTAREA|SELECT)$/.test(at.tagName) ? at : null;
    };
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) keepFieldInView(target);
    };
    const onViewport = () => keepFieldInView(focused());
    node.addEventListener("focusin", onFocusIn);
    window.visualViewport?.addEventListener("resize", onViewport);
    return () => {
      node.removeEventListener("focusin", onFocusIn);
      window.visualViewport?.removeEventListener("resize", onViewport);
    };
  }, [box, on]);
}
