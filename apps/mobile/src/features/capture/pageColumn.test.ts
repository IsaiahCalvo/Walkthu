import { describe, expect, it } from "vitest";
import {
  COLUMN_GAP, columnFit, columnLayout, columnMetrics, columnMinScale, PHONE_COLUMN, WIDE_COLUMN, easeOutCubic, keepAnchor, mountedPages, pageAtPoint,
  pageLandingY, pageView, pickCurrentPage, planPageGlide, sourcePoint, pageInView, mountedWithHeld, canLeaveForTouch, anchorPage,
} from "./pageColumn";

describe("columnLayout (Survey's phone column: 12px gaps, 14px sides, 390px cap)", () => {
  it("stacks pages a gap apart, with a gap above the first and below the last", () => {
    const layout = columnLayout(375, [2, 1, 0.5]);
    expect(layout.pageWidth).toBe(347);
    expect(layout.left).toBe(14);
    expect(layout.tops).toEqual([12, 12 + 173.5 + 12, 12 + 173.5 + 12 + 347 + 12]);
    expect(layout.heights).toEqual([173.5, 347, 694]);
    expect(layout.height).toBe(12 + 173.5 + 12 + 347 + 12 + 694 + 12);
  });
  it("caps a page at 390 wide and centres it on a wide view", () => {
    const layout = columnLayout(800, [1.5]);
    expect(layout.pageWidth).toBe(390);
    expect(layout.left).toBe(205);
  });
  it("gives a page of unknown shape the fallback shape", () => {
    const layout = columnLayout(375, [null, undefined, 0, 2], 1.5);
    expect(layout.heights.slice(0, 3)).toEqual([347 / 1.5, 347 / 1.5, 347 / 1.5]);
    expect(layout.heights[3]).toBe(173.5);
  });
  it("uses Survey's wide layout on a tablet: 16px gaps, 20px sides, no cap", () => {
    const layout = columnLayout(800, [2], 1.5, columnMetrics({ width: 800, height: 1100 }));
    expect(layout.pageWidth).toBe(760);
    expect(layout.tops).toEqual([16]);
    expect(columnMetrics({ width: 390, height: 844 })).toBe(PHONE_COLUMN);
    expect(columnMetrics({ width: 1100, height: 800 })).toBe(WIDE_COLUMN);
  });
  it("is empty with no pages", () => {
    expect(columnLayout(375, []).height).toBe(0);
  });
});

describe("pickCurrentPage (Survey's largest visible share)", () => {
  const layout = columnLayout(375, [1, 1, 1, 1]); // pages 347 tall
  it("picks the page with the largest share of its own height on screen", () => {
    expect(pickCurrentPage(layout, { scale: 1, x: 0, y: 0 }, 600)).toBe(0);
    // View from 300 to 900: page 0 [12,359] shows 59, page 1 [371,718] all, page 2 [730,1077] 170.
    expect(pickCurrentPage(layout, { scale: 1, x: 0, y: -300 }, 600)).toBe(1);
  });
  it("keeps the current page on a tie, else the upper page", () => {
    // Both page 1 and page 2 whole on a tall view.
    expect(pickCurrentPage(layout, { scale: 1, x: 0, y: -360 }, 800, 2)).toBe(2);
    expect(pickCurrentPage(layout, { scale: 1, x: 0, y: -360 }, 800)).toBe(1);
  });
  it("counts with the zoom", () => {
    // At 2x a page is 694 tall on screen; y = -2 * 371 puts page 1 at the top.
    expect(pickCurrentPage(layout, { scale: 2, x: 0, y: -742 }, 600)).toBe(1);
  });
  it("falls back to the last page above the view inside a gap", () => {
    const gappy = { tops: [0, 1000], heights: [100, 100] };
    expect(pickCurrentPage(gappy, { scale: 1, x: 0, y: -500 }, 100)).toBe(0);
  });
  it("is -1 for an empty column", () => {
    expect(pickCurrentPage({ tops: [], heights: [] }, { scale: 1, x: 0, y: 0 }, 600)).toBe(-1);
  });
});

describe("mountedPages (only pages near the view draw)", () => {
  const layout = columnLayout(375, Array.from({ length: 20 }, () => 1));
  it("draws the pages on screen and a little past it", () => {
    expect(mountedPages(layout, { scale: 1, x: 0, y: 0 }, 600, 0.5)).toEqual({ first: 0, last: 2 });
    expect(mountedPages(layout, { scale: 1, x: 0, y: -3590 }, 600, 0.5)).toEqual({ first: 9, last: 12 });
  });
  it("keeps to at most `max` pages round the current one", () => {
    const range = mountedPages(layout, { scale: 0.05, x: 0, y: 0 }, 600, 0.5, 6)!;
    expect(range.last - range.first + 1).toBe(6);
    expect(range.first).toBe(0);
  });
  it("is null for an empty column", () => {
    expect(mountedPages({ tops: [], heights: [] }, { scale: 1, x: 0, y: 0 }, 600)).toBeNull();
  });
});

