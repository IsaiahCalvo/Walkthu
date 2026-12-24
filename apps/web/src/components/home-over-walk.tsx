"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

// Settings and Connected Storage belong to Home, which stays mounted behind an
// open walk. Asked for from the walk's account menu they open over the walk, as
// Survey's do (KAL-1001), so closing one leaves you where you were.

export type HomeWindow = "settings" | "storage";

const ASK = "walkthru:home-window";

/** The window an account menu's address asks for, if it is one of these. */
export function homeWindowOf(query: string): HomeWindow | null {
  if (query === "section=settings") return "settings";
  return query === "storage=1" ? "storage" : null;
}

/** Asks Home to open one of its windows here. False when no Home is there. */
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
