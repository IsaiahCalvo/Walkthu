"use client";

import { useEffect, useRef } from "react";
import { modalOpen } from "@/components/viewer/fit-shortcut-keys";
import { shouldIgnoreViewerHotkeyTarget } from "@/components/viewer/viewer-hotkeys";
import type { TabId } from "./tab-state";

/**
 * Alt+Shift+] shows the next open document and Alt+Shift+[ the one before,
 * wrapping round (Survey's tabKeys.js). Read by the key's place, since Alt and
 * Shift change what it types on a Mac. Browsers keep Ctrl+Tab for themselves.
 */
export function tabStepForKey(event: Pick<KeyboardEvent, "code" | "altKey" | "shiftKey" | "ctrlKey" | "metaKey">): -1 | 0 | 1 {
  if (!event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey) return 0;
  return event.code === "BracketRight" ? 1 : event.code === "BracketLeft" ? -1 : 0;
}

/** The tab to show next, by its place in the strip, Home left out; null when it stays. */
export function steppedTab(tabs: readonly TabId[], activeIndex: number, step: -1 | 1): number | null {
  const open = tabs.flatMap((tab, index) => (tab.kind === "walkthrough" ? [index] : []));
  if (!open.length) return null;
  const at = open.indexOf(activeIndex);
  const next = at === -1 ? open[step > 0 ? 0 : open.length - 1] : open[(at + step + open.length) % open.length];
  return next === activeIndex ? null : next;
}

export function useTabKeys(tabs: readonly TabId[], activeIndex: number, show: (index: number) => void) {
  const latest = useRef({ tabs, activeIndex, show });
  useEffect(() => {
    latest.current = { tabs, activeIndex, show };
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const step = tabStepForKey(event);
      if (!step || event.defaultPrevented || shouldIgnoreViewerHotkeyTarget(event.target) || modalOpen()) return;
      const now = latest.current;
      const next = steppedTab(now.tabs, now.activeIndex, step);
      if (next === null) return;
      event.preventDefault();
      now.show(next);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
