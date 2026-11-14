import { describe, expect, it } from "vitest";
import {
  clientPointToLocalFraction,
  rectsInPageFrame,
  screenDeltaToLocal,
  screenFractionToLocal,
  type ViewRotation,
} from "./page-view-rotation";

/** Where a page point (u, v) lands, as screen fractions, after a CSS turn about the centre. */
function turnedScreenFraction(u: number, v: number, rotation: ViewRotation, w = 2, h = 1) {
  const x = (u - 0.5) * w;
  const y = (v - 0.5) * h;
  const rad = (rotation * Math.PI) / 180;
  const sx = x * Math.cos(rad) - y * Math.sin(rad);
  const sy = x * Math.sin(rad) + y * Math.cos(rad);
  const quarter = rotation === 90 || rotation === 270;
  const bw = quarter ? h : w;
  const bh = quarter ? w : h;
  return { fx: sx / bw + 0.5, fy: sy / bh + 0.5 };
}

describe("page view rotation", () => {
  it.each([0, 90, 180, 270] as const)("maps a screen point back to the page at %i°", (rotation) => {
    for (const [u, v] of [
      [0.1, 0.2],
      [0.8, 0.3],
      [0.5, 0.9],
    ]) {
      const { fx, fy } = turnedScreenFraction(u, v, rotation);
      const local = screenFractionToLocal(fx, fy, rotation);
      expect(local.u).toBeCloseTo(u, 9);
      expect(local.v).toBeCloseTo(v, 9);
    }
  });

  it.each([0, 90, 180, 270] as const)("maps a screen move into the page's directions at %i°", (rotation) => {
    const a = turnedScreenFraction(0.2, 0.3, rotation, 100, 100);
    const b = turnedScreenFraction(0.5, 0.4, rotation, 100, 100);
    const move = screenDeltaToLocal((b.fx - a.fx) * 100, (b.fy - a.fy) * 100, rotation);
    expect(move.dx).toBeCloseTo(30, 9);
    expect(move.dy).toBeCloseTo(10, 9);
  });

  it("reads a client point against the turned box", () => {
    // A 200×100 page turned 90° shows as a 100×200 box.
    const rect = { left: 10, top: 20, width: 100, height: 200 };
    const local = clientPointToLocalFraction(rect, 10 + 100, 20 + 0, 90);
    // The top-right screen corner is the page's top-left corner.
    expect(local).toEqual({ u: 0, v: 0 });
  });

  it("puts the viewport into a turned page's upright frame", () => {
    const page = { left: 0, top: 0, width: 100, height: 200 };
    const viewport = { left: 0, top: 0, width: 100, height: 50 };
    const framed = rectsInPageFrame(page, viewport, 90);
    expect(framed.pageRect).toMatchObject({ left: -50, top: 50, width: 200, height: 100, right: 150 });
    // The top strip of the screen box is the page's left strip.
    expect(framed.other).toMatchObject({ left: -50, top: 50, width: 50, height: 100 });
    expect(rectsInPageFrame(page, viewport, 0).other).toMatchObject({ right: 100, bottom: 50 });
  });

  it("reads DOMRect-style rects whose fields are prototype getters", () => {
    class GetterRect {
      constructor(private readonly box: { left: number; top: number; width: number; height: number }) {}
      get left() { return this.box.left; }
      get top() { return this.box.top; }
      get width() { return this.box.width; }
      get height() { return this.box.height; }
    }
    const framed = rectsInPageFrame(
      new GetterRect({ left: 10, top: 20, width: 300, height: 400 }),
      new GetterRect({ left: 0, top: 0, width: 100, height: 50 }),
      0,
    );
    expect(framed.pageRect).toEqual({ left: 10, top: 20, width: 300, height: 400, right: 310, bottom: 420 });
    expect(framed.other).toEqual({ left: 0, top: 0, width: 100, height: 50, right: 100, bottom: 50 });
  });
});
