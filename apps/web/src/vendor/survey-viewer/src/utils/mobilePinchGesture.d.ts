export function resolvePinchCommitCursor(gesture: {
  currentCursorX?: number;
  currentCursorY?: number;
  originCursorX?: number;
  originCursorY?: number;
} | null | undefined): { x: number | undefined; y: number | undefined };
export function resolvePinchEndTransition(
  mode: string | null | undefined,
  remainingTouchCount: number,
): { commit: boolean; nextMode: string | null };
