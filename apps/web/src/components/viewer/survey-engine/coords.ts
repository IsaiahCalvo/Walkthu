// Page fractions (Walkthru's stored marks and Nodes: xPct, yPct of the
// upright page box) to and from the Survey page engine's page points.
//
// The engine lays a page out at 1 px per PDF point at 100% (Survey's scale),
// with the page's view turn already applied: a page turned 90° is as wide as
// the upright page is tall. Walkthru draws a page at 96 / 72 px per point
// (CSS px), so its upright box is 4/3 the engine's size at the same zoom.

export type QuarterTurn = 0 | 90 | 180 | 270;

/** Engine points per Walkthru CSS pixel at the same zoom (72 / 96). */
export const ENGINE_PT_PER_CSS_PX = 0.75;

export type PageFraction = { xPct: number; yPct: number };
export type PagePoint = { x: number; y: number };
/** The upright page in engine points (no view turn). */
export type UprightSize = { width: number; height: number };

export function normalizeQuarterTurn(value: unknown): QuarterTurn {
  const n = ((Math.round(Number(value) / 90) * 90) % 360 + 360) % 360;
  return (Number.isFinite(n) ? n : 0) as QuarterTurn;
}

/** The engine page's size once turned. */
export function turnedSize(upright: UprightSize, turn: QuarterTurn): UprightSize {
  return turn === 90 || turn === 270
    ? { width: upright.height, height: upright.width }
    : { ...upright };
}

/** A fraction of the upright page to a point on the engine's (turned) page. */
export function fractionToEnginePoint(
  fraction: PageFraction,
  upright: UprightSize,
  turn: QuarterTurn = 0,
): PagePoint {
  const { xPct: x, yPct: y } = fraction;
  const { width: w, height: h } = upright;
  switch (turn) {
    case 90:
      return { x: (1 - y) * h, y: x * w };
    case 180:
      return { x: (1 - x) * w, y: (1 - y) * h };
    case 270:
      return { x: y * h, y: (1 - x) * w };
    default:
      return { x: x * w, y: y * h };
  }
}

/** A point on the engine's (turned) page back to a fraction of the upright page. */
export function enginePointToFraction(
  point: PagePoint,
  upright: UprightSize,
  turn: QuarterTurn = 0,
): PageFraction {
  const { width: w, height: h } = upright;
  const safeW = w > 0 ? w : 1;
  const safeH = h > 0 ? h : 1;
  switch (turn) {
    case 90:
      return { xPct: point.y / safeW, yPct: 1 - point.x / safeH };
    case 180:
      return { xPct: 1 - point.x / safeW, yPct: 1 - point.y / safeH };
    case 270:
      return { xPct: 1 - point.y / safeW, yPct: point.x / safeH };
    default:
      return { xPct: point.x / safeW, yPct: point.y / safeH };
  }
}

/**
 * The CSS scale of Walkthru's upright page box inside an engine page drawn at
 * `engineScale` (the engine's committed zoom, 1 = 100% = 1 px per point).
 */
export function walkthruBoxScale(engineScale: number): number {
  return (Number.isFinite(engineScale) && engineScale > 0 ? engineScale : 1) * ENGINE_PT_PER_CSS_PX;
}

/** Engine zoom (1 px per point) to Walkthru's zoom (96/72 px per point), and back. */
export function engineScaleToWalkthruScale(engineScale: number): number {
  return engineScale * ENGINE_PT_PER_CSS_PX;
}

export function walkthruScaleToEngineScale(walkthruScale: number): number {
  return walkthruScale / ENGINE_PT_PER_CSS_PX;
}
