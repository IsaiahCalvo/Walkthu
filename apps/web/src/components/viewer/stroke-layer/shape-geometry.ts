// Pure-fn module — no React. Asserted by shape-geometry.test.ts.
//
// Shape annotations (rect / ellipse / line / arrow) ride the existing
// annotations chassis: the `stroke` JSONB carries a `shape` marker plus the
// shape's ANCHOR POINTS in the regular percent-space `points` array —
//   rect / ellipse: 4 frame corners in order (tl, tr, br, bl at creation;
//                   an arbitrary parallelogram after transforms)
//   line / arrow:   2 endpoints
// Storing geometry as plain points means every selection transform
// (move/resize/rotate, including rotation-baked resizes) is the same affine
// point map strokes already use — an ellipse inscribed in an affine-mapped
// frame is still an ellipse, so nothing shape-specific leaks into the
// transform system. It also keeps pre-shape readers (read-model mapper,
// marquee geometry attributes) working: they see a usable points array, the
// same trick the post-erase `outline` variant uses.
//
// DB rows persist under kind='pen' — the `shape` marker in the payload is the
// discriminator everywhere. Payload validation lives at the trust boundary in
// annotation-actions.ts (validateShape); this module owns geometry only.

import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import type { StrokePoint } from "./stroke-path";

export const SHAPE_KINDS = ["rect", "ellipse", "line", "arrow"] as const;
export type ShapeKind = (typeof SHAPE_KINDS)[number];

export const SHAPE_TOOL_IDS = [
  "shape-rect",
  "shape-ellipse",
  "shape-line",
  "shape-arrow",
] as const;
export type ShapeToolId = (typeof SHAPE_TOOL_IDS)[number];

const TOOL_TO_SHAPE: Record<ShapeToolId, ShapeKind> = {
  "shape-rect": "rect",
  "shape-ellipse": "ellipse",
  "shape-line": "line",
  "shape-arrow": "arrow",
};

export function isShapeTool(tool: string): tool is ShapeToolId {
  return (SHAPE_TOOL_IDS as readonly string[]).includes(tool);
}

export function shapeKindForTool(tool: string): ShapeKind | null {
  return isShapeTool(tool) ? TOOL_TO_SHAPE[tool] : null;
}

/** Anchor-point count each shape kind stores in `points`. */
export const SHAPE_ANCHOR_COUNT: Record<ShapeKind, number> = {
  rect: 4,
  ellipse: 4,
  line: 2,
  arrow: 2,
};

// Cubic-Bézier circle constant: control-point offset for a quarter arc.
const KAPPA = 0.5522847498307936;

// Arrowhead: page-px barb length derived from stroke width, capped so short
// arrows don't disappear inside their own head. 28° half-angle matches the
// classic drafting arrow look.
const ARROW_HEAD_HALF_ANGLE_RAD = (28 * Math.PI) / 180;
const ARROW_HEAD_MIN_PX = 10;
const ARROW_HEAD_WIDTH_FACTOR = 3.5;
const ARROW_HEAD_MAX_SHAFT_FRACTION = 0.4;

// Ellipse hit/marquee perimeter sample count — dense enough that a marquee
// or eraser circle can't slip between samples at page scale.
const ELLIPSE_HIT_SAMPLES = 24;

/**
 * Narrow a raw stroke payload (read-model JSONB passes through untouched) to
 * its shape kind, or null for freehand/outline strokes and malformed markers.
 * Mirrors strokeOutlineRings in stroke-layer-model.ts.
 */
export function strokeShapeKind(stroke: unknown): ShapeKind | null {
  if (!stroke || typeof stroke !== "object") return null;
  const shape = (stroke as AnnotationStroke).shape;
  if (!shape || typeof shape !== "object") return null;
  const kind = (shape as { kind?: unknown }).kind;
  return typeof kind === "string" &&
    (SHAPE_KINDS as readonly string[]).includes(kind)
    ? (kind as ShapeKind)
    : null;
}

/**
 * Convert a pointer drag (percent space) into the shape's anchor points.
 * Constraints run in PIXEL space (percent-space squares distort on
 * non-square pages):
 *   - rect/ellipse + Shift → square/circle grown from the drag origin
 *   - line/arrow + Shift → angle snapped to the nearest 45°, length kept
 */
