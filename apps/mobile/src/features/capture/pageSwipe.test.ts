import { describe, expect, it } from "vitest";
import { pageEdges, pageSwipeDirection, swipeCommitDistance, SWIPE_FLICK_SPEED } from "./pageSwipe";

// A page fitted in a 400x800 view: 376x500, centred, so 150 free above and below.
const box = { width: 400, height: 800 };
const page = { width: 376, height: 500 };
const fit = { scale: 1, x: 12, y: 150 };
const both = { top: true, bottom: true };
const decide = (changes: Partial<Parameters<typeof pageSwipeDirection>[0]>) => pageSwipeDirection({
  view: fit, page, box, velocityY: 0, axis: "vertical", edgesAtStart: both, hasPrevious: true, hasNext: true, ...changes,
});

describe("pageEdges", () => {
  it("shows both edges of a page that fits the height", () => {
    expect(pageEdges(fit, page, box)).toEqual({ top: true, bottom: true });
  });
  it("shows only the edge a zoomed page is panned to", () => {
    expect(pageEdges({ scale: 4, x: 0, y: 0 }, page, box)).toEqual({ top: true, bottom: false });
    expect(pageEdges({ scale: 4, x: 0, y: 800 - 2000 }, page, box)).toEqual({ top: false, bottom: true });
    expect(pageEdges({ scale: 4, x: 0, y: -600 }, page, box)).toEqual({ top: false, bottom: false });
  });
});

describe("pageSwipeDirection", () => {
  const commit = swipeCommitDistance(box.height);

  it("commits between 56 and 96 points past the edge, by the view's height", () => {
    expect(commit).toBe(96);
    expect(swipeCommitDistance(300)).toBe(56);
    expect(swipeCommitDistance(600)).toBeCloseTo(72);
  });

  it("stays at rest, and when the drag is under the commit distance and slow", () => {
    expect(decide({})).toBe(0);
    expect(decide({ view: { ...fit, y: fit.y - commit + 1 } })).toBe(0);
    expect(decide({ view: { ...fit, y: fit.y + commit - 1 } })).toBe(0);
  });

  it("goes to the next page past the bottom edge and the previous past the top", () => {
    expect(decide({ view: { ...fit, y: fit.y - commit } })).toBe(1);
    expect(decide({ view: { ...fit, y: fit.y + commit } })).toBe(-1);
  });

  it("only stretches past the first and the last page", () => {
    expect(decide({ view: { ...fit, y: fit.y + 300 }, hasPrevious: false })).toBe(0);
    expect(decide({ view: { ...fit, y: fit.y - 300 }, hasNext: false })).toBe(0);
    expect(decide({ view: { ...fit, y: fit.y - 300 }, hasPrevious: false })).toBe(1);
  });

  it("turns on a flick from an edge that already showed", () => {
    expect(decide({ view: { ...fit, y: fit.y - 20 }, velocityY: -SWIPE_FLICK_SPEED })).toBe(1);
    expect(decide({ view: { ...fit, y: fit.y + 20 }, velocityY: SWIPE_FLICK_SPEED })).toBe(-1);
    // Too slow, too short, or a flick the other way: stay.
    expect(decide({ view: { ...fit, y: fit.y - 20 }, velocityY: -SWIPE_FLICK_SPEED + 1 })).toBe(0);
    expect(decide({ view: { ...fit, y: fit.y - 8 }, velocityY: -3000 })).toBe(0);
    expect(decide({ view: { ...fit, y: fit.y - 20 }, velocityY: 3000 })).toBe(0);
  });

  it("needs the full distance when a zoomed page only reached its edge during the drag", () => {
    const zoomed = { scale: 4, x: 0, y: 800 - 2000 - 30 };
    const mid = { top: false, bottom: false };
    expect(decide({ view: zoomed, velocityY: -4000, edgesAtStart: mid })).toBe(0);
    expect(decide({ view: zoomed, velocityY: -4000, edgesAtStart: { top: false, bottom: true } })).toBe(1);
    expect(decide({ view: { ...zoomed, y: 800 - 2000 - commit }, edgesAtStart: mid })).toBe(1);
  });

  it("never turns on a sideways drag or an unmeasured page", () => {
    expect(decide({ view: { ...fit, y: fit.y - 300 }, axis: "horizontal" })).toBe(0);
    expect(decide({ view: { ...fit, y: fit.y - 300 }, page: { width: 0, height: 0 } })).toBe(0);
    expect(decide({ view: { ...fit, y: Number.NaN } })).toBe(0);
    expect(decide({ view: { ...fit, y: fit.y - 20 }, velocityY: Number.NaN })).toBe(0);
  });
});
