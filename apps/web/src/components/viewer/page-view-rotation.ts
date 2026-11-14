/**
 * A turned page (Survey's Rotate page) is drawn by a CSS rotate on the page
 * shell, about its centre, so the PDF, pins and marks inside keep their own
 * page coordinates. Anything that reads a screen rect of the shell, or of a
 * layer that fills it, gets the turned box instead, so it maps points back
 * through these helpers. `data-view-rotation` on the shell holds the turn.
 */
export type ViewRotation = 0 | 90 | 180 | 270;

type Rect = { left: number; top: number; width: number; height: number };
type FullRect = Rect & { right: number; bottom: number };

// Copy fields one by one: a DOMRect keeps them as getters on its prototype,
// so spreading one gives {} (that left every detail tile NaN-sized).
function fullRect(rect: Rect): FullRect {
  const { left, top, width, height } = rect;
  return { left, top, width, height, right: left + width, bottom: top + height };
}

export function normalizeViewRotation(value: unknown): ViewRotation {
  const number = Number(value);
  return number === 90 || number === 180 || number === 270 ? number : 0;
}

/** The turn of the page that holds this element; 0 when upright or outside a page. */
export function viewRotationOf(element: Element | null | undefined): ViewRotation {
  const shell = element?.closest<HTMLElement>("[data-view-rotation]");
  return normalizeViewRotation(shell?.dataset.viewRotation);
}

/** Where a point at screen fractions (fx, fy) of the turned box falls on the page. */
export function screenFractionToLocal(
  fx: number,
  fy: number,
  rotation: ViewRotation,
): { u: number; v: number } {
  switch (rotation) {
    case 90:
      return { u: fy, v: 1 - fx };
    case 180:
      return { u: 1 - fx, v: 1 - fy };
    case 270:
      return { u: 1 - fy, v: fx };
    default:
      return { u: fx, v: fy };
  }
}

/** A screen move in the page's own directions. */
export function screenDeltaToLocal(
  dx: number,
  dy: number,
  rotation: ViewRotation,
): { dx: number; dy: number } {
  switch (rotation) {
    case 90:
      return { dx: dy, dy: -dx };
    case 180:
      return { dx: -dx, dy: -dy };
    case 270:
      return { dx: -dy, dy: dx };
    default:
      return { dx, dy };
  }
}

export function isQuarterTurn(rotation: ViewRotation) {
  return rotation === 90 || rotation === 270;
}

/** The page's own width and height on screen, given its turned screen box. */
export function unturnedScreenSize(rect: { width: number; height: number }, rotation: ViewRotation) {
  return isQuarterTurn(rotation)
    ? { width: rect.height, height: rect.width }
    : { width: rect.width, height: rect.height };
}

/** Maps a client point into an element's own box, as fractions of it. */
export function clientPointToLocalFraction(
  rect: Rect,
  clientX: number,
  clientY: number,
  rotation: ViewRotation,
): { u: number; v: number } {
  const fx = rect.width > 0 ? (clientX - rect.left) / rect.width : 0;
  const fy = rect.height > 0 ? (clientY - rect.top) / rect.height : 0;
  return screenFractionToLocal(fx, fy, rotation);
}

/**
 * Puts a turned page and a screen rect (such as the viewport) into the page's
 * own frame: the page box upright about its centre, and the other rect turned
 * back with it. Quarter turns keep both rects square to the axes.
 */
export function rectsInPageFrame(
  pageRect: Rect,
  other: Rect,
  rotation: ViewRotation,
): { pageRect: FullRect; other: FullRect } {
  if (rotation === 0) return { pageRect: fullRect(pageRect), other: fullRect(other) };
  const cx = pageRect.left + pageRect.width / 2;
  const cy = pageRect.top + pageRect.height / 2;
  const size = unturnedScreenSize(pageRect, rotation);
  const corners = [
    [other.left, other.top],
    [other.left + other.width, other.top + other.height],
  ].map(([x, y]) => {
    const turned = screenDeltaToLocal(x - cx, y - cy, rotation);
    return [cx + turned.dx, cy + turned.dy];
  });
  const left = Math.min(corners[0][0], corners[1][0]);
  const top = Math.min(corners[0][1], corners[1][1]);
  return {
    pageRect: fullRect({
      left: cx - size.width / 2,
      top: cy - size.height / 2,
      width: size.width,
      height: size.height,
    }),
    other: fullRect({
      left,
      top,
      width: Math.abs(corners[1][0] - corners[0][0]),
      height: Math.abs(corners[1][1] - corners[0][1]),
    }),
  };
}
