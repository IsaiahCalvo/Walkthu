// Walkthru's types for Survey's annotationPreferences.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
export const SNAP_ANGLE_CHOICES: readonly number[];
/** The drawing's own lines pull drawn points, unless switched off on this device. */
export function readSnapContent(): boolean;
export function writeSnapContent(on: boolean): boolean;
/** Shift's step, in degrees. */
export function readSnapAngle(): number;
export function writeSnapAngle(degrees: number): number;
