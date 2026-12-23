import type { CanonicalAnnotationStroke } from "../stroke-layer/geometry-eraser";
import { snapRotationDegrees } from "./rotation";
import {
  selectionBBox,
  transformStroke,
  type SelectionBBox,
  type StrokeTransform,
} from "./stroke-selection-model";
import type { ResizeHandle } from "./stroke-transform-interaction";
import { suiteSelectionFrame } from "./suite-selection-frame";

/*
 * Resizing and turning several picked marks at once with the group frame's
 * grabbers, as Survey does (Nightly "suite-match"):
 * - Survey src/hooks/useSVGInteraction.js:3102-3200 (group-resize): the frame
 *   scales about the grabber opposite the one dragged, or about its centre
 *   with Alt; Shift keeps its proportions, following the bigger move.
 * - Survey src/utils/groupResize.js:56-81 (markNeedsUniformGroupScale,
 *   scaledGroupFontSize): a mark turned by anything but a right angle, a
 *   picture, or text dragged by any grabber but a left / right side makes the
 *   whole frame keep its proportions; such text scales its font with the
 *   frame, from a side its box only gets wider or narrower.
 * - Survey src/hooks/useSVGInteraction.js:2954-2970 (group-rotate): every
 *   member turns about the frame's centre by the drag's turn, which pulls to
 *   quarter turns within 4 degrees; Shift steps by 15, Alt turns freely.
 * - Survey src/components/SVGAnnotationLayer.jsx:10873-10920: the grabbers
 *   show only when every member can take them (no locked member); a callout
 *   in the pick hides the rotate grabber (a callout has no turn of its own).
 */

/** Smallest scale a group resize may reach on one axis (Walkthru's own floor). */
const MIN_GROUP_SCALE = 0.05;
const FONT_MIN_PX = 6;
const FONT_MAX_PX = 200;

type GroupStroke = Pick<
  CanonicalAnnotationStroke,
  "rotationDeg" | "image" | "text" | "textMarkup" | "locked"
>;

export function isRightAngle(angle: number, eps = 0.01): boolean {
  const a = (((Number(angle) || 0) % 90) + 90) % 90;
  return a < eps || 90 - a < eps;
}

export function isSideHandle(handle: ResizeHandle | undefined): boolean {
  return handle === "ml" || handle === "mr";
}

/** Does this text member scale its font for this grabber (not a side one)? */
export function textScalesFontFor(handle: ResizeHandle | undefined): boolean {
  return !isSideHandle(handle);
}

/** Must the whole pick keep its proportions because of this mark? */
export function markNeedsUniformGroupScale(
  stroke: GroupStroke,
  handle: ResizeHandle | undefined,
): boolean {
  if (!isRightAngle(stroke.rotationDeg ?? 0)) return true;
  if (stroke.image) return true;
  if (stroke.text && textScalesFontFor(handle)) return true;
  return false;
}

export function groupNeedsUniformScale(
  strokes: ReadonlyArray<GroupStroke>,
  handle: ResizeHandle | undefined,
): boolean {
  return strokes.some((stroke) => markNeedsUniformGroupScale(stroke, handle));
}

/**
 * Which group grabbers show. A locked member keeps the frame move-only (its
 * lock badge says why); a text highlight belongs to its words and never
 * moves, so a pick holding one keeps the frame move-only too (Walkthru's
 * group move leaves highlights where they are). A callout hides the rotate
 * grabber, as in Survey; so does a stamp, which Walkthru never turns on its
 * own either.
 */
export function groupHandlesAllowed(
  strokes: ReadonlyArray<GroupStroke>,
  /** The PDF's own marks picked with them. */
  pdfPick: { count: number; transformable: boolean } = { count: 0, transformable: true },
): {
  resize: boolean;
  rotate: boolean;
} {
  if (strokes.length + pdfPick.count < 2) return { resize: false, rotate: false };
  const movable = (pdfPick.count === 0 || pdfPick.transformable) && strokes.every((stroke) => !stroke.locked && !stroke.textMarkup);
  if (!movable) return { resize: false, rotate: false };
  const unturnable = strokes.some(
    (stroke) => stroke.text?.kind === "callout" || stroke.text?.kind === "stamp",
  );
  return { resize: true, rotate: !unturnable };
}

type Point = { x: number; y: number };

function handlePoint(box: SelectionBBox, handle: ResizeHandle): Point {
  const right = box.left + box.width;
  const bottom = box.top + box.height;
  const cx = box.left + box.width / 2;
  const cy = box.top + box.height / 2;
  switch (handle) {
    case "tl":
      return { x: box.left, y: box.top };
    case "tr":
      return { x: right, y: box.top };
    case "bl":
      return { x: box.left, y: bottom };
    case "br":
      return { x: right, y: bottom };
    case "mt":
      return { x: cx, y: box.top };
    case "mb":
      return { x: cx, y: bottom };
    case "ml":
      return { x: box.left, y: cy };
    case "mr":
      return { x: right, y: cy };
  }
}

