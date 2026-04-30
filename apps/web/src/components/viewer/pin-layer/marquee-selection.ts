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
};

export const MARQUEE_MIN_DRAG_PX = 5;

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
    .filter((item) =>
      direction === "window"
        ? isFullyContained(marqueeRect, item.bounds)
        : isOverlapping(marqueeRect, item.bounds),
    )
    .map((item) => item.id);
}
