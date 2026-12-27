// Walkthru's types for the part of Survey's keyboardViewport.js it uses (copied byte for byte by scripts/sync-survey-viewer.mjs).
export function isKeyboardEditable(el: unknown): boolean;
export function installFocusWithoutPan(
  win: Window,
  options?: { desktop?: boolean; takeOverFocus?: boolean },
): { dispose(): void };
export function isAppleTouchWebKit(win: Window): boolean;
export function startKeyboardClock(phase: "show" | "hide", from: number, to: number, now: number): void;
export function keyboardClockValue(now: number): number | null;
