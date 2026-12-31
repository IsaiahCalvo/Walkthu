"use client";

import { useEffect, useRef } from "react";
import { commitTypingIn } from "@/components/phone-sheet/sheet-motion";
import { closeTopBackLayer } from "@/vendor/survey-viewer/src/utils/backNavigation.js";
import { closeTopLightPopover } from "./dismiss-rules";
import { usePhoneLayout } from "./phone-layout";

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
 *
 * Each pushed entry carries its own token, so an entry left behind (a reload
 * while a sheet was open, a navigation that left the entry under a new page)
 * is never taken for the live one: it is cleared (replaceState) when it is
 * met with no layer open.
 */

const MARK = "walkthruBackLayer";
type Layer = { close: () => void };
const layers: Layer[] = [];
let quietBacks = 0;
let takeOffTimer: ReturnType<typeof setTimeout> | null = null;
let installedOn: Window | null = null;
/** The token on the one entry this page pushed and still owns, if any. */
let liveToken: string | null = null;
let tokenCount = 0;
/** True while pushMark itself pushes (not a navigation). */
let pushingOwn = false;
let nativePush: { history: History; native: History["pushState"] } | null = null;

function stateOf(win: Window): Record<string, unknown> | null {
  // A page being torn down (or a test's window after it closes) has no
  // history to read; nothing is marked there.
  const state = win.history?.state as unknown;
  return state && typeof state === "object" ? (state as Record<string, unknown>) : null;
}

/** Is the current entry the live one this page pushed? */
function hasMark(win: Window): boolean {
  return liveToken !== null && stateOf(win)?.[MARK] === liveToken;
}

/** A mark left from before (another load, another token). */
function hasStaleMark(win: Window): boolean {
  const mark = stateOf(win)?.[MARK];
  return Boolean(mark) && mark !== liveToken;
}

function clearStaleMark(win: Window) {
  const state = stateOf(win);
  if (!state || !(MARK in state)) return;
  const rest = { ...state };
  delete rest[MARK];
  try {
    win.history.replaceState(rest, "");
  } catch {
    // A sandboxed frame may refuse; the entry stays and does no harm.
  }
}

function pushMark(win: Window) {
  const state = stateOf(win) ?? {};
  tokenCount += 1;
  liveToken = `${Date.now().toString(36)}-${tokenCount}`;
  try {
    pushingOwn = true;
    win.history.pushState({ ...state, [MARK]: liveToken }, "");
  } catch {
    // Safari throttles pushState (too many calls in a short time) and a
    // sandboxed frame may refuse it: then there is no entry, and back does
    // what it always did. Never throw inside a React effect for this.
    liveToken = null;
  } finally {
    pushingOwn = false;
  }
}

/**
 * A navigation while our entry is on top (a layer's close that goes to
 * another page, or a link pressed while a sheet is open) would leave our
 * entry under the new page, a copy of the page before it: leaving the new
 * page would then take two backs. Our entry only repeats the one under it,
 * so the new page takes its place instead, and a layer still open gets a
 * fresh entry on top of the new page.
 */
function takeOverPush(win: Window) {
  const history = win.history;
  const native = history.pushState;
  nativePush = { history, native };
  history.pushState = function pushState(this: History, ...args: Parameters<History["pushState"]>) {
    if (pushingOwn || !hasMark(win)) return native.apply(this, args);
    liveToken = null;
    history.replaceState(...args);
    if (layers.length > 0) pushMark(win);
  };
}

type HistoryPlace = { index: number };
type NavigationLike = EventTarget & { currentEntry?: HistoryPlace | null };
const navigationOf = (win: Window) => (win as Window & { navigation?: NavigationLike }).navigation;

/** Where the page stood in its history before its last step. */
let cameFrom: number | null = null;
function onEntryChange(event: Event) {
  cameFrom = (event as Event & { from?: HistoryPlace }).from?.index ?? null;
}

