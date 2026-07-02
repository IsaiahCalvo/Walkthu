// Pure helpers for the rotation input pill. Ported from Survey's
// rotationInputHelpers.js so they can be unit-tested without React/JSDOM.

export type RectLike = {
  left: number;
  top: number;
  width: number;
  height: number;
};

/**
 * Normalize a typed degree value to an integer in [0, 360).
 * Accepts string or number; rounds non-integers; returns null for invalid
 * input (the caller silently reverts on null).
 */
export function normalizeTypedDegrees(
  rawValue: string | number | null | undefined,
): number | null {
  if (rawValue === null || rawValue === undefined) return null;
  if (typeof rawValue === "string" && rawValue.trim() === "") return null;
  const num = Number(rawValue);
  if (!Number.isFinite(num)) return null;
  const rounded = Math.round(num);
  return ((rounded % 360) + 360) % 360;
}

/**
 * Host-relative CSS position for the rotation input pill.
 *
 * The pill sits along the (shapeCenter → handleCenter) ray at a constant
 * offset from the handle center, so its distance from the shape is constant
 * across every rotation angle. It is always axis-aligned (never rotates with
 * the shape) and clamps to the host with an edge margin. When `shapeCenter`
 * is null, falls back to "directly above the handle".
 */
export function computeInputPosition(
  handleRect: RectLike,
  hostRect: RectLike,
  shapeCenter: { x: number; y: number } | null,
  inputWidth = 60,
  inputHeight = 28,
  gapAbove = 16,
  edgeMargin = 4,
): { left: number; top: number } {
  const handleCenterX = handleRect.left + handleRect.width / 2;
  const handleCenterY = handleRect.top + handleRect.height / 2;

  if (
    shapeCenter &&
    Number.isFinite(shapeCenter.x) &&
    Number.isFinite(shapeCenter.y)
  ) {
    const vecX = handleCenterX - shapeCenter.x;
    const vecY = handleCenterY - shapeCenter.y;
    const len = Math.hypot(vecX, vecY);

    // Worst-case AABB projection so the pill clears the handle at every
    // orientation; constant distance-from-shape is the invariant.
    const handleHalfMax = Math.max(handleRect.width, handleRect.height) / 2;
    const pillHalfMax = Math.max(inputWidth, inputHeight) / 2;
    const extension = handleHalfMax + gapAbove + pillHalfMax;

    let pillCenterX: number;
    let pillCenterY: number;
    if (len > 0.0001) {
      pillCenterX = handleCenterX + (vecX / len) * extension;
      pillCenterY = handleCenterY + (vecY / len) * extension;
    } else {
      pillCenterX = handleCenterX;
      pillCenterY = handleCenterY - extension;
    }

    const computedLeft = pillCenterX - hostRect.left - inputWidth / 2;
    const computedTop = pillCenterY - hostRect.top - inputHeight / 2;
    return {
      left: Math.max(
        edgeMargin,
        Math.min(hostRect.width - inputWidth - edgeMargin, computedLeft),
      ),
      top: Math.max(
        edgeMargin,
        Math.min(hostRect.height - inputHeight - edgeMargin, computedTop),
      ),
    };
  }

  const computedLeft = handleCenterX - hostRect.left - inputWidth / 2;
  const computedTop = handleRect.top - hostRect.top - gapAbove - inputHeight;
  return {
    left: Math.max(
      edgeMargin,
      Math.min(hostRect.width - inputWidth - edgeMargin, computedLeft),
    ),
    top: Math.max(edgeMargin, computedTop),
  };
}
