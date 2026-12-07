// Pure-fn module. Pointer samples for freehand ink, as Survey takes them
// (SVGAnnotationLayer appendCoalescedPagePoints): every coalesced sample of a
// pointermove, not one per animation frame, so a quick curve keeps its shape
// instead of turning into straight runs between frame-spaced corners. A sample
// closer than MIN_SAMPLE_DISTANCE_PX to the last kept point is dropped, the
// same 0.2 page-px dedupe Survey uses.

import type { LivePenSample } from "@/lib/markup-geometry/pen-types";
import type { StrokePoint } from "./stroke-path";

export const MIN_SAMPLE_DISTANCE_PX = 0.2;

export type PointerSample = {
  clientX: number;
  clientY: number;
  timeStamp: number;
  pressure: number;
  pointerType: string;
  tiltX?: number;
  tiltY?: number;
};

type CoalescedSource = PointerSample & {
  getCoalescedEvents?: () => ReadonlyArray<PointerSample>;
};

/** The coalesced samples of one pointermove, or the event itself. */
export function pointerSamples(event: CoalescedSource): ReadonlyArray<PointerSample> {
  let coalesced: ReadonlyArray<PointerSample> = [];
  try {
    coalesced = event.getCoalescedEvents?.() ?? [];
  } catch {
    coalesced = [];
  }
  return coalesced.length > 0 ? coalesced : [event];
}

export function livePenSample(sample: PointerSample): LivePenSample {
  return {
    t: Number.isFinite(sample.timeStamp) && sample.timeStamp > 0 ? sample.timeStamp : performance.now(),
    p: sample.pressure,
    k: sample.pointerType,
    ...(sample.pointerType === "pen" && sample.tiltX !== undefined && sample.tiltY !== undefined
      ? { tilt: Math.min(90, Math.hypot(sample.tiltX, sample.tiltY)) }
      : {}),
  };
}

export function sampleStrokePoints(
  samples: ReadonlyArray<PointerSample>,
  toPercent: (clientX: number, clientY: number) => StrokePoint | null,
  previous: StrokePoint | undefined,
  pageWidth: number,
  pageHeight: number,
  withPenSamples: boolean,
): { points: StrokePoint[]; penSamples: LivePenSample[] } {
  const points: StrokePoint[] = [];
  const penSamples: LivePenSample[] = [];
  let last = previous;
  for (const sample of samples) {
    const point = toPercent(sample.clientX, sample.clientY);
    if (!point) continue;
    if (last && pageWidth > 0 && pageHeight > 0) {
      const dx = (point.xPct - last.xPct) * pageWidth;
      const dy = (point.yPct - last.yPct) * pageHeight;
      if (Math.hypot(dx, dy) < MIN_SAMPLE_DISTANCE_PX) continue;
    }
    points.push(point);
    if (withPenSamples) penSamples.push(livePenSample(sample));
    last = point;
  }
  return { points, penSamples };
}

export const COMPACT_DISTANCE_PX = 0.35;
export const MAX_STROKE_POINTS = 10_000;

/**
 * Indexes of the points to keep when a stroke is saved, as Survey's
 * compactPoints does: drop a point closer than COMPACT_DISTANCE_PX to the last
 * kept one, always keep the first and the last, and thin evenly if the stroke
 * would still pass the save limit.
 */
export function compactStrokeIndexes(
  points: ReadonlyArray<StrokePoint>,
  pageWidth: number,
  pageHeight: number,
): number[] {
  if (points.length <= 2 || pageWidth <= 0 || pageHeight <= 0) {
    return points.map((_, i) => i);
  }
  const kept: number[] = [0];
  let last = points[0]!;
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i]!;
    const d = Math.hypot((p.xPct - last.xPct) * pageWidth, (p.yPct - last.yPct) * pageHeight);
    if (d < COMPACT_DISTANCE_PX) continue;
    kept.push(i);
    last = p;
  }
  kept.push(points.length - 1);
  if (kept.length <= MAX_STROKE_POINTS) return kept;
  const step = (kept.length - 1) / (MAX_STROKE_POINTS - 1);
  const thinned: number[] = [];
  for (let k = 0; k < MAX_STROKE_POINTS; k++) thinned.push(kept[Math.round(k * step)]!);
  return thinned;
}

export function compactLiveStroke<
  T extends { points: StrokePoint[]; penSamples?: LivePenSample[] },
>(stroke: T, pageWidth: number, pageHeight: number): T {
  const keep = compactStrokeIndexes(stroke.points, pageWidth, pageHeight);
  if (keep.length === stroke.points.length) return stroke;
  return {
    ...stroke,
    points: keep.map((i) => stroke.points[i]!),
    ...(stroke.penSamples ? { penSamples: keep.map((i) => stroke.penSamples![i] ?? {}) } : {}),
  };
}