/** Was it the Forward button? Where a browser can't tell, it counts as Back. */
function wentForward(win: Window): boolean {
  const now = navigationOf(win)?.currentEntry?.index;
  return now !== undefined && cameFrom !== null && now > cameFrom;
}

function onPopState(event: PopStateEvent) {
  const win = event.currentTarget as Window;
  if (quietBacks > 0) {
    // Our own back, taking a closed layer's entry off.
    quietBacks -= 1;
    event.stopImmediatePropagation();
    return;
  }
  if (hasMark(win)) return;
  if (layers.length === 0) {
    // A menu or card on a computer writes no history, nor do Survey's own.
    // Back closes it all the same, and the page it would have left is stepped
    // back onto, unheard.
    if (!wentForward(win) && (closeTopBackLayer(win.document) || closeTopLightPopover())) {
      event.stopImmediatePropagation();
      quietBacks += 1;
      win.history.forward();
      return;
    }
    // Landed on an entry left from before: clear it, so it is never taken
    // for a live one. The router hears this back as it always did.
    if (hasStaleMark(win)) clearStaleMark(win);
    return;
  }
  // The user's back popped our entry: it asks the top layer to close, and
  // nothing else hears it (the address is the same). As Survey's
  // closeTopBackLayer: the layer is NOT dropped here. It leaves the list in
  // its own cleanup once it has really closed; a close that refuses (a dialog
  // that is uploading or saving) keeps it, and the entry is put back, so the
  // next back asks it again instead of leaving the page under it.
  event.stopImmediatePropagation();
  liveToken = null;
  if (hasStaleMark(win)) clearStaleMark(win);
  const top = layers[layers.length - 1];
  // Back takes no focus from a field, so one that saves when you leave it (a
  // Node's Location) lost its words with the card it stood on.
  commitTypingIn(win.document.body);
  top.close();
  sync(win);
}

function install(win: Window) {
  if (installedOn === win) return;
  installedOn = win;
  win.addEventListener("popstate", onPopState, true);
  navigationOf(win)?.addEventListener?.("currententrychange", onEntryChange);
  takeOverPush(win);
  // A reload while a sheet was open leaves its entry marked; nothing is open
  // now, so it is just a page entry again.
  if (layers.length === 0 && hasStaleMark(win)) clearStaleMark(win);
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
  if (!hasMark(win)) {
    // The page moved on (a navigation pushed or replaced the entry): the old
    // entry is no longer ours to take off.
    if (!takeOffTimer) liveToken = null;
    return;
  }
  if (takeOffTimer) return;
  // A moment later, not at once: a sheet that hands over to another keeps
  // the entry instead of backing off and pushing again.
  takeOffTimer = setTimeout(() => {
    takeOffTimer = null;
    if (layers.length === 0 && hasMark(win)) {
      liveToken = null;
      quietBacks += 1;
      win.history?.back();
    } else if (layers.length === 0) {
      liveToken = null;
    }
  }, 120);
}

/** Hear Back from the start, so it closes a menu before any layer has opened. */
export function hearBack(win: Window | undefined = typeof window === "undefined" ? undefined : window) {
  if (win?.history?.pushState) install(win);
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

/**
 * A layer for a phone flyout only (a menu, a card, a popover). On a computer
 * a menu writes no history, so a right-click or an open menu never leaves an
 * entry behind for a later Back to spend doing nothing: there Back closes it
 * through the list of open popovers instead (onPopState).
 */
export function usePhoneBackLayer(open: boolean, close: () => void) {
  const phone = usePhoneLayout();
  useBackLayer(phone && open, close);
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
  liveToken = null;
  installedOn?.removeEventListener("popstate", onPopState, true);
  if (installedOn) navigationOf(installedOn)?.removeEventListener?.("currententrychange", onEntryChange);
  cameFrom = null;
  installedOn = null;
  if (nativePush) nativePush.history.pushState = nativePush.native;
  nativePush = null;
}
