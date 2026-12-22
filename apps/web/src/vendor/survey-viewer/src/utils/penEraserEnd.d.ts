// Walkthru's types for Survey's penEraserEnd.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
type PenEvent = { pointerType?: string; button?: number; buttons?: number };
export function isPenEraserEnd(event: PenEvent | null | undefined): boolean;
export function isEraserPress(event: PenEvent | null | undefined): boolean;
export function penFlipStep<T extends string>(args: {
  event: PenEvent | null | undefined;
  activeTool: T;
  flippedFrom: T | null;
}): { tool: T | "eraser"; flippedFrom: T | null } | null;
export function copyPointerDown(event: PointerEvent, View?: typeof PointerEvent): PointerEvent;
