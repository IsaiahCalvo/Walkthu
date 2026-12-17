import { describe, expect, it } from "vitest";
import { beginPinch, pinchFingers, pinchView, touchPair, updateTouches } from "./pinchGesture";
import { boundPlan, MAX_PLAN_ZOOM, planLimits } from "./planGeometry";
import { columnLayout, columnMinScale, PHONE_COLUMN, WIDTH_FIT_MINIMUM_FRACTION } from "./pageColumn";
import { elasticPlan } from "./planPan";

// A phone column: 375 wide, Survey's 14px margins, three pages.
const box = { width: 375, height: 600 };
const layout = columnLayout(box.width, [1.5, 0.75, 1.5], 1.5, PHONE_COLUMN);
const nav = { width: layout.width, height: layout.height, pageWidth: layout.pageWidth, pad: PHONE_COLUMN.padX };
const min = columnMinScale(layout, box);
const fingers = (x: number, y: number, spread: number, ids: [number, number] = [1, 2]) =>
  [{ id: ids[0], x: x - spread / 2, y }, { id: ids[1], x: x + spread / 2, y }] as const;
const content = (view: { scale: number; x: number; y: number }, at: { x: number; y: number }) =>
  ({ x: (at.x - view.x) / view.scale, y: (at.y - view.y) / view.scale });

describe("Survey's zoom limits in the column", () => {
  it("zooms out to a quarter of fit width (pdfZoomMath WIDTH_FIT_MINIMUM_FRACTION)", () => {
    expect(WIDTH_FIT_MINIMUM_FRACTION).toBe(0.25);
    expect(min).toBe(0.25);
    expect(columnMinScale(columnLayout(375, [0.1]), box)).toBe(0.25);
  });

  it("keeps Survey's 14px side margin on screen at every zoom (resolveDocumentScrollLeftMax)", () => {
    const left = (scale: number, x: number) => x + layout.left * scale;
    for (const scale of [2, 4, 8, 20]) {
      const limits = planLimits(scale, nav, box);
      expect(left(scale, limits.maxX)).toBeCloseTo(14);
      expect(left(scale, limits.minX) + layout.pageWidth * scale).toBeCloseTo(box.width - 14);
    }
  });

  it("holds a page that fits across, with its margins, on the centre line", () => {
    for (const scale of [0.25, 1, (box.width - 28) / layout.pageWidth]) {
      const limits = planLimits(scale, nav, box);
      expect(limits.minX).toBe(limits.maxX);
      expect(limits.minX).toBeCloseTo((box.width - layout.width * scale) / 2);
    }
  });
});

describe("Survey's phone pinch", () => {
  const view = { scale: 2, x: -150, y: -400 };

  it("starts on the view shown: no jump at the second finger", () => {
    const [a, b] = fingers(180, 300, 120);
    const anchor = beginPinch(view, a, b, nav, box, min);
    expect(pinchView(anchor, a, b, nav, box, min)).toEqual(view);
    // Also from a view stretched past an edge, or zoomed past the max.
    for (const start of [elasticPlan({ ...view, y: 80 }, nav, box), elasticPlan({ scale: MAX_PLAN_ZOOM * 1.3, x: -3000, y: -5000 }, nav, box)]) {
      const shown = pinchView(beginPinch(start, a, b, nav, box, min), a, b, nav, box, min);
      expect(shown.scale).toBeCloseTo(start.scale, 6);
      expect(shown.x).toBeCloseTo(start.x, 4);
      expect(shown.y).toBeCloseTo(start.y, 4);
    }
  });

  it("zooms by the spread's ratio and keeps the content under the fingers' midpoint under it while it moves", () => {
    const [a, b] = fingers(180, 300, 100);
    const anchor = beginPinch(view, a, b, nav, box, min);
    const under = content(view, touchPair(a, b));
    for (const [x, y, spread] of [[180, 300, 150], [200, 260, 200], [150, 330, 80]] as const) {
      const [c, d] = fingers(x, y, spread);
      const next = pinchView(anchor, c, d, nav, box, min);
      expect(next.scale).toBeCloseTo(view.scale * spread / 100);
      expect(content(next, { x, y }).x).toBeCloseTo(under.x);
      expect(content(next, { x, y }).y).toBeCloseTo(under.y);
    }
  });

  it("pans with two fingers in the same frame as the zoom", () => {
    const [a, b] = fingers(180, 300, 100);
    const anchor = beginPinch(view, a, b, nav, box, min);
    const [c, d] = fingers(220, 240, 100);
    expect(pinchView(anchor, c, d, nav, box, min)).toEqual({ scale: 2, x: view.x + 40, y: view.y - 60 });
  });

  it("zooms a page that fits across about the centre line, never sideways", () => {
    const fit = { scale: 1, x: 0, y: 0 };
    const [a, b] = fingers(40, 300, 100);
    const anchor = beginPinch(fit, a, b, nav, box, min);
    const [c, d] = fingers(90, 300, 70);
    const next = pinchView(anchor, c, d, nav, box, min);
    expect(next.scale).toBeCloseTo(0.7);
    expect(next.x).toBeCloseTo((box.width - layout.width * 0.7) / 2);
  });

  it("stretches past the column's top with the iOS rubber band, not 1:1", () => {
    const top = { scale: 1, x: 0, y: 0 };
    const [a, b] = fingers(180, 300, 100);
    const anchor = beginPinch(top, a, b, nav, box, min);
    const [c, d] = fingers(180, 400, 100);
    const next = pinchView(anchor, c, d, nav, box, min);
    expect(next.y).toBeCloseTo(600 * (1 - 1 / (100 * 0.55 / 600 + 1)));
    expect(boundPlan(next, nav, box).y).toBe(0);
  });

  it("follows its own two fingers: a third is not part of it, and a lift hands on to the two still down", () => {
    const down = updateTouches([], [{ id: 4, x: 100, y: 100 }, { id: 7, x: 200, y: 100 }], false);
    const three = updateTouches(down, [{ id: 9, x: 300, y: 500 }], false);
    expect(pinchFingers(three, [4, 7])!.map(touch => touch.id)).toEqual([4, 7]);
    const moved = updateTouches(three, [{ id: 7, x: 220, y: 110 }], false);
    expect(pinchFingers(moved, [4, 7])![1]).toEqual({ id: 7, x: 220, y: 110 });
    const lifted = updateTouches(moved, [{ id: 4, x: 100, y: 100 }], true);
    expect(lifted.map(touch => touch.id)).toEqual([7, 9]);
    expect(pinchFingers(lifted, [4, 7])!.map(touch => touch.id)).toEqual([7, 9]);
    expect(pinchFingers(updateTouches(lifted, [{ id: 9, x: 0, y: 0 }], true), [7, 9])).toBeNull();
  });
});

it("drops a touch Gesture Handler no longer tracks, so a lost lift never makes a ghost pinch", async () => {
  const { keepTouches } = await import("./pinchGesture");
  const stale = [{ id: 1, x: 0, y: 0 }, { id: 2, x: 5, y: 5 }];
  expect(keepTouches(stale, [{ id: 2, x: 6, y: 6 }, { id: 3, x: 9, y: 9 }])).toEqual([{ id: 2, x: 5, y: 5 }, { id: 3, x: 9, y: 9 }]);
  expect(keepTouches(stale, undefined)).toBe(stale);
});