const OPPOSITE: Record<ResizeHandle, ResizeHandle> = {
  tl: "br",
  tr: "bl",
  bl: "tr",
  br: "tl",
  mt: "mb",
  mb: "mt",
  ml: "mr",
  mr: "ml",
};

export function handleAffectsX(handle: ResizeHandle): boolean {
  return handle !== "mt" && handle !== "mb";
}

export function handleAffectsY(handle: ResizeHandle): boolean {
  return handle !== "ml" && handle !== "mr";
}

/**
 * The frame's resize for a drag of `handle` from `start` to `current`, in
 * page units. Anchored on the opposite grabber, or the frame's centre with
 * `fromCenter` (Alt). `keepProportions` (Shift, or a member that needs it)
 * follows the bigger move on a corner and copies the dragged axis onto the
 * other on a side.
 */
export function groupResizeTransform({
  box,
  handle,
  start,
  current,
  keepProportions = false,
  fromCenter = false,
}: {
  box: SelectionBBox;
  handle: ResizeHandle;
  start: Point;
  current: Point;
  keepProportions?: boolean;
  fromCenter?: boolean;
}): Extract<StrokeTransform, { kind: "resize" }> {
  const anchor = fromCenter
    ? { x: box.left + box.width / 2, y: box.top + box.height / 2 }
    : handlePoint(box, OPPOSITE[handle]);
  const grabbed = handlePoint(box, handle);
  // Where the grabber should be now: the grabbed point plus the drag.
  const target = { x: grabbed.x + current.x - start.x, y: grabbed.y + current.y - start.y };
  const affectsX = handleAffectsX(handle);
  const affectsY = handleAffectsY(handle);
  const spanX = grabbed.x - anchor.x;
  const spanY = grabbed.y - anchor.y;
  let sx = affectsX && Math.abs(spanX) > 1e-9 ? (target.x - anchor.x) / spanX : 1;
  let sy = affectsY && Math.abs(spanY) > 1e-9 ? (target.y - anchor.y) / spanY : 1;
  if (keepProportions) {
    if (affectsX && affectsY) {
      const k = Math.abs(sx - 1) >= Math.abs(sy - 1) ? sx : sy;
      sx = k;
      sy = k;
    } else if (affectsX) {
      sy = sx;
    } else {
      sx = sy;
    }
  }
  // With proportions kept both axes are equal here, so they reach the floor
  // together and neither stops shrinking while the other goes on.
  sx = Math.max(MIN_GROUP_SCALE, sx);
  sy = Math.max(MIN_GROUP_SCALE, sy);
  return { kind: "resize", anchorX: anchor.x, anchorY: anchor.y, scaleX: sx, scaleY: sy };
}

/** The frame's turn for a drag of its rotate grabber, about its centre. */
export function groupRotateTransform({
  box,
  start,
  current,
  shift = false,
  free = false,
  magnet = true,
}: {
  box: SelectionBBox;
  start: Point;
  current: Point;
  shift?: boolean;
  free?: boolean;
  magnet?: boolean;
}): Extract<StrokeTransform, { kind: "rotate" }> {
  const cx = box.left + box.width / 2;
  const cy = box.top + box.height / 2;
  const startAngle = Math.atan2(start.y - cy, start.x - cx);
  const currentAngle = Math.atan2(current.y - cy, current.x - cx);
  let delta = ((currentAngle - startAngle) * 180) / Math.PI;
  // Keep the turn in (-180, 180] so the quarter-turn magnet reads it right.
  delta = ((((delta + 180) % 360) + 360) % 360) - 180;
  const angleDeg = snapRotationDegrees(delta, shift, free, magnet);
  return { kind: "rotate", angleDeg, cx, cy };
}

/**
 * One member after the frame's transform: its points move with the frame,
 * and a text box or callout dragged by any grabber but a side scales its
 * font by the frame's (uniform) scale. Line widths never change. Null when
 * the member would leave the page.
 */
export function transformGroupMember<T extends CanonicalAnnotationStroke>(
  stroke: T,
  transform: StrokeTransform,
  handle: ResizeHandle | undefined,
  pageWidth: number,
  pageHeight: number,
): T | null {
  const next = transformStroke(stroke, transform, pageWidth, pageHeight) as T | null;
  if (!next) return null;
  if (transform.kind !== "resize" || !next.text || !textScalesFontFor(handle)) return next;
  const k = Math.min(Math.abs(transform.scaleX), Math.abs(transform.scaleY));
  const size = next.text.fontSizePx;
  if (!Number.isFinite(k) || k <= 0 || !Number.isFinite(size)) return next;
  const fontSizePx = Math.round(Math.min(FONT_MAX_PX, Math.max(FONT_MIN_PX, size * k)) * 10) / 10;
  return { ...next, text: { ...next.text, fontSizePx } };
}

