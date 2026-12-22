"use client";

import { useEffect, useSyncExternalStore } from "react";
import { shouldIgnoreViewerHotkeyTarget } from "./viewer-hotkeys";

// Nightly "suite-match": Survey's "Hide all marks" (Survey:
// src/utils/marksHidden.js, styles/marksHidden.css, and the key guard in
// PDFViewer.jsx). One switch for the whole viewer. While it is on, the root
// element carries data-marks-hidden and marks-hidden.css hides every page's
// mark layers (Walkthru's stroke layer and the imported PDF marks) and the
// Nodes, as Survey's hides its markers (#851), so they can't be picked either.
// Opening or placing a Node shows them again. It is never saved:
// a reload, or leaving the viewer, shows the marks again, so nobody thinks
// they are gone. A chip over the page says they are hidden and brings them
// back (marks-hidden-chip.tsx).

let hidden = false;
const listeners = new Set<() => void>();

export function marksHidden(): boolean {
  return hidden;
}

export function setMarksHidden(
  next: boolean,
  doc: Document | null = typeof document !== "undefined" ? document : null,
): void {
  const value = Boolean(next);
  if (value === hidden) return;
  hidden = value;
  if (doc?.documentElement) {
    if (value) doc.documentElement.setAttribute("data-marks-hidden", "");
    else doc.documentElement.removeAttribute("data-marks-hidden");
  }
  listeners.forEach((listener) => listener());
}

export function subscribeMarksHidden(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useMarksHidden(): boolean {
  return useSyncExternalStore(subscribeMarksHidden, marksHidden, () => false);
}

/**
 * While the marks are hidden, the keys that change or pick marks do nothing,
 * so nothing you cannot see is deleted, cut, duplicated, pasted, grouped,
 * locked or picked by Ctrl+A. Survey's list: Delete, Backspace and
 * Cmd/Ctrl + A, X, D, V, G, L. Typing in a field is left alone.
 */
export function isKeyBlockedWhileMarksHidden(event: {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  target: EventTarget | null;
}): boolean {
  if (shouldIgnoreViewerHotkeyTarget(event.target)) return false;
  const key = String(event.key || "");
  if (key === "Delete" || key === "Backspace") return true;
  return (event.ctrlKey || event.metaKey) && /^[axdvgl]$/i.test(key);
}

/** The key guard and the "never saved" rule, for the viewer on screen. */
export function useMarksHiddenGuard(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    const onKey = (event: KeyboardEvent) => {
      if (!hidden || !isKeyBlockedWhileMarksHidden(event)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      // Leaving the viewer shows the marks again.
      setMarksHidden(false);
    };
  }, [enabled]);
}
