"use client";

import { useEffect, useState } from "react";
import { isWebFeatureOn } from "@/lib/release-channel";
import { DARK_PAGES_EVENT as DARK_PAGES_SHOWN_EVENT } from "@/vendor/survey-look/darkPages.js";
import "./dark-pages.css";

// Dark pages (Nightly, flag "dark-pages"), as in Survey: the drawing itself
// shows light on dark. Only the page pictures are inverted (globals.css);
// nodes, annotations and every overlay keep their real colours, but for black
// marks, which show in soft white on screen (dark-pages.css).

const STORAGE_KEY = "walkthrough.darkPages";
const DARK_PAGES_EVENT = "walkthrough:dark-pages";

export function loadDarkPages(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function applyDarkPages(on: boolean) {
  if (typeof document === "undefined") return;
  if (on) document.documentElement.dataset.darkPages = "on";
  else delete document.documentElement.dataset.darkPages;
  window.dispatchEvent(new Event(DARK_PAGES_SHOWN_EVENT));
}

export function setDarkPages(on: boolean): boolean {
  try {
    window.localStorage.setItem(STORAGE_KEY, on ? "1" : "0");
  } catch {
    // Blocked storage: the switch still works until the page reloads.
  }
  window.dispatchEvent(new CustomEvent(DARK_PAGES_EVENT, { detail: on }));
  return on;
}

/** [flag on, dark pages on, toggle]. Both start false so the server and the
 * first browser render match; the flag and the saved choice load after. */
export function useDarkPages(): [boolean, boolean, () => void] {
  const [enabled, setEnabled] = useState(false);
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!isWebFeatureOn("dark-pages")) return;
    queueMicrotask(() => {
      setEnabled(true);
      setOn(loadDarkPages());
    });
    const onEvent = (event: Event) => setOn(Boolean((event as CustomEvent).detail));
    window.addEventListener(DARK_PAGES_EVENT, onEvent);
    return () => window.removeEventListener(DARK_PAGES_EVENT, onEvent);
  }, []);
  useEffect(() => {
    applyDarkPages(enabled && on);
  }, [enabled, on]);
  return [enabled, enabled && on, () => setOn(setDarkPages(!on))];
}
