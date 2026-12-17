import { describe, expect, it } from "vitest";
import { startZoomGlide, ZOOM_GLIDE_MS, zoomGlideFrame } from "./zoomGlide";

const from = { scale: 1, x: 20, y: 100 };
const to = { scale: 4, x: -400, y: -500 };

describe("zoom glide (Survey utils/zoomGlide.js)", () => {
  it("runs Survey's 220ms and lands exactly on the target", () => {
    expect(ZOOM_GLIDE_MS).toBe(220);
    const glide = startZoomGlide(from, to);
    const end = zoomGlideFrame(glide, 220);
    expect(end.done).toBe(true);
    expect(end.view).toEqual(to);
    expect(zoomGlideFrame(glide, 110).done).toBe(false);
  });

  it("eases out in log scale: halfway in time is far past halfway in log scale, and it never overshoots", () => {
    const glide = startZoomGlide(from, to);
    const gap = Math.log(4);
    let last = 1;
    for (let t = 10; t <= 220; t += 10) {
      const { view } = zoomGlideFrame(glide, t);
      expect(view.scale).toBeGreaterThanOrEqual(last);
      expect(view.scale).toBeLessThanOrEqual(4);
      last = view.scale;
    }
    const half = Math.log(zoomGlideFrame(glide, 110).view.scale) / gap;
    // easeOutCubic(0.5) = 0.875
    expect(half).toBeCloseTo(0.875, 2);
  });

  it("holds still the page point both ends show at the same spot", () => {
    const glide = startZoomGlide(from, to);
    // screen = x + s * p is the same at both ends for p = (x1 - x0) / (s0 - s1).
    const pivotX = (to.x - from.x) / (from.scale - to.scale);
    const pivotY = (to.y - from.y) / (from.scale - to.scale);
    const fixedX = from.x + from.scale * pivotX, fixedY = from.y + from.scale * pivotY;
    for (const t of [20, 80, 150]) {
      const { view } = zoomGlideFrame(glide, t);
      expect(view.x + view.scale * pivotX).toBeCloseTo(fixedX, 6);
      expect(view.y + view.scale * pivotY).toBeCloseTo(fixedY, 6);
    }
  });

  it("zooms out the same way it zooms in (log symmetric)", () => {
    const zoomIn = startZoomGlide({ scale: 1, x: 0, y: 0 }, { scale: 2, x: -100, y: -100 });
    const zoomOut = startZoomGlide({ scale: 2, x: -100, y: -100 }, { scale: 1, x: 0, y: 0 });
    const a = Math.log(zoomGlideFrame(zoomIn, 60).view.scale);
    const b = Math.log(zoomGlideFrame(zoomOut, 60).view.scale);
    expect(a).toBeCloseTo(Math.log(2) - b, 6);
  });

  it("a second tap mid-glide carries on at the speed shown, never from rest, and stays monotonic", () => {
    const first = startZoomGlide({ scale: 1, x: 0, y: 0 }, { scale: 1.25, x: -20, y: -40 });
    const mid = zoomGlideFrame(first, 40);
    expect(mid.velocity).toBeGreaterThan(0);
    const fresh = startZoomGlide(mid.view, { scale: 1.5625, x: -50, y: -90 });
    const carried = startZoomGlide(mid.view, { scale: 1.5625, x: -50, y: -90 }, mid.velocity);
    // Never slower than half a fresh push, never faster than a fresh ease out.
    expect(carried.slope).toBeGreaterThanOrEqual(1.5 * carried.gap - 1e-9);
    expect(carried.slope).toBeLessThanOrEqual(fresh.slope + 1e-9);
    let last = mid.view.scale;
    for (let t = 10; t <= 220; t += 10) {
      const next = zoomGlideFrame(carried, t).view.scale;
      expect(next).toBeGreaterThanOrEqual(last - 1e-9);
      expect(next).toBeLessThanOrEqual(1.5625 + 1e-9);
      last = next;
    }
  });

  it("a move with no zoom eases straight across", () => {
    const glide = startZoomGlide({ scale: 2, x: 0, y: 0 }, { scale: 2, x: -100, y: 50 });
    const { view } = zoomGlideFrame(glide, 110);
    expect(view.scale).toBe(2);
    expect(view.x).toBeCloseTo(-87.5, 6);
    expect(view.y).toBeCloseTo(43.75, 6);
  });
});
