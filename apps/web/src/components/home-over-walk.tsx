"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

// Settings belongs to Home, which stays mounted behind an open walk. Asked for
// from the walk's account menu it opens over the walk, as Survey's does
// (KAL-1001), so closing it leaves you where you were.

/** Settings, or Settings on its Connected services page (a row of its own in the menu). */
export type HomeWindow = "settings" | "services";

/** What the walk's account menu asks for, as Home's own address has it. */
export const SETTINGS_QUERY = "section=settings";
export const SERVICES_QUERY = "section=settings&tab=connected-services";

const ASK = "walkthru:home-window";

/** The window an account menu's address asks for, if it is one of these. */
export function homeWindowOf(query: string): HomeWindow | null {
  if (query === SETTINGS_QUERY) return "settings";
  return query === SERVICES_QUERY ? "services" : null;
}

/** Asks Home to open it here. False when no Home is there. */
export function openHomeWindow(which: HomeWindow): boolean {
  return !window.dispatchEvent(new CustomEvent<HomeWindow>(ASK, { detail: which, cancelable: true }));
}

/** Home's side: opens what was asked for. */
export function useHomeWindowAsked(open: (which: HomeWindow) => void) {
  const latest = useRef(open);
  useEffect(() => {
    latest.current = open;
  });
  useEffect(() => {
    const onAsk = (event: Event) => {
      event.preventDefault();
      latest.current((event as CustomEvent<HomeWindow>).detail);
    };
    window.addEventListener(ASK, onAsk);
    return () => window.removeEventListener(ASK, onAsk);
  }, []);
}

/** Home is hidden behind the walk, so its window is drawn outside it. */
export function OverWalk({ on, children }: { on: boolean; children: ReactNode }) {
  if (!on) return children;
  return createPortal(<div className="viewer-editorial" style={{ display: "contents" }}>{children}</div>, document.body);
}
