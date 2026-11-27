import {
  clientPointToLocalFraction,
  unturnedScreenSize,
  viewRotationOf,
  type ViewRotation,
} from "../page-view-rotation";

export type MarqueeDirection = "window" | "crossing";

export type MarqueePoint = {
  startX: number;
  startY?: number;
  endX: number;
  endY?: number;
};

export type MarqueeRect = {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
};

export type MarqueeSelectable = {
  id: string;
  bounds: {
    left: number;
    top: number;
    right: number;
    bottom: number;
  };
  geometry?: {
    kind: "polyline";
    points: ReadonlyArray<{ x: number; y: number }>;
    strokeWidth: number;
    interiorSelectable?: boolean;
  };
};

export const MARQUEE_MIN_DRAG_PX = 5;
/** Survey box-select: 1 CSS px blue stroke (#3b82f6), drawn with non-scaling SVG. */
export const MARQUEE_WINDOW_STROKE = "#3b82f6";
export const MARQUEE_WINDOW_FILL = "rgba(59, 130, 246, 0.15)";
export const MARQUEE_CROSSING_STROKE = "rgba(0, 200, 100, 0.8)";
export const MARQUEE_CROSSING_FILL = "rgba(0, 200, 100, 0.15)";

export type ScreenRect = {
  left: number;
  top: number;
  width: number;
  height: number;
  /** The page's view turn; the rect is then the turned box on screen. */
  rotation?: ViewRotation;
};

/** A layer's screen rect, with the turn of the page it sits on. */
export function overlayScreenRect(element: Element): ScreenRect {
  const rect = element.getBoundingClientRect();
  return {
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
    rotation: viewRotationOf(element),
  };
}

export function localScale({
  overlayRect,
  localWidth,
  localHeight,
}: {
  overlayRect: ScreenRect;
  localWidth: number;
  localHeight: number;
}) {
  const size = unturnedScreenSize(overlayRect, overlayRect.rotation ?? 0);
  return {
    x: size.width > 0 && localWidth > 0 ? size.width / localWidth : 1,
    y: size.height > 0 && localHeight > 0 ? size.height / localHeight : 1,
  };
}

export function screenPointToLocalPoint({
  clientX,
  clientY,
  overlayRect,
  localWidth,
  localHeight,
}: {
  clientX: number;
  clientY: number;
  overlayRect: ScreenRect;
  localWidth: number;
  localHeight: number;
}) {
  const { u, v } = clientPointToLocalFraction(
    overlayRect,
    clientX,
    clientY,
    overlayRect.rotation ?? 0,
  );
  return { x: u * localWidth, y: v * localHeight };
}

export function screenBoundsToLocalBounds({
  bounds,
  overlayRect,
  localWidth,
  localHeight,
}: {
  bounds: MarqueeSelectable["bounds"];
  overlayRect: ScreenRect;
  localWidth: number;
  localHeight: number;
}): MarqueeSelectable["bounds"] {
  const corners = [
    screenPointToLocalPoint({
      clientX: bounds.left,
      clientY: bounds.top,
      overlayRect,
      localWidth,
      localHeight,
    }),
    screenPointToLocalPoint({
      clientX: bounds.right,
      clientY: bounds.bottom,
      overlayRect,
      localWidth,
      localHeight,
    }),
  ];
  return {
    left: Math.min(corners[0].x, corners[1].x),
    top: Math.min(corners[0].y, corners[1].y),
    right: Math.max(corners[0].x, corners[1].x),
    bottom: Math.max(corners[0].y, corners[1].y),
  };
}

export function getMarqueeDirection({ startX, endX }: MarqueePoint): MarqueeDirection {
  return endX >= startX ? "window" : "crossing";
}

export function getMarqueeRect({
  startX,
  startY = 0,
  endX,
  endY = 0,
}: MarqueePoint): MarqueeRect {
  const left = Math.min(startX, endX);
  const right = Math.max(startX, endX);
  const top = Math.min(startY, endY);
  const bottom = Math.max(startY, endY);
  return {
    left,
    top,
    right,
    bottom,
    width: right - left,
    height: bottom - top,
  };
}