describe("hit-testing a point to a page", () => {
  const layout = columnLayout(375, [2, 1]);
  it("finds the page and the share across and down it", () => {
    expect(pageAtPoint(layout, { scale: 1, x: 0, y: 0 }, { x: 14 + 347 / 2, y: 12 + 173.5 / 2 }))
      .toEqual({ index: 0, x: 0.5, y: 0.5 });
    const hit = pageAtPoint(layout, { scale: 2, x: -100, y: -400 }, { x: -100 + 2 * (14 + 347 * 0.25), y: -400 + 2 * (197.5 + 347 * 0.75) })!;
    expect(hit.index).toBe(1);
    expect(hit.x).toBeCloseTo(0.25);
    expect(hit.y).toBeCloseTo(0.75);
  });
  it("misses the gaps and the sides, unless within the slop", () => {
    const view = { scale: 1, x: 0, y: 0 };
    expect(pageAtPoint(layout, view, { x: 100, y: 191 })).toBeNull();
    expect(pageAtPoint(layout, view, { x: 5, y: 50 })).toBeNull();
    expect(pageAtPoint(layout, view, { x: 100, y: 190 }, 8)?.index).toBe(0);
    expect(pageAtPoint(layout, view, { x: 100, y: 193 }, 8)?.index).toBe(1);
    expect(pageAtPoint(layout, view, { x: 8, y: 50 }, 8)?.x).toBeLessThan(0);
  });
  it("turns a point on a turned page back to the source page", () => {
    expect(sourcePoint({ x: 0.2, y: 0.1 }, 90)).toEqual({ x: 0.1, y: 0.8 });
    expect(sourcePoint({ x: 0.2, y: 0.1 })).toEqual({ x: 0.2, y: 0.1 });
  });
  it("gives each page its own view", () => {
    expect(pageView(layout, 1, { scale: 2, x: 10, y: -50 })).toEqual({ scale: 2, x: 10 + 28, y: -50 + 2 * 197.5 });
  });
});

describe("page moves (Survey's goToPage and pageScrollGlide)", () => {
  const layout = columnLayout(375, [1, 1, 1, 1, 1, 1]);
  it("lands with the page's own gap showing at the top", () => {
    expect(pageLandingY(layout, 2, { scale: 1, x: 0, y: 0 }, 600)).toBe(-(layout.tops[2]! - COLUMN_GAP));
    expect(pageLandingY(layout, 2, { scale: 2, x: 0, y: 0 }, 600)).toBe(-2 * (layout.tops[2]! - COLUMN_GAP));
  });
  it("stops at the end of the column", () => {
    expect(pageLandingY(layout, 5, { scale: 1, x: 0, y: 0 }, 600)).toBe(600 - layout.height);
  });
  it("centres a column shorter than the view", () => {
    const short = columnLayout(375, [2]);
    expect(pageLandingY(short, 0, { scale: 1, x: 0, y: 0 }, 600)).toBe((600 - short.height) / 2);
  });
  it("glides a near move, and jumps to one screen short of a far one", () => {
    expect(planPageGlide(0, -500, 600)).toEqual({ start: 0, to: -500, jumped: false });
    expect(planPageGlide(0, -3000, 600)).toEqual({ start: -2400, to: -3000, jumped: true });
    expect(planPageGlide(-3000, 0, 600)).toEqual({ start: -600, to: 0, jumped: true });
    expect(planPageGlide(10, 10.2, 600)).toBeNull();
  });
  it("eases out", () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(0.5)).toBe(0.875);
  });
});

describe("zoom limits and Fit for the column", () => {
  const box = { width: 375, height: 600 };
  it("zooms out until the tallest page fits, between 0.5 and fit width", () => {
    expect(columnMinScale(columnLayout(375, [2, 1.5]), box)).toBe(1);
    expect(columnMinScale(columnLayout(375, [0.5]), box)).toBeCloseTo(576 / 694);
    expect(columnMinScale(columnLayout(375, [0.1]), box)).toBe(0.5);
  });
  it("Fit page shows the whole page centred; Fit width shows it across", () => {
    const layout = columnLayout(375, [2, 0.5, 2]);
    const page = columnFit("page", layout, 1, box);
    expect(page.scale).toBeCloseTo(576 / 694);
    expect(page.y + layout.tops[1]! * page.scale).toBeCloseTo(12);
    const width = columnFit("width", layout, 1, box);
    expect(width.scale).toBe(1);
    expect(width.y).toBe(-(layout.tops[1]! - COLUMN_GAP));
    const height = columnFit("height", layout, 0, box);
    expect(height.scale).toBeCloseTo(576 / 173.5);
  });
});

