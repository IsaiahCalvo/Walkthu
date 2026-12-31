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

/**
 * The page is going away. First, so what this saves goes with the last sends.
 * A phone ends an app in the background with no word at all, so there going
 * behind counts as leaving (as Survey, KAL-1053). A computer keeps the page,
 * and keeps typing.
 */
export function finishTypingOnLeave(win: Window = window) {
  // At once: the text box on the plan hears the same event next, and must find
  // its words already saved.
  const leave = () => flushSync(finishTyping);
  const behind = () => {
    if (win.document.visibilityState !== "hidden") return;
    if (win.matchMedia?.("(pointer: coarse), (hover: none)")?.matches) leave();
  };
  win.addEventListener("pagehide", leave, true);
  // On window, first: the savers listen for this event on the document.
  win.addEventListener("visibilitychange", behind, true);
  return () => {
    win.removeEventListener("pagehide", leave, true);
    win.removeEventListener("visibilitychange", behind, true);
  };
}