export function isFullyContained(marquee: MarqueeRect, bounds: MarqueeSelectable["bounds"]) {
  return (
    bounds.left >= marquee.left &&
    bounds.right <= marquee.right &&
    bounds.top >= marquee.top &&
    bounds.bottom <= marquee.bottom
  );
}

export function isOverlapping(marquee: MarqueeRect, bounds: MarqueeSelectable["bounds"]) {
  return !(
    bounds.right < marquee.left ||
    bounds.left > marquee.right ||
    bounds.bottom < marquee.top ||
    bounds.top > marquee.bottom
  );
}

export function polylineBounds(
  points: ReadonlyArray<{ x: number; y: number }>,
  strokeWidth = 0,
): MarqueeSelectable["bounds"] | null {
  const finitePoints = points.filter((point) =>
    Number.isFinite(point.x) && Number.isFinite(point.y),
  );
  if (finitePoints.length === 0) return null;
  const halfStroke = Math.max(0, strokeWidth) / 2;
  let left = finitePoints[0]!.x;
  let right = finitePoints[0]!.x;
  let top = finitePoints[0]!.y;
  let bottom = finitePoints[0]!.y;
  for (const point of finitePoints) {
    left = Math.min(left, point.x);
    right = Math.max(right, point.x);
    top = Math.min(top, point.y);
    bottom = Math.max(bottom, point.y);
  }
  return {
    left: left - halfStroke,
    top: top - halfStroke,
    right: right + halfStroke,
    bottom: bottom + halfStroke,
  };
}

function expandedRect(rect: MarqueeRect, amount: number): MarqueeRect {
  return {
    left: rect.left - amount,
    top: rect.top - amount,
    right: rect.right + amount,
    bottom: rect.bottom + amount,
    width: rect.width + amount * 2,
    height: rect.height + amount * 2,
  };
}

function pointInBounds(point: { x: number; y: number }, bounds: MarqueeSelectable["bounds"]) {
  return (
    point.x >= bounds.left &&
    point.x <= bounds.right &&
    point.y >= bounds.top &&
    point.y <= bounds.bottom
  );
}

function orientation(
  a: { x: number; y: number },
  b: { x: number; y: number },
  c: { x: number; y: number },
) {
  const value = (b.y - a.y) * (c.x - b.x) - (b.x - a.x) * (c.y - b.y);
  if (Math.abs(value) < 1e-9) return 0;
  return value > 0 ? 1 : 2;
}

function pointOnSegment(
  a: { x: number; y: number },
  point: { x: number; y: number },
  b: { x: number; y: number },
) {
  return (
    point.x <= Math.max(a.x, b.x) + 1e-9 &&
    point.x >= Math.min(a.x, b.x) - 1e-9 &&
    point.y <= Math.max(a.y, b.y) + 1e-9 &&
    point.y >= Math.min(a.y, b.y) - 1e-9
  );
}

function segmentsIntersect(
  a: { x: number; y: number },
  b: { x: number; y: number },
  c: { x: number; y: number },
  d: { x: number; y: number },
) {
  const o1 = orientation(a, b, c);
  const o2 = orientation(a, b, d);
  const o3 = orientation(c, d, a);
  const o4 = orientation(c, d, b);

  if (o1 !== o2 && o3 !== o4) return true;
  if (o1 === 0 && pointOnSegment(a, c, b)) return true;
  if (o2 === 0 && pointOnSegment(a, d, b)) return true;
  if (o3 === 0 && pointOnSegment(c, a, d)) return true;
  if (o4 === 0 && pointOnSegment(c, b, d)) return true;
  return false;
}

