// Pure transform math for the SVG selection/transform system. Ported from
// Survey's svgTransformMath.js (angle normalization, page constraint,
// inverse-scale clamp, cursor mapping, angle snapping) plus the move/resize/
// rotate appliers that Survey kept inline in useSVGInteraction.js.
//
// Coordinate convention: "page px" — the stroke layer's pixel space where
// x = xPct * pageWidth, y = yPct * pageHeight. All transforms here operate in
// that space; percent-space rotation would distort on non-square pages.

export type PixelPoint = { x: number; y: number };

export type BBox = {
  left: number;
  top: number;
  width: number;
  height: number;
};

export type ResizeHandleId =
  | "tl"
  | "tr"
  | "bl"
  | "br"
  | "mt"
  | "mb"
  | "ml"
  | "mr";

export type HandleId = ResizeHandleId | "mtr";

/** Live transform applied to a selection while a drag is in progress. */
export type LiveTransform =
  | { kind: "move"; dx: number; dy: number }
  | {
      kind: "resize";
      scaleX: number;
      scaleY: number;
      anchorX: number;
      anchorY: number;
      /** Rotation baked into the resize frame; 0 for axis-aligned strokes. */
      angleDeg: number;
      /** Rotation pivot (bbox center) — only used when angleDeg !== 0. */
      centerX: number;
      centerY: number;
    }
  | { kind: "rotate"; angleDeg: number; cx: number; cy: number };

/**
 * Convert atan2 radians to Fabric.js-style degrees (0-360).
 * atan2 uses 3 o'clock as 0; the +90 shifts the origin to 12 o'clock.
 */
export function normalizeAngleFromRadians(radians: number): number {
  return ((radians * 180) / Math.PI + 90 + 360) % 360;
}

