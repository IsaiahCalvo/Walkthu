// Walkthru's types for Survey's lineStyleOptions.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
/** The dash runs a line style is stored with, in points, or null for a solid or cloud line. */
export function dashForLineStyle(style: string | undefined): number[] | null;
/** One of the styles' own runs, grown for a line this many points wide. Null for no dash. */
export function growDash(dash: readonly number[] | null | undefined, strokeWidth: number): number[] | null;
/** How many times bigger a dash is drawn on a line this many points wide than on a 2 pt one. */
export function dashGrowth(strokeWidth: number): number;
/** The line style a stored dash run is, as Survey reads it back. */
export function lineStyleForDash(dash: readonly number[] | null | undefined, strokeWidth?: number): string;
