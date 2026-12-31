"use client";

import { useEffect, useState } from "react";
import { afterExit } from "@/vendor/survey-viewer/src/utils/safariFirstFrames.js";

/** --motion-menu-exit: a menu or card leaves a little faster than it came. */
export const MENU_EXIT_MS = 80;
/** --motion-panel: a side panel slides out on the time it slid in on. */
export const PANEL_EXIT_MS = 200;

/**
 * Keeps a closed menu on screen for its exit animation, then drops it.
 * Returns [shown, leaving]. Under Reduce motion the exit animation is 0ms
 * and ends with the menu hidden, so the short wait shows nothing.
 */
export function useExitPresence(open: boolean, exitMs = MENU_EXIT_MS): [boolean, boolean] {
  const [wasOpen, setWasOpen] = useState(open);
  const [leaving, setLeaving] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    setLeaving(!open);
  }
  useEffect(() => {
    if (!leaving) return;
    return afterExit(() => setLeaving(false), exitMs);
  }, [leaving, exitMs]);
  return [open || leaving, leaving];
}

/**
 * What a leaving menu or card carries while it plays its exit: the
 * data-leaving hook for its exit animation, and it is hidden from assistive
 * tech and takes no focus or clicks, so it is already "closed" to everything
 * but the eye.
 */
export function leavingProps(leaving: boolean) {
  return leaving ? ({ "data-leaving": "", "aria-hidden": true, inert: true } as const) : {};
}
