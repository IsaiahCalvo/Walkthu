import { useEffect, useRef } from "react";
import { modalOpen } from "./fit-shortcut-keys";
import { retryWaitingChanges } from "./use-sync-status";
import { shouldIgnoreViewerHotkeyTarget } from "./viewer-hotkeys";

type KeyLike = Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">;

/** Ctrl/⌘ with one letter and nothing else held. */
export function isCommandKey(event: KeyLike, letter: string): boolean {
  return (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === letter;
}

/**
 * Survey's keys for the open file: Ctrl/⌘ + S sends what waits now, never the
 * browser's own "save page"; Ctrl/⌘ + M keeps this zoom (stops fitting).
 */
export function useDocumentKeys({ enabled, onKeepZoom }: { enabled: boolean; onKeepZoom: () => void }) {
  const keepZoom = useRef(onKeepZoom);
  useEffect(() => {
    keepZoom.current = onKeepZoom;
  }, [onKeepZoom]);
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (isCommandKey(event, "s")) {
        event.preventDefault();
        if (!event.repeat) retryWaitingChanges();
      } else if (isCommandKey(event, "m") && !shouldIgnoreViewerHotkeyTarget(event.target) && !modalOpen()) {
        event.preventDefault();
        keepZoom.current();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled]);
}
