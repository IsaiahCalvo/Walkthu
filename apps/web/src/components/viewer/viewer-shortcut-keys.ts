"use client";

import { useEffect, useRef } from "react";
import { modalOpen } from "./fit-shortcut-keys";
import { toggleFullScreen, canFullScreen } from "./full-screen";
import { retryWaitingChanges } from "./use-sync-status";
import { shouldIgnoreViewerHotkeyTarget } from "./viewer-hotkeys";

/** Window event that opens the left rail's Search text panel with the field ready. */
export const OPEN_SEARCH_TEXT_EVENT = "walkthrough:open-search-text";
export type OpenSearchTextDetail = { walkthroughId: string };

type Keys = Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">;

/** Survey's keys for the open file (PDFViewer.jsx, focusMode.js). */
export function viewerShortcutFor(event: Keys): "search" | "save" | "keep-zoom" | "full-screen" | null {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return null;
  const key = event.key.toLowerCase();
  if (event.shiftKey) return key === "f" || event.code === "KeyF" ? "full-screen" : null;
  if (key === "f") return "search";
  if (key === "s") return "save";
  return key === "m" ? "keep-zoom" : null;
}

/** Search text, Save, Keep this zoom and Full screen, for the viewer on screen. */
export function useViewerShortcutKeys({
  enabled,
  walkthroughId,
  onKeepZoom,
}: {
  enabled: boolean;
  walkthroughId: string;
  onKeepZoom: () => void;
}) {
  const keepZoom = useRef(onKeepZoom);
  useEffect(() => {
    keepZoom.current = onKeepZoom;
  }, [onKeepZoom]);
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const shortcut = viewerShortcutFor(event);
      if (!shortcut || event.defaultPrevented) return;
      if (shortcut === "save") {
        // Always caught, in a field too: the browser would ask to save the web
        // page. Work saves itself; this sends at once whatever still waits.
        event.preventDefault();
        if (!event.repeat) retryWaitingChanges();
        return;
      }
      if (modalOpen()) return;
      if (shortcut === "search") {
        // From a field too, as a browser's own find.
        event.preventDefault();
        window.dispatchEvent(new CustomEvent<OpenSearchTextDetail>(OPEN_SEARCH_TEXT_EVENT, { detail: { walkthroughId } }));
        return;
      }
      if (shouldIgnoreViewerHotkeyTarget(event.target)) return;
      if (shortcut === "full-screen") {
        if (!canFullScreen()) return;
        event.preventDefault();
        if (!event.repeat) void toggleFullScreen();
        return;
      }
      event.preventDefault();
      keepZoom.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled, walkthroughId]);
}
