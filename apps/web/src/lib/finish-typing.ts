"use client";

import { flushSync } from "react-dom";

/**
 * What is being typed is saved when its box loses the focus. Back, Forward and
 * a key that changes tabs put a walkthrough behind with no press, and a reload
 * or a closed window takes the page away: the browser then drops the focus
 * without a word, and the text box half typed on the plan was lost (KAL-1048).
 * So the focus is taken away here, as a press outside would, while the
 * walkthrough is still the one in front: one behind takes no changes.
 */
export function finishTyping() {
  const field = typeof document === "undefined" ? null : document.activeElement;
  if (!field || !(field instanceof HTMLElement)) return;
  if (!field.matches("input, textarea, [contenteditable]") && !field.isContentEditable) return;
  field.blur();
}

/** The open drawing is about to go behind: a line half drawn on it ends here. */
export const FINISH_DRAFTS_EVENT = "walkthru:finish-drafts";

/**
 * Another tab, or Home, is about to come to the front. The one behind stays
 * mounted, so a line half drawn on it was in no save until the person came
 * back, and a phone that ended the app meanwhile took it (as Survey's
 * FINISH_DRAFTS_EVENT).
 */
export function finishBeforeLeavingTab() {
  finishTyping();
  if (typeof window !== "undefined") window.dispatchEvent(new Event(FINISH_DRAFTS_EVENT));
}

/**
 * The page is going away. First, so what this saves goes with the last sends.
 * As Survey's finishTypingOnLeave.js: Safari keeps nothing written as late as
 * pagehide when a window closes, so beforeunload counts too, and a phone ends
 * an app in the background with no word, so there going behind does.
 */
export function finishTypingOnLeave(win: Window = window) {
  const leave = () => flushSync(finishTyping);
  const asked = () => {
    const field = win.document.activeElement;
    leave();
    // The person may answer "Stay" to the browser's question: type on.
    win.setTimeout(() => {
      if (field instanceof HTMLElement && field.isConnected && win.document.activeElement === win.document.body) {
        field.focus({ preventScroll: true });
      }
    }, 0);
  };
  const behind = () => {
    if (win.document.visibilityState !== "hidden") return;
    if (win.matchMedia?.("(pointer: coarse), (hover: none)")?.matches) leave();
  };
  win.addEventListener("beforeunload", asked, true);
  win.addEventListener("pagehide", leave, true);
  win.addEventListener("visibilitychange", behind, true);
  return () => {
    win.removeEventListener("beforeunload", asked, true);
    win.removeEventListener("pagehide", leave, true);
    win.removeEventListener("visibilitychange", behind, true);
  };
}