function segmentIntersectsRect(
  start: { x: number; y: number },
  end: { x: number; y: number },
  rect: MarqueeSelectable["bounds"],
) {
  if (pointInBounds(start, rect) || pointInBounds(end, rect)) return true;
  const topLeft = { x: rect.left, y: rect.top };
  const topRight = { x: rect.right, y: rect.top };
  const bottomRight = { x: rect.right, y: rect.bottom };
  const bottomLeft = { x: rect.left, y: rect.bottom };
  return (
    segmentsIntersect(start, end, topLeft, topRight) ||
    segmentsIntersect(start, end, topRight, bottomRight) ||
    segmentsIntersect(start, end, bottomRight, bottomLeft) ||
    segmentsIntersect(start, end, bottomLeft, topLeft)
  );
}

function doesRectIntersectPolyline(
  marqueeRect: MarqueeRect,
  geometry: NonNullable<MarqueeSelectable["geometry"]>,
) {
  const points = geometry.points.filter((point) =>
    Number.isFinite(point.x) && Number.isFinite(point.y),
  );
  if (points.length === 0) return false;
  const testRect = expandedRect(marqueeRect, Math.max(0, geometry.strokeWidth) / 2);
  if (points.length === 1) return pointInBounds(points[0]!, testRect);
  for (let index = 1; index < points.length; index++) {
    if (segmentIntersectsRect(points[index - 1]!, points[index]!, testRect)) {
      return true;
    }
  }
  return false;
}

function distanceSquared(
  a: { x: number; y: number },
  b: { x: number; y: number },
) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

function distanceToSegment(
  point: { x: number; y: number },
  start: { x: number; y: number },
  end: { x: number; y: number },
) {
  const segmentLengthSquared = distanceSquared(start, end);
  if (segmentLengthSquared <= 1e-9) {
    return Math.sqrt(distanceSquared(point, start));
  }
  const t = Math.max(
    0,
    Math.min(
      1,
      ((point.x - start.x) * (end.x - start.x) +
        (point.y - start.y) * (end.y - start.y)) /
        segmentLengthSquared,
    ),
  );
  return Math.sqrt(
    distanceSquared(point, {
      x: start.x + t * (end.x - start.x),
      y: start.y + t * (end.y - start.y),
    }),
  );
}

function doesPointHitPolyline(
  point: { x: number; y: number },
  geometry: NonNullable<MarqueeSelectable["geometry"]>,
) {
  const points = geometry.points.filter((candidate) =>
    Number.isFinite(candidate.x) && Number.isFinite(candidate.y),
  );
  if (points.length === 0) return false;
  const tolerance = Math.max(0, geometry.strokeWidth) / 2;
  if (points.length === 1) {
    return distanceToSegment(point, points[0]!, points[0]!) <= tolerance;
  }
  for (let index = 1; index < points.length; index++) {
    if (distanceToSegment(point, points[index - 1]!, points[index]!) <= tolerance) {
      return true;
    }
  }
  return false;
}

function hitsSelectable(
  marqueeRect: MarqueeRect,
  direction: MarqueeDirection,
  item: MarqueeSelectable,
) {
  if (direction === "window") return isFullyContained(marqueeRect, item.bounds);
  if (!isOverlapping(marqueeRect, item.bounds)) return false;
  if (item.geometry?.kind === "polyline") {
    return doesRectIntersectPolyline(marqueeRect, item.geometry);
  }
  return true;
}

export function resolveMarqueeHits({
  marqueeRect,
  direction,
  items,
}: {
  marqueeRect: MarqueeRect;
  direction: MarqueeDirection;
  items: MarqueeSelectable[];
}): string[] {
  return items
    .filter((item) => hitsSelectable(marqueeRect, direction, item))
    .map((item) => item.id);
}

export function resolvePointHit({
  point,
  items,
}: {
  point: { x: number; y: number };
  items: MarqueeSelectable[];
}): string | null {
  for (let index = items.length - 1; index >= 0; index--) {
    const item = items[index]!;
    if (!pointInBounds(point, item.bounds)) continue;
    if (item.geometry?.kind === "polyline" && !doesPointHitPolyline(point, item.geometry)) {
      continue;
    }
    return item.id;
  }
  return null;
}
