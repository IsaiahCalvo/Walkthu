// Walkthru's types for Survey's focusRingSource.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
type FocusKey = Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey">;

export const LATE_FOCUS_MS: number;
export function focusSourceFromKey(event: FocusKey | null | undefined): "keyboard" | "maybe-keyboard" | null;
/** Starts listening once; later calls do nothing. */
export function installFocusRingSource(win?: Window): void;
export function resetFocusRingSourceForTests(): void;
