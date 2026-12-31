// Walkthru's types for Survey's hatchLines.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
type Pattern = "diagonal" | "back-diagonal" | "crosshatch" | "horizontal" | "vertical" | "grid";
export const HATCH_ANGLES: Readonly<Record<Pattern, readonly number[]>>;
export const HATCH_MAX_LINES: number;
export function hatchLines(
  outline: ReadonlyArray<{ x: number; y: number }>,
  angles: readonly number[],
  options?: { turn?: number; spacing?: number; border?: number; line?: number; solid?: boolean },
): Array<{ x1: number; y1: number; x2: number; y2: number }>;
export function hatchIconLines(pattern: Pattern): string[];