/** Wrap any degree value into [0, 360). */
export function normalizeDegrees(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

/**
 * Upper bound for `inverseScale` when it sizes a VISIBLE element. Without the
 * cap, zooming far out makes inverseScale grow without bound and handles
 * balloon. At rest / zoom-in the cap never bites.
 */
export const MAX_VISUAL_INVERSE_SCALE = 3;

export function clampInverseScale(
  inverseScale: number,
  max: number = MAX_VISUAL_INVERSE_SCALE,
): number {
  const inv = Number(inverseScale);
  if (!Number.isFinite(inv) || inv <= 0) return 1;
  return Math.min(inv, max);
}

/**
 * CSS cursor for a resize handle, rotated with the annotation so the arrows
 * keep pointing along the drag axis. Handles cycle through 8 directional
 * cursors in 45° steps.
 */
export function getCursorForHandle(
  handleId: HandleId,
  angleDegrees: number,
): string {
  if (handleId === "mtr") return "crosshair";

  const cursors = [
    "nwse-resize", // 0 - tl / br
    "ns-resize", // 1 - mt / mb
    "nesw-resize", // 2 - tr / bl
    "ew-resize", // 3 - mr / ml
    "nwse-resize",
    "ns-resize",
    "nesw-resize",
    "ew-resize",
  ] as const;

  const baseIndices: Record<ResizeHandleId, number> = {
    tl: 0,
    mt: 1,
    tr: 2,
    mr: 3,
    br: 4,
    mb: 5,
    bl: 6,
    ml: 7,
  };

  const baseIndex = baseIndices[handleId];
  if (baseIndex === undefined) return "default";

  const rotationOffset =
    Math.round((((angleDegrees % 360) + 360) % 360) / 45) % 8;
  return cursors[(baseIndex + rotationOffset) % 8]!;
}

/**
 * Soft snap to the nearest 45° increment when within `threshold` degrees.
 * Outside the threshold the input is returned unchanged. The `% 360` wrap
 * prevents `Math.round(358/45)*45 = 360` from persisting.
 */
export function snapAngleToNearest45(angle: number, threshold = 3): number {
  const nearest45 = Math.round(angle / 45) * 45;
  if (Math.abs(angle - nearest45) <= threshold) {
    return nearest45 % 360;
  }
  return angle;
}

/**
 * Hard snap to the nearest multiple of `increment` — used while Shift is held
 * during a rotation drag (45° for single selections, 15° for groups).
 */
export function snapAngleToIncrement(angle: number, increment: number): number {
  if (!Number.isFinite(increment) || increment <= 0) return normalizeDegrees(angle);
  return normalizeDegrees(Math.round(angle / increment) * increment);
}

/**
 * Clamp a move delta so the selection's bbox stays within page bounds.
 * Returns the constrained {dx, dy}.
 */
export function constrainMoveDelta(
  bbox: BBox,
  dx: number,
  dy: number,
  pageWidth: number,
  pageHeight: number,
): { dx: number; dy: number } {
  const minDx = -bbox.left;
  const maxDx = pageWidth - (bbox.left + bbox.width);
  const minDy = -bbox.top;
  const maxDy = pageHeight - (bbox.top + bbox.height);
  return {
    // A bbox wider than the page makes min > max; keep it pinned to the left
    // edge rather than producing NaN/oscillation.
    dx: maxDx < minDx ? minDx : Math.max(minDx, Math.min(maxDx, dx)),
    dy: maxDy < minDy ? minDy : Math.max(minDy, Math.min(maxDy, dy)),
  };
}

const HANDLE_AXIS: Record<ResizeHandleId, { hx: -1 | 0 | 1; hy: -1 | 0 | 1 }> = {
  tl: { hx: -1, hy: -1 },
  tr: { hx: 1, hy: -1 },
  bl: { hx: -1, hy: 1 },
  br: { hx: 1, hy: 1 },
  mt: { hx: 0, hy: -1 },
  mb: { hx: 0, hy: 1 },
  ml: { hx: -1, hy: 0 },
  mr: { hx: 1, hy: 0 },
};

/**
 * Resize math that respects the selection's current rotation (the bug the
 * previous overlay had: it resized in world axes regardless of angle).
 *
 * The pointer delta (world/page px) is rotated into the selection's local
 * frame, applied to the dragged edge(s), and the scale anchors on the
 * opposite edge/corner so that point stays fixed on screen.
 *
 * Returns a resize LiveTransform. For angleDeg === 0 the local frame is the
 * world frame and the transform is a plain anchored scale.
 */
export function computeResizeTransform({
  bbox,
  angleDeg,
  handleId,
  worldDx,
  worldDy,
  aspectLock,
  minSizePx = 8,
}: {
  bbox: BBox;
  angleDeg: number;
  handleId: ResizeHandleId;
  worldDx: number;
  worldDy: number;
  aspectLock: boolean;
  minSizePx?: number;
}): Extract<LiveTransform, { kind: "resize" }> {
  const { hx, hy } = HANDLE_AXIS[handleId];
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  // Rotate the world delta by -angle to get the delta along local axes.
  const localDx = worldDx * cos + worldDy * sin;
  const localDy = -worldDx * sin + worldDy * cos;

  const startW = Math.max(bbox.width, 1e-6);
  const startH = Math.max(bbox.height, 1e-6);
  const minW = Math.min(minSizePx, startW);
  const minH = Math.min(minSizePx, startH);

  let newW = hx === 0 ? startW : Math.max(minW, startW + hx * localDx);
  let newH = hy === 0 ? startH : Math.max(minH, startH + hy * localDy);

  let scaleX = newW / startW;
  let scaleY = newH / startH;

  if (aspectLock) {
    if (hx !== 0 && hy !== 0) {
      // Corner drag: follow the axis with the larger relative change.
      const s =
        Math.abs(scaleX - 1) >= Math.abs(scaleY - 1) ? scaleX : scaleY;
      scaleX = s;
      scaleY = s;
    } else if (hx !== 0) {
      scaleY = scaleX;
    } else {
      scaleX = scaleY;
    }
    newW = startW * scaleX;
    newH = startH * scaleY;
    if (newW < minW || newH < minH) {
      const s = Math.max(minW / startW, minH / startH);
      scaleX = s;
      scaleY = s;
    }
  }

  // Anchor = the opposite edge/corner in the LOCAL frame. Since local-frame
  // coordinates equal world coordinates rotated by -angle around the bbox
  // center, and the center is the rotation pivot, this local point maps to a
  // fixed world position throughout the resize.
  const anchorX =
    hx > 0 ? bbox.left : hx < 0 ? bbox.left + bbox.width : bbox.left + bbox.width / 2;
  const anchorY =
    hy > 0 ? bbox.top : hy < 0 ? bbox.top + bbox.height : bbox.top + bbox.height / 2;

  return {
    kind: "resize",
    scaleX,
    scaleY,
    anchorX,
    anchorY,
    angleDeg,
    centerX: bbox.left + bbox.width / 2,
    centerY: bbox.top + bbox.height / 2,
  };
}

/** Apply a live transform to one page-px point (commit-time geometry rewrite). */
export function applyTransformToPoint(
  point: PixelPoint,
  transform: LiveTransform,
): PixelPoint {
  switch (transform.kind) {
    case "move":
      return { x: point.x + transform.dx, y: point.y + transform.dy };
    case "resize": {
      const { scaleX, scaleY, anchorX, anchorY, angleDeg, centerX, centerY } =
        transform;
      if (!angleDeg) {
        return {
          x: anchorX + (point.x - anchorX) * scaleX,
          y: anchorY + (point.y - anchorY) * scaleY,
        };
      }
      // Rotate into the local frame around the center, scale around the local
      // anchor, rotate back. Keeps the anchored corner fixed in world space.
      const local = rotatePointAround(point, -angleDeg, centerX, centerY);
      const scaled = {
        x: anchorX + (local.x - anchorX) * scaleX,
        y: anchorY + (local.y - anchorY) * scaleY,
      };
      return rotatePointAround(scaled, angleDeg, centerX, centerY);
    }
    case "rotate":
      return rotatePointAround(point, transform.angleDeg, transform.cx, transform.cy);
  }
}

export function rotatePointAround(
  point: PixelPoint,
  angleDeg: number,
  cx: number,
  cy: number,
): PixelPoint {
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = point.x - cx;
  const dy = point.y - cy;
  return {
    x: cx + dx * cos - dy * sin,
    y: cy + dx * sin + dy * cos,
  };
}

/**
 * SVG `transform` attribute equivalent of a live transform — used to preview
 * the drag at 60fps without rewriting per-point geometry until commit.
 */
export function svgTransformAttribute(transform: LiveTransform): string {
  switch (transform.kind) {
    case "move":
      return `translate(${transform.dx} ${transform.dy})`;
    case "resize": {
      const { scaleX, scaleY, anchorX, anchorY, angleDeg, centerX, centerY } =
        transform;
      const scale = `translate(${anchorX} ${anchorY}) scale(${scaleX} ${scaleY}) translate(${-anchorX} ${-anchorY})`;
      if (!angleDeg) return scale;
      return `rotate(${angleDeg} ${centerX} ${centerY}) ${scale} rotate(${-angleDeg} ${centerX} ${centerY})`;
    }
    case "rotate":
      return `rotate(${transform.angleDeg} ${transform.cx} ${transform.cy})`;
  }
}

/**
 * Axis-aligned bbox of a bbox after a live transform. For rotation the bbox
 * itself is unchanged — the overlay applies the angle as an SVG rotation, so
 * callers should pair this with the live angle.
 */
export function transformedBBox(bbox: BBox, transform: LiveTransform): BBox {
  switch (transform.kind) {
    case "move":
      return {
        left: bbox.left + transform.dx,
        top: bbox.top + transform.dy,
        width: bbox.width,
        height: bbox.height,
      };
    case "resize": {
      const { scaleX, scaleY, anchorX, anchorY } = transform;
      const x1 = anchorX + (bbox.left - anchorX) * scaleX;
      const x2 = anchorX + (bbox.left + bbox.width - anchorX) * scaleX;
      const y1 = anchorY + (bbox.top - anchorY) * scaleY;
      const y2 = anchorY + (bbox.top + bbox.height - anchorY) * scaleY;
      return {
        left: Math.min(x1, x2),
        top: Math.min(y1, y2),
        width: Math.abs(x2 - x1),
        height: Math.abs(y2 - y1),
      };
    }
    case "rotate":
      return bbox;
  }
}
