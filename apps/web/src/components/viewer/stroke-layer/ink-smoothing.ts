// Freehand ink (pen, highlighter) as a curve through the finger's samples,
// the way Drawboard's phone app draws it. The curve itself is Survey's own
// code (vendor/survey-viewer/src/utils/inkSmoothing.js, copied as-is from Survey's
// src/utils/inkSmoothing.js), so both apps draw the same line: change it in
// Survey, then copy it here again. This file only turns Walkthru's
// page-percent points into pixels and back.
//
// The live stroke and the saved stroke use the same call, so a stroke does not
// change shape when the finger lifts.

import type { StrokePoint } from "./stroke-path";
import { smoothInkCenterline } from "@/vendor/survey-viewer/src/utils/inkSmoothing";

type XY = { x: number; y: number };

/** The smoothed line in pixels. Every input point is kept, in order. */
export function smoothInkPixels(input: ReadonlyArray<XY>): XY[] {
  return smoothInkCenterline(input);
}

/** The same curve for page-percent points, given the page's size in pixels. */
export function smoothInkPoints(
  points: ReadonlyArray<StrokePoint>,
  pageWidth: number,
  pageHeight: number,
): StrokePoint[] {
  if (points.length < 3 || !(pageWidth > 0) || !(pageHeight > 0)) return points.slice();
  // A curve between two samples on the page edge can bulge a hair past it;
  // saved points must stay on the page.
  const unit = (n: number) => Math.min(1, Math.max(0, n));
  return smoothInkPixels(points.map((p) => ({ x: p.xPct * pageWidth, y: p.yPct * pageHeight }))).map((p) => ({
    xPct: unit(p.x / pageWidth),
    yPct: unit(p.y / pageHeight),
  }));
}

/** A finished basic pen or highlighter stroke, saved as the curve it drew. */
export function smoothLiveStroke<T extends { points: StrokePoint[]; penSamples?: unknown }>(
  stroke: T,
  pageWidth: number,
  pageHeight: number,
): T {
  if (stroke.points.length < 3) return stroke;
  const { penSamples: _dropped, ...rest } = stroke;
  return { ...(rest as T), points: smoothInkPoints(stroke.points, pageWidth, pageHeight) };
}
