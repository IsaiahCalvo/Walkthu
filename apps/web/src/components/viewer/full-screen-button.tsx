"use client";

import { useEffect, useState } from "react";
import { modalOpen } from "./fit-shortcut-keys";
import { useViewerActiveState } from "./viewer-active-state";
import { shouldIgnoreViewerHotkeyTarget } from "./viewer-hotkeys";
import { RAIL_BUTTON } from "./zoom-control-primitives";

// Survey's Full screen (its utils/focusMode.js): hides the browser's and the
// system's bars and keeps the app's own. The rail button and
// Ctrl/⌘ + Shift + F turn it on and off; Escape leaves it too.

/** Ctrl/⌘ + Shift + F, by key code so every keyboard has it. */
export function isFullScreenKey(event: KeyboardEvent): boolean {
  if (event.altKey || !event.shiftKey || !(event.metaKey || event.ctrlKey)) return false;
  return event.code === "KeyF" || event.key.toLowerCase() === "f";
}

function toggleFullScreen() {
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  // Refused where the page is not allowed it (inside a frame, by a policy).
  else void document.documentElement.requestFullscreen({ navigationUI: "hide" }).catch(() => {});
}

export function FullScreenButton() {
  const viewer = useViewerActiveState();
  const onScreen = viewer.walkthroughId === null || viewer.isActive;
  // Off until mounted, so the server's markup and the first paint match.
  const [can, setCan] = useState(false);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const read = () => setOn(Boolean(document.fullscreenElement));
    queueMicrotask(() => {
      setCan(typeof document.documentElement.requestFullscreen === "function");
      read();
    });
    document.addEventListener("fullscreenchange", read);
    return () => document.removeEventListener("fullscreenchange", read);
  }, []);
  useEffect(() => {
    if (!can || !onScreen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isFullScreenKey(event) || shouldIgnoreViewerHotkeyTarget(event.target) || modalOpen()) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) toggleFullScreen();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [can, onScreen]);
  if (!can) return null;
  const label = on ? "Exit full screen" : "Full screen";
  return (
    <button
      type="button"
      className={RAIL_BUTTON}
      aria-label={label}
      aria-pressed={on}
      data-tip={label}
      data-tip-side="left"
      onClick={toggleFullScreen}
    >
      {/* Survey's focusMode and focusModeExit icons. */}
      <svg viewBox="0 0 24 24" aria-hidden="true" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d={on ? "M9 4V9H4M20 9H15V4M15 20V15H20M4 15H9V20" : "M4 9V4H9M15 4H20V9M20 15V20H15M9 20H4V15"} />
      </svg>
    </button>
  );
}
