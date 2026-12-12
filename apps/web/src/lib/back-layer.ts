"use client";

import { useEffect, useRef } from "react";

/**
 * The back gesture (and Android's back button) closes the top open sheet or
 * menu first, as in Survey (src/utils/backNavigation.js, useBackLayer).
 *
 * While any layer is open, the page owns one extra history entry at the same
 * address. Back pops it: the top layer closes, and if more stay open the
 * entry is put back, so the next back closes the next one. When the last
 * layer closes some other way (its close button, a tap outside) the entry is
 * taken off again quietly, so the next back leaves the page as it always did.
 * The entry never changes the address, so the router and the tabs never hear
 * about these backs: the one listener here takes them first.
 */

const MARK = "walkthruBackLayer";
type Layer = { close: () => void };
const layers: Layer[] = [];
let quietBacks = 0;
let takeOffTimer: ReturnType<typeof setTimeout> | null = null;
let installedOn: Window | null = null;

function hasMark(win: Window): boolean {
  const state = win.history.state as Record<string, unknown> | null;
  return Boolean(state && state[MARK]);
}

function pushMark(win: Window) {
  const state = (win.history.state as Record<string, unknown> | null) ?? {};
  win.history.pushState({ ...state, [MARK]: true }, "");
}

function onPopState(event: PopStateEvent) {
  const win = event.currentTarget as Window;
  if (quietBacks > 0) {
    // Our own back, taking a closed layer's entry off.
    quietBacks -= 1;
    event.stopImmediatePropagation();
    return;
  }
  if (hasMark(win) || layers.length === 0) return;
  // The user's back popped our entry: it closes the top layer, and nothing
  // else hears it (the address is the same).
  event.stopImmediatePropagation();
  const top = layers.pop()!;
  top.close();
  sync(win);
}

function install(win: Window) {
  if (installedOn === win) return;
  installedOn = win;
  win.addEventListener("popstate", onPopState, true);
}

function sync(win: Window) {
  if (!win.history?.pushState) return;
  if (layers.length > 0) {
    if (takeOffTimer) {
      clearTimeout(takeOffTimer);
      takeOffTimer = null;
    }
    if (!hasMark(win) && quietBacks === 0) pushMark(win);
    return;
  }
  if (!hasMark(win) || takeOffTimer) return;
  // A moment later, not at once: a sheet that hands over to another keeps
  // the entry instead of backing off and pushing again.
  takeOffTimer = setTimeout(() => {
    takeOffTimer = null;
    if (layers.length === 0 && hasMark(win)) {
      quietBacks += 1;
      win.history.back();
    }
  }, 120);
}

/** Register an open layer; returns its removal. */
export function pushBackLayer(close: () => void, win: Window | undefined = typeof window === "undefined" ? undefined : window): () => void {
  if (!win?.history?.pushState) return () => {};
  install(win);
  const entry: Layer = { close };
  layers.push(entry);
  sync(win);
  return () => {
    const index = layers.indexOf(entry);
    if (index === -1) return;
    layers.splice(index, 1);
    sync(win);
  };
}

/** While `open`, the back gesture closes this layer by calling `close`. */
export function useBackLayer(open: boolean, close: () => void) {
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  }, [close]);
  useEffect(() => {
    if (!open) return undefined;
    return pushBackLayer(() => closeRef.current());
  }, [open]);
}

/** How many layers are open (tests). */
export function backLayerCount(): number {
  return layers.length;
}

/** For tests. */
export function resetBackLayersForTests() {
  layers.length = 0;
  quietBacks = 0;
  if (takeOffTimer) clearTimeout(takeOffTimer);
  takeOffTimer = null;
  installedOn?.removeEventListener("popstate", onPopState, true);
  installedOn = null;
}
