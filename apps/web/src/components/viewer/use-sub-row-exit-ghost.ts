"use client";

import { useLayoutEffect, useRef } from "react";
import { MOTION_MS, prefersReducedMotion } from "@/lib/motion";
import { afterExit } from "@/vendor/survey-viewer/src/utils/safariFirstFrames.js";

/**
 * The phone's tool settings row slides back up under the header when it
 * goes, instead of vanishing (markup-chrome.css, [data-subrow-ghost]). React
 * has already removed the row by the time this runs, but leaves the removed
 * subtree intact, so the row's own node goes back where it was as a lifeless
 * copy: no test id (so the corner buttons stop making room for it at once,
 * on the same frame), inert, laid over the slot, and removed when its slide
 * ends. Reduce motion: no copy, the row goes at once.
 *
 * `row` is the row element (from a callback ref kept in state), `shown`
 * whether the row is wanted, `enabled` false where another exit runs (the
 * desktop fade, useLeavingRow).
 */
export function useSubRowExitGhost(row: HTMLElement | null, shown: boolean, enabled: boolean) {
  const last = useRef<{ node: HTMLElement; parent: Node } | null>(null);
  const wasShown = useRef(shown);
  useLayoutEffect(() => {
    if (row?.isConnected && row.parentNode) last.current = { node: row, parent: row.parentNode };
  });
  useLayoutEffect(() => {
    const was = wasShown.current;
    wasShown.current = shown;
    if (!was || shown) return;
    const previous = last.current;
    last.current = null;
    if (!enabled || !previous || previous.node.isConnected || prefersReducedMotion()) return;
    playSubRowExit(previous.node, previous.parent);
  }, [shown, enabled]);
}

/** Lay the removed row back in `parent` as an inert copy that slides out. */
export function playSubRowExit(node: HTMLElement, parent: Node) {
  node.removeAttribute("data-testid");
  node.setAttribute("data-subrow-ghost", "");
  node.setAttribute("aria-hidden", "true");
  node.setAttribute("inert", "");
  Object.assign(node.style, {
    position: "absolute",
    top: "0px",
    left: "0px",
    right: "0px",
    pointerEvents: "none",
  });
  parent.appendChild(node);
  let callOff = () => {};
  const onEnd = (event: Event) => {
    if (event.target === node) drop();
  };
  const drop = () => {
    callOff();
    node.removeEventListener("animationend", onEnd);
    node.remove();
  };
  node.addEventListener("animationend", onEnd);
  // A safety net: a browser that skips the animation still drops the copy.
  callOff = afterExit(drop, MOTION_MS.panel + 50);
}