export function shapeDraftPoints({
  kind,
  startPct,
  endPct,
  constrain,
  pageW,
  pageH,
}: {
  kind: ShapeKind;
  startPct: StrokePoint;
  endPct: StrokePoint;
  constrain: boolean;
  pageW: number;
  pageH: number;
}): StrokePoint[] {
  const usablePage =
    Number.isFinite(pageW) && pageW > 0 && Number.isFinite(pageH) && pageH > 0;
  const w = usablePage ? pageW : 1;
  const h = usablePage ? pageH : 1;
  const sx = startPct.xPct * w;
  const sy = startPct.yPct * h;
  let ex = endPct.xPct * w;
  let ey = endPct.yPct * h;

  if (constrain) {
    if (kind === "rect" || kind === "ellipse") {
      const side = Math.max(Math.abs(ex - sx), Math.abs(ey - sy));
      ex = sx + (Math.sign(ex - sx) || 1) * side;
      ey = sy + (Math.sign(ey - sy) || 1) * side;
    } else {
      const dx = ex - sx;
      const dy = ey - sy;
      const len = Math.hypot(dx, dy);
      if (len > 0) {
        const step = Math.PI / 4;
        const angle = Math.round(Math.atan2(dy, dx) / step) * step;
        ex = sx + len * Math.cos(angle);
        ey = sy + len * Math.sin(angle);
      }
    }
  }

  const toPct = (x: number, y: number): StrokePoint => ({
    xPct: clampUnit(x / w),
    yPct: clampUnit(y / h),
  });

  if (kind === "line" || kind === "arrow") {
    return [toPct(sx, sy), toPct(ex, ey)];
  }
  const minX = Math.min(sx, ex);
  const maxX = Math.max(sx, ex);
  const minY = Math.min(sy, ey);
  const maxY = Math.max(sy, ey);
  return [
    toPct(minX, minY),
    toPct(maxX, minY),
    toPct(maxX, maxY),
    toPct(minX, maxY),
  ];
}

/**
 * SVG path `d` for a shape's anchor points in a pageW×pageH pixel space.
 * All shapes render as STROKED paths (fill:none), so `vector-effect:
 * non-scaling-stroke` keeps the border width zoom-stable exactly like
 * freehand ink.
 */
export function shapeSvgPath({
  kind,
  points,
  pageW,
  pageH,
  widthPx,
}: {
  kind: ShapeKind;
  points: ReadonlyArray<StrokePoint>;
  pageW: number;
  pageH: number;
  widthPx: number;
}): string {
  const px = toPixels(points, pageW, pageH);
  if (!px || px.length < SHAPE_ANCHOR_COUNT[kind]) return "";

  switch (kind) {
    case "rect": {
      const [p0, p1, p2, p3] = px as [Pt, Pt, Pt, Pt];
      return `M ${fmt(p0)} L ${fmt(p1)} L ${fmt(p2)} L ${fmt(p3)} Z`;
    }
    case "ellipse":
      return ellipsePathFromFrame(px as [Pt, Pt, Pt, Pt]);
    case "line": {
      const [a, b] = px as [Pt, Pt];
      return `M ${fmt(a)} L ${fmt(b)}`;
    }
    case "arrow": {
      const [a, b] = px as [Pt, Pt];
      const shaft = `M ${fmt(a)} L ${fmt(b)}`;
      const head = arrowHeadPath(a, b, widthPx);
      return head ? `${shaft} ${head}` : shaft;
    }
  }
}

/**
 * Percent-space perimeter polyline for hit-testing (marquee geometry
 * attribute + eraser pre-check). Rect closes back to its first corner;
 * the ellipse is sampled around its (possibly sheared) frame.
 */
export function shapeHitPolylinePct(
  kind: ShapeKind,
  points: ReadonlyArray<StrokePoint>,
): StrokePoint[] {
  const anchors = points.filter(
    (p) => p && Number.isFinite(p.xPct) && Number.isFinite(p.yPct),
  );
  if (anchors.length < SHAPE_ANCHOR_COUNT[kind]) return anchors.slice();

  switch (kind) {
    case "line":
    case "arrow":
      return [anchors[0]!, anchors[1]!];
    case "rect":
      return [anchors[0]!, anchors[1]!, anchors[2]!, anchors[3]!, anchors[0]!];
    case "ellipse": {
      const [p0, p1, , p3] = anchors as [
        StrokePoint,
        StrokePoint,
        StrokePoint,
        StrokePoint,
      ];
      // Frame axes in percent space; affine sampling stays on the true
      // ellipse regardless of rotation/shear accumulated by transforms.
      const cx = (p0.xPct + p1.xPct + p3.xPct + anchors[2]!.xPct) / 4;
      const cy = (p0.yPct + p1.yPct + p3.yPct + anchors[2]!.yPct) / 4;
      const ax = (p1.xPct - p0.xPct) / 2;
      const ay = (p1.yPct - p0.yPct) / 2;
      const bx = (p3.xPct - p0.xPct) / 2;
      const by = (p3.yPct - p0.yPct) / 2;
      const out: StrokePoint[] = [];
      for (let i = 0; i <= ELLIPSE_HIT_SAMPLES; i++) {
        const t = (i / ELLIPSE_HIT_SAMPLES) * Math.PI * 2;
        const cos = Math.cos(t);
        const sin = Math.sin(t);
        out.push({
          xPct: cx + ax * cos + bx * sin,
          yPct: cy + ay * cos + by * sin,
        });
      }
      return out;
    }
  }
}

