"use client";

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

/** The page is going away. First, so what this saves goes with the last sends. */
export function finishTypingOnLeave(win: Window = window) {
  const leave = () => finishTyping();
  win.addEventListener("pagehide", leave, true);
  return () => win.removeEventListener("pagehide", leave, true);
}
