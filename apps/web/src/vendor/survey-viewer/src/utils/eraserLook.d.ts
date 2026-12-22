// Walkthru's types for Survey's eraserLook.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
export const ERASER_TRAIL_EDGE: string;
export const ERASER_TRAIL_OPACITY: number;
export const ERASER_TRAIL_EDGE_PX: number;
export const ERASER_HALO_COLOUR: string;
export const ERASER_HALO_OPACITY: number;
export const ERASER_HALO_EXTRA: number;
export const ERASER_HALO_FILLED: number;
export const ERASER_LOOK_CURSOR: string;
export type TrailPoint = { x: number; y: number };
export function smoothTrailPath(
  points: ReadonlyArray<Partial<TrailPoint> | null | undefined> | null | undefined,
): string;
export function trailWidths(pageRadius: number, displayScale: number): { outer: number; inner: number };
export function haloStrokeWidth(strokeWidth: unknown, stroked: boolean): number;
export function paintVisible(paint: string | null | undefined, opacity?: string | number | null): boolean;
export function buildEraserHalo(
  source: Element | null | undefined,
  overlay: Element | null | undefined,
  doc?: Document | null,
): SVGGElement | null;
export function outermostElements<T extends Element>(elements: Iterable<T> | null | undefined): T[];
