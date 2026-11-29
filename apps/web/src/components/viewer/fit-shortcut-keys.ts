"use client";

import { useEffect, useRef } from "react";
import { shouldIgnoreViewerHotkeyTarget } from "./viewer-hotkeys";
import type { FitMode } from "./zoom-controls-model";

// Nightly "suite-match": Survey's fit keys (Survey: PDFViewer.jsx key handler,
// and utils/keyboardShortcuts.js): ⌘/Ctrl+0 Fit page, ⌘/Ctrl+1 Fit width,
// ⌘/Ctrl+2 Fit height. Each does what the View card's Fit choice does, and
// takes the key from the browser so it does not zoom the whole app.

const FIT_KEYS: Readonly<Record<string, FitMode>> = Object.freeze({
  "0": "fit-page",
  "1": "fit-width",
  "2": "fit-height",
});

type FitKeyEvent = {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
};

/** The fit a key asks for: ⌘/Ctrl with 0, 1 or 2 and no Alt, as in Survey. */
export function fitShortcutFor(event: FitKeyEvent): FitMode | null {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return null;
  return Object.hasOwn(FIT_KEYS, event.key) ? FIT_KEYS[event.key] : null;
}

function isTyping(target: EventTarget | null): boolean {
  if (shouldIgnoreViewerHotkeyTarget(target)) return true;
  if (typeof document === "undefined") return false;
  const active = document.activeElement as HTMLElement | null;
  if (!active) return false;
  if (active.isContentEditable) return true;
  const tag = active.tagName?.toLowerCase();
  return tag === "input" || tag === "textarea" || tag === "select";
}

/** An open modal (a dialog card, the shortcut list) owns the keys, as in
 * Survey (#1730): the page behind it does not refit. */
function modalOpen(): boolean {
  if (typeof document === "undefined") return false;
  const modals = document.querySelectorAll<HTMLElement>(
    '[role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"]',
  );
  for (const modal of modals) {
    if (!modal.closest("[hidden], [inert], [aria-hidden='true']")) return true;
  }
  return false;
}

export function useFitShortcutKeys({
  enabled,
  onFitPage,
  onFitWidth,
  onFitHeight,
}: {
  /** The flag is on and this viewer is the one on screen. */
  enabled: boolean;
  onFitPage: () => void;
  onFitWidth: () => void;
  onFitHeight: () => void;
}) {
  const handlersRef = useRef({ onFitPage, onFitWidth, onFitHeight });
  useEffect(() => {
    handlersRef.current = { onFitPage, onFitWidth, onFitHeight };
  }, [onFitPage, onFitWidth, onFitHeight]);

  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const fit = fitShortcutFor(event);
      if (!fit) return;
      if (isTyping(event.target) || modalOpen()) return;
      event.preventDefault();
      const handlers = handlersRef.current;
      if (fit === "fit-page") handlers.onFitPage();
      else if (fit === "fit-width") handlers.onFitWidth();
      else handlers.onFitHeight();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled]);
}
