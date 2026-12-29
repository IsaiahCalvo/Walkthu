"use client";

import { useSyncExternalStore } from "react";

// A Category's picture that can't be loaded (no internet, the file is gone)
// must not show the browser's broken picture mark: the Node falls back to its
// letters. One list for every place that draws it, so the row of Categories,
// the plan and the lists agree. Coming back online tries the pictures again.
const failed = new Set<string>();
const listeners = new Set<() => void>();
let version = 0;

function changed() {
  version += 1;
  for (const listener of listeners) listener();
}

function tryAgain() {
  if (failed.size === 0) return;
  failed.clear();
  changed();
}

function subscribe(listener: () => void) {
  if (listeners.size === 0) window.addEventListener("online", tryAgain);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("online", tryAgain);
  };
}

export function categoryPictureFailed(url: string) {
  if (failed.has(url)) return;
  failed.add(url);
  changed();
}

/** The picture's address, or null once it has failed to load. */
export function useCategoryPicture(url: string | null | undefined): string | null {
  useSyncExternalStore(subscribe, () => version, () => version);
  return url && !failed.has(url) ? url : null;
}
