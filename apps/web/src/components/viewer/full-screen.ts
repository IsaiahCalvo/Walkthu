"use client";

import { useSyncExternalStore } from "react";

// Full screen, Survey's (utils/focusMode.js): the browser's own, so only the
// browser and system bars go; the tabs, both rails and the tool bar stay.
// Ctrl/Cmd+Shift+F or the right rail's button turn it on and off; Esc leaves it.

export function canFullScreen(doc: Document | null = typeof document === "undefined" ? null : document): boolean {
  return Boolean(doc?.fullscreenEnabled && typeof doc.documentElement.requestFullscreen === "function");
}

export async function toggleFullScreen(doc: Document = document): Promise<void> {
  try {
    if (doc.fullscreenElement) await doc.exitFullscreen();
    else if (canFullScreen(doc)) await doc.documentElement.requestFullscreen({ navigationUI: "hide" });
  } catch {
    // Not allowed here (an iframe, a policy): the page stays as it is.
  }
}

function onFullScreen(listener: () => void) {
  document.addEventListener("fullscreenchange", listener);
  return () => document.removeEventListener("fullscreenchange", listener);
}

export function useFullScreen(): boolean {
  return useSyncExternalStore(onFullScreen, () => Boolean(document.fullscreenElement), () => false);
}
