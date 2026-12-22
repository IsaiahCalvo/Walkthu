"use client";

import { useSyncExternalStore } from "react";

/*
 * Survey's "hold Command / Control to move" key (src/utils/moveModifier.js,
 * w58): with marks picked, holding Command on a Mac or Control elsewhere
 * hides the resize grabbers (the rotate grabber stays), so a tiny mark seen
 * zoomed out can be grabbed by its body. Off a Mac, Control with Alt is
 * AltGr and does not count. The key state clears on blur and when the tab
 * hides (Cmd+Tab never delivers the key-up), and every pointer move re-reads
 * it from the event, so a missed key-up heals at once.
 */

export function isMacLikePlatform(
  nav: (Navigator & { userAgentData?: { platform?: string } }) | null =
    typeof navigator !== "undefined" ? navigator : null,
): boolean {
  if (!nav) return false;
  const platform = String(nav.userAgentData?.platform || nav.platform || nav.userAgent || "");
  return /mac|iphone|ipad|ipod/i.test(platform);
}

type ModifierEvent = { metaKey?: boolean; ctrlKey?: boolean; altKey?: boolean };

export function isMoveModifierEvent(event: ModifierEvent | null, mac = isMacLikePlatform()): boolean {
  if (!event) return false;
  return mac ? event.metaKey === true : event.ctrlKey === true && event.altKey !== true;
}

let held = false;
const subscribers = new Set<() => void>();
let detach: (() => void) | null = null;

function setHeld(next: boolean) {
  if (next === held) return;
  held = next;
  for (const notify of Array.from(subscribers)) notify();
}

function attach(): () => void {
  if (typeof window === "undefined") return () => {};
  const mac = isMacLikePlatform();
  const fromEvent = (event: Event) => setHeld(isMoveModifierEvent(event as ModifierEvent, mac));
  const clear = () => setHeld(false);
  const onVisibility = () => {
    if (document.visibilityState === "hidden") setHeld(false);
  };
  const passiveCapture = { capture: true, passive: true } as const;
  window.addEventListener("keydown", fromEvent, true);
  window.addEventListener("keyup", fromEvent, true);
  window.addEventListener("pointerdown", fromEvent, passiveCapture);
  window.addEventListener("pointermove", fromEvent, passiveCapture);
  window.addEventListener("blur", clear);
  window.addEventListener("pagehide", clear);
  document.addEventListener("visibilitychange", onVisibility);
  return () => {
    window.removeEventListener("keydown", fromEvent, true);
    window.removeEventListener("keyup", fromEvent, true);
    window.removeEventListener("pointerdown", fromEvent, passiveCapture);
    window.removeEventListener("pointermove", fromEvent, passiveCapture);
    window.removeEventListener("blur", clear);
    window.removeEventListener("pagehide", clear);
    document.removeEventListener("visibilitychange", onVisibility);
    setHeld(false);
  };
}

function subscribe(callback: () => void) {
  subscribers.add(callback);
  if (!detach) detach = attach();
  return () => {
    subscribers.delete(callback);
    if (subscribers.size === 0 && detach) {
      const off = detach;
      detach = null;
      off();
    }
  };
}

const getHeld = () => held;
const alwaysFalse = () => false;
const noSubscribe = () => () => {};

/**
 * Is the move key held now? With `enabled` false (nothing picked, or the
 * flag off) it reads a constant and adds no window listeners, so Cmd+Z or
 * Ctrl+wheel never re-renders a page with nothing picked.
 */
export function useMoveModifierHeld(enabled: boolean): boolean {
  return useSyncExternalStore(
    enabled ? subscribe : noSubscribe,
    enabled ? getHeld : alwaysFalse,
    alwaysFalse,
  );
}

/**
 * Survey's ctrl-lasso (lassoSelection.js isCtrlLassoPress; Drawboard's
 * "Ctrl+Click: Lasso Select"): under Box Select, a mouse drag started on bare
 * page with Command (Mac) or Control held draws a lasso for that one drag.
 */
export function isCtrlLassoPress(
  event: ModifierEvent & { pointerType?: string; button?: number },
  selectMode: string,
  mac = isMacLikePlatform(),
): boolean {
  if (selectMode !== "rectangle") return false;
  if ((event.pointerType || "mouse") !== "mouse") return false;
  if (event.button != null && event.button !== 0) return false;
  return isMoveModifierEvent(event, mac);
}