describe("keepAnchor (a page's shape arrives without the view jumping)", () => {
  it("keeps the same share of the anchor page at the top of the view", () => {
    const box = { width: 375, height: 600 };
    const before = columnLayout(375, [1.5, 1.5, 1.5, 1.5, 1.5]);
    const after = columnLayout(375, [0.5, 1.5, 1.5, 1.5, 1.5]);
    const view = { scale: 1, x: 0, y: -(before.tops[1]! + 40) };
    const kept = keepAnchor(before, after, view, 1, box);
    expect(-kept.y).toBeCloseTo(after.tops[1]! + 40);
  });
});

describe("pageInView (Survey's revealUndoneHistoryPage: Undo shows the page it changes)", () => {
  const layout = columnLayout(375, [1, 1, 1]);
  it("counts a page with any of it 40pt inside the view, and none outside", () => {
    // Page 0 at 12..359, page 1 at 371..718: a 600pt view at the top.
    expect(pageInView(layout, 0, { scale: 1, x: 0, y: 0 }, 600)).toBe(true);
    expect(pageInView(layout, 1, { scale: 1, x: 0, y: 0 }, 600)).toBe(true);
    expect(pageInView(layout, 2, { scale: 1, x: 0, y: 0 }, 600)).toBe(false);
    // Page 1's top 30pt above the foot: within the 40pt margin, so not shown.
    expect(pageInView(layout, 1, { scale: 1, x: 0, y: -(371 - 570) }, 600)).toBe(false);
    expect(pageInView(layout, 0, { scale: 1, x: 0, y: -340 }, 600)).toBe(false);
    expect(pageInView(layout, 7, { scale: 1, x: 0, y: 0 }, 600)).toBe(false);
  });
});

describe("mountedWithHeld (a page move never mounts every page between)", () => {
  it("adds the landing page to a short run", () => {
    expect(mountedWithHeld({ first: 0, last: 2 }, 4, 40)).toEqual({ first: 0, last: 4 });
    expect(mountedWithHeld(null, 4, 40)).toEqual({ first: 4, last: 4 });
  });
  it("keeps only 8 pages round the landing page on a far jump", () => {
    expect(mountedWithHeld({ first: 0, last: 2 }, 30, 40)).toEqual({ first: 27, last: 34 });
    expect(mountedWithHeld({ first: 0, last: 2 }, 39, 40)).toEqual({ first: 32, last: 39 });
    expect(mountedWithHeld({ first: 30, last: 32 }, 0, 40)).toEqual({ first: 0, last: 7 });
  });
});

describe("canLeaveForTouch (a touch on another page never throws work away)", () => {
  it("refuses while a change, corners or a callout's text are open", () => {
    expect(canLeaveForTouch({ dirty: false, corners: 0, draft: false })).toBe(true);
    expect(canLeaveForTouch({ dirty: true, corners: 0, draft: false })).toBe(false);
    expect(canLeaveForTouch({ dirty: false, corners: 2, draft: false })).toBe(false);
    expect(canLeaveForTouch({ dirty: false, corners: 0, draft: true })).toBe(false);
  });
});

describe("anchorPage (a sync hides or adds a page without moving the view)", () => {
  it("keeps the page itself, by page index, at its new place", () => {
    expect(anchorPage([0, 1, 2, 3], [1, 2, 3], 2)).toEqual({ before: 2, after: 1, page: 2 });
    expect(anchorPage([0, 2], [0, 1, 2], 2)).toEqual({ before: 1, after: 2, page: 2 });
  });
  it("falls to the nearest page after a hidden one, else before", () => {
    expect(anchorPage([0, 1, 2, 3], [0, 3], 1)).toEqual({ before: 3, after: 1, page: 3 });
    expect(anchorPage([0, 1, 2, 3], [0, 1], 3)).toEqual({ before: 1, after: 1, page: 1 });
    expect(anchorPage([0, 1], [5], 0)).toBeNull();
  });
  it("moves the view with the page's new place", () => {
    const before = columnLayout(375, [1, 1, 1]), after = columnLayout(375, [1, 1]);
    const box = { width: 375, height: 300 };
    // Page 2 at the view's top; page 0 hidden, so page 2 is now second.
    const view = { scale: 1, x: 0, y: -(before.tops[2]! - 10) };
    expect(keepAnchor(before, after, view, 2, box, 1).y).toBeCloseTo(-(after.tops[1]! - 10));
  });
});
