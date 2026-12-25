/**
 * Every spot in a job file (`.kvjob`) is on the page before its /Rotate: Plot
 * and Survey turn it themselves (their `shownSpot` and `pageToPoint`). A Node
 * is saved that way; a drawn mark is saved on the page as it shows. So a
 * mark's spots are turned back on the way out and turned again on the way in.
 */
type Spot = { x: number; y: number };

const quarter = (rotation: number) => ((rotation % 360) + 360) % 360;
/** Six decimals is finer than a pixel on any page. */
const lessThanOne = (value: number) => Math.round((1 - value) * 1_000_000) / 1_000_000;

/** A spot on the page as it shows, as the job file holds it. */
export function spotForJobFile({ x, y }: Spot, rotation: number): Spot {
  switch (quarter(rotation)) {
    case 90: return { x: y, y: lessThanOne(x) };
    case 180: return { x: lessThanOne(x), y: lessThanOne(y) };
    case 270: return { x: lessThanOne(y), y: x };
    default: return { x, y };
  }
}

/** A spot from the job file, on the page as it shows. */
export function spotFromJobFile(spot: Spot, rotation: number): Spot {
  return spotForJobFile(spot, 360 - quarter(rotation));
}
