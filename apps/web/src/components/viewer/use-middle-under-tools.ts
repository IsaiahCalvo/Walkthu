"use client";

import { useLayoutEffect } from "react";

/**
 * Tells the settings row where the tool icons' middle is (the Text button, the
 * third of five), so its settings stand under them as in Survey. The icons sit
 * left of the window's middle when the bar's right-hand buttons need the room,
 * which CSS alone can't know. `.viewer-settings-row` does the rest. Measured
 * again when use-tool-row-place.ts moves them (`toolRowLeft`).
 */
export function useMiddleUnderTools(row: HTMLElement | null, toolRowLeft: number | null) {
  useLayoutEffect(() => {
    const tools = document.querySelector<HTMLElement>('[data-testid="viewer-toolbar"] .viewer-tool-row-scroller');
    const middle = tools?.querySelector<HTMLElement>('button[aria-label="Text"]');
    if (!row || !tools || !middle || typeof ResizeObserver === "undefined") return;
    const place = () => {
      const box = middle.getBoundingClientRect();
      if (!box.width) return;
      row.style.setProperty("--tools-middle", `${Math.round((box.left + box.width / 2 + tools.scrollLeft) * 2) / 2}px`);
    };
    place();
    const watch = new ResizeObserver(place);
    watch.observe(tools);
    return () => watch.disconnect();
  }, [row, toolRowLeft]);
}
