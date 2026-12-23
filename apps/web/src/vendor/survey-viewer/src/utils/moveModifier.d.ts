// Walkthru's types for Survey's moveModifier.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
export type ModifierEvent = { metaKey?: boolean; ctrlKey?: boolean; altKey?: boolean };
export function isMacLikePlatform(
  nav?: { platform?: string; userAgent?: string; userAgentData?: { platform?: string } } | null,
): boolean;
export function isMoveModifierEvent(event: ModifierEvent | null | undefined, mac?: boolean): boolean;
export function subscribeMoveModifier(callback: () => void): () => void;
export function getMoveModifierHeld(): boolean;
export function useMoveModifierHeld(enabled?: boolean): boolean;
export function isCopyDragEvent(
  event: (ModifierEvent & { pointerType?: string }) | null | undefined,
  mac?: boolean,
): boolean;
