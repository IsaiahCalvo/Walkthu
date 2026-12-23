"use client";

import { useEffect, type RefObject } from "react";
import { afterPaint, attachLoadoutTransition } from "@/vendor/survey-viewer/src/utils/loadoutTransition.js";

/**
 * Select mode's motion is Survey's own code (SectionIconButton.jsx, its
 * loadout transition): Select's glyph morphs into Done's in its place, and
 * each action grows in beside it (60% to full size, 200ms) and shrinks out on
 * Done. The row is the toggle's parent; its buttons say what they are with
 * `data-section-action`, and the toggle's `data-morph-icon` names its glyph.
 * Under Reduce motion the row just changes.
 */
export function useSelectLoadout(toggleRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const row = toggleRef.current?.parentElement;
    if (!row) return;
    let undo = () => {};
    // After the first paint: its first read of the row is not free.
    const cancel = afterPaint(() => {
      if (!row.isConnected) return;
      const layer = document.createElement("span");
      layer.className = "pointer-events-none absolute inset-0";
      layer.setAttribute("data-loadout-ignore", "");
      layer.setAttribute("aria-hidden", "true");
      const position = row.style.position;
      if (getComputedStyle(row).position === "static") row.style.position = "relative";
      row.appendChild(layer);
      const detach = attachLoadoutTransition(row, layer);
      undo = () => {
        detach?.();
        layer.remove();
        row.style.position = position;
      };
    });
    return () => {
      cancel();
      undo();
    };
  }, [toggleRef]);
}
