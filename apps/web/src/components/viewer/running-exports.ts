"use client";

import { useSyncExternalStore } from "react";
import { showToast } from "@/vendor/survey-viewer/src/utils/toast";

// The Share menu closes while a PDF or PowerPoint is still being made. These
// keep what a reopened menu needs: which files are still on their way.
const running = new Map<string, number>();
const listeners = new Set<() => void>();

function change(key: string, by: number) {
  const next = (running.get(key) ?? 0) + by;
  if (next > 0) running.set(key, next);
  else running.delete(key);
  for (const listener of [...listeners]) listener();
}

/** Marks an export as running; call what it returns once it is over. */
export function startRunningExport(key: string): () => void {
  let over = false;
  change(key, 1);
  return () => {
    if (over) return;
    over = true;
    change(key, -1);
  };
}

export function isExportRunning(key: string): boolean {
  return running.has(key);
}

export function useIsExportRunning(key: string): boolean {
  return useSyncExternalStore(subscribe, () => running.has(key), () => false);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** A failure with its menu closed has nowhere else to show. */
export function tellExportFailed(message: string) {
  showToast(message, "error");
}