/** Every member after the frame's transform, or null if any would leave the page. */
export function transformGroup<T extends CanonicalAnnotationStroke>(
  members: ReadonlyArray<{ id: string; stroke: T }>,
  transform: StrokeTransform,
  handle: ResizeHandle | undefined,
  pageWidth: number,
  pageHeight: number,
): Map<string, T> | null {
  const out = new Map<string, T>();
  for (const member of members) {
    const next = transformGroupMember(member.stroke, transform, handle, pageWidth, pageHeight);
    if (!next) return null;
    out.set(member.id, next);
  }
  return out;
}

/*
 * Survey's Cmd / Ctrl move zone (src/utils/moveModifier.js:76-196,
 * resolveModifierMoveZone and isPointInBoxes): with the key held the whole
 * selection box becomes a move handle, padded by 4 screen px and at least
 * 24 screen px a side, so a dot seen zoomed out still gives a grab area.
 * One mark keeps its own turn; several collapse to the page-axis union.
 */
export type TurnedBox = SelectionBBox & { angle?: number };

export type MoveZone = SelectionBBox & { angle: number; cx: number; cy: number };

function turnedCorners(box: TurnedBox): Point[] {
  const corners = [
    { x: box.left, y: box.top },
    { x: box.left + box.width, y: box.top },
    { x: box.left + box.width, y: box.top + box.height },
    { x: box.left, y: box.top + box.height },
  ];
  const angle = box.angle ?? 0;
  if (!angle) return corners;
  const cx = box.left + box.width / 2;
  const cy = box.top + box.height / 2;
  const rad = (angle * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return corners.map((p) => ({
    x: cx + (p.x - cx) * cos - (p.y - cy) * sin,
    y: cy + (p.x - cx) * sin + (p.y - cy) * cos,
  }));
}

export function modifierMoveZone(
  boxes: ReadonlyArray<TurnedBox>,
  screenToLocal: number,
  { minScreenPx = 24, padScreenPx = 4 }: { minScreenPx?: number; padScreenPx?: number } = {},
): MoveZone | null {
  const list = boxes.filter(
    (box) =>
      Number.isFinite(box.left) &&
      Number.isFinite(box.top) &&
      Number.isFinite(box.width) &&
      Number.isFinite(box.height),
  );
  if (list.length === 0) return null;
  const inv = Number.isFinite(screenToLocal) && screenToLocal > 0 ? screenToLocal : 1;
  let left: number;
  let top: number;
  let width: number;
  let height: number;
  let angle = 0;
  if (list.length === 1) {
    const box = list[0]!;
    left = box.left;
    top = box.top;
    width = Math.abs(box.width);
    height = Math.abs(box.height);
    angle = box.angle ?? 0;
  } else {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const box of list) {
      for (const corner of turnedCorners(box)) {
        minX = Math.min(minX, corner.x);
        minY = Math.min(minY, corner.y);
        maxX = Math.max(maxX, corner.x);
        maxY = Math.max(maxY, corner.y);
      }
    }
    left = minX;
    top = minY;
    width = maxX - minX;
    height = maxY - minY;
  }
  const cx = left + width / 2;
  const cy = top + height / 2;
  const pad = Math.max(0, padScreenPx) * inv;
  const minSide = Math.max(0, minScreenPx) * inv;
  const zoneW = Math.max(width + pad * 2, minSide);
  const zoneH = Math.max(height + pad * 2, minSide);
  return { left: cx - zoneW / 2, top: cy - zoneH / 2, width: zoneW, height: zoneH, angle, cx, cy };
}

/** Is a page point inside any of the marks' own boxes (each in its own turn)? */
export function isPointInBoxes(point: Point, boxes: ReadonlyArray<TurnedBox>): boolean {
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return false;
  for (const box of boxes) {
    const width = Math.abs(box.width);
    const height = Math.abs(box.height);
    if (![box.left, box.top, width, height].every(Number.isFinite)) continue;
    let { x, y } = point;
    const angle = box.angle ?? 0;
    if (angle) {
      const cx = box.left + width / 2;
      const cy = box.top + height / 2;
      const rad = (-angle * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      x = cx + (point.x - cx) * cos - (point.y - cy) * sin;
      y = cy + (point.x - cx) * sin + (point.y - cy) * cos;
    }
    if (x >= box.left && x <= box.left + width && y >= box.top && y <= box.top + height) return true;
  }
  return false;
}

/** A picked mark's box with its turn, for the move zone. */
export function markTurnedBox(
  stroke: CanonicalAnnotationStroke,
  pageWidth: number,
  pageHeight: number,
): TurnedBox | null {
  // Measured the way its frame is (no half stroke for a border-flush box).
  const box = selectionBBox(stroke, pageWidth, pageHeight, 1, {
    halfWidth: !suiteSelectionFrame(stroke).edgeOnly,
  });
  return box ? { ...box, angle: stroke.rotationDeg ?? 0 } : null;
}