/**
 * Build the persisted stroke payload for a finished shape drag. Geometry in
 * percent anchor points, style from the toolbar picker snapshot, shape kind
 * as the discriminator. Persists under kind='pen' at the DB layer.
 */
export function shapeStrokePayload({
  kind,
  points,
  style,
}: {
  kind: ShapeKind;
  points: ReadonlyArray<StrokePoint>;
  style: { color: string; widthPx: number };
}): AnnotationStroke {
  return {
    points: points.map((p) => ({
      xPct: round4(clampUnit(p.xPct)),
      yPct: round4(clampUnit(p.yPct)),
    })),
    color: style.color,
    opacity: 1,
    widthPx: style.widthPx,
    shape: { kind },
  };
}

// --- internals --------------------------------------------------------------

type Pt = { x: number; y: number };

function ellipsePathFromFrame(frame: [Pt, Pt, Pt, Pt]): string {
  const [p0, p1, p2, p3] = frame;
  const c = {
    x: (p0.x + p1.x + p2.x + p3.x) / 4,
    y: (p0.y + p1.y + p2.y + p3.y) / 4,
  };
  // Semi-axis vectors of the frame; the inscribed ellipse is their affine
  // image of the unit circle, so a 4-arc Bézier approximation maps exactly.
  const a = { x: (p1.x - p0.x) / 2, y: (p1.y - p0.y) / 2 };
  const b = { x: (p3.x - p0.x) / 2, y: (p3.y - p0.y) / 2 };
  const at = (ca: number, cb: number): Pt => ({
    x: c.x + a.x * ca + b.x * cb,
    y: c.y + a.y * ca + b.y * cb,
  });
  const k = KAPPA;
  const start = at(1, 0);
  return (
    `M ${fmt(start)}` +
    ` C ${fmt(at(1, k))} ${fmt(at(k, 1))} ${fmt(at(0, 1))}` +
    ` C ${fmt(at(-k, 1))} ${fmt(at(-1, k))} ${fmt(at(-1, 0))}` +
    ` C ${fmt(at(-1, -k))} ${fmt(at(-k, -1))} ${fmt(at(0, -1))}` +
    ` C ${fmt(at(k, -1))} ${fmt(at(1, -k))} ${fmt(at(1, 0))}` +
    " Z"
  );
}

function arrowHeadPath(from: Pt, to: Pt, widthPx: number): string {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  if (len <= 0) return "";
  const headLen = Math.min(
    Math.max(ARROW_HEAD_MIN_PX, widthPx * ARROW_HEAD_WIDTH_FACTOR),
    len * ARROW_HEAD_MAX_SHAFT_FRACTION,
  );
  if (headLen <= 0) return "";
  const angle = Math.atan2(dy, dx);
  const left = {
    x: to.x - headLen * Math.cos(angle - ARROW_HEAD_HALF_ANGLE_RAD),
    y: to.y - headLen * Math.sin(angle - ARROW_HEAD_HALF_ANGLE_RAD),
  };
  const right = {
    x: to.x - headLen * Math.cos(angle + ARROW_HEAD_HALF_ANGLE_RAD),
    y: to.y - headLen * Math.sin(angle + ARROW_HEAD_HALF_ANGLE_RAD),
  };
  return `M ${fmt(left)} L ${fmt(to)} L ${fmt(right)}`;
}

function toPixels(
  points: ReadonlyArray<StrokePoint>,
  pageW: number,
  pageH: number,
): Pt[] | null {
  if (!Array.isArray(points) || points.length === 0) return null;
  if (!Number.isFinite(pageW) || pageW <= 0) return null;
  if (!Number.isFinite(pageH) || pageH <= 0) return null;
  const out: Pt[] = [];
  for (const p of points) {
    if (!p || !Number.isFinite(p.xPct) || !Number.isFinite(p.yPct)) continue;
    out.push({ x: clampUnit(p.xPct) * pageW, y: clampUnit(p.yPct) * pageH });
  }
  return out.length > 0 ? out : null;
}

function fmt(p: Pt): string {
  return `${round2(p.x)} ${round2(p.y)}`;
}

function clampUnit(n: number): number {
  if (n < 0) return 0;
  if (n > 1) return 1;
  return n;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round4(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}
