// Walkthru's types for Survey's annotationPreferences.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
export const SNAP_ANGLE_CHOICES: readonly number[];
/** The drawing's own lines pull drawn points, unless switched off on this device. */
export function readSnapContent(): boolean;
export function writeSnapContent(on: boolean): boolean;
/** Shift's step, in degrees. */
export function readSnapAngle(): number;
export function writeSnapAngle(degrees: number): number;
/** Where Set page scale and a new blank document start (KAL-1001). */
export type Units = "imperial" | "metric";
export function readUnits(): Units;
export function writeUnits(units: Units): Units;
/** A new text box is drawn in around its words, unless switched off on this device. */
export function readTextboxAutoFit(): boolean;
export function writeTextboxAutoFit(on: boolean): boolean;
