import { expect, it } from "vitest";
import { planGlide } from "./planPan";

const page = { width: 400, height: 800 };
const view = { scale: 4, x: -400, y: -800 };

it("ignores slow, stale and invalid flicks", () => {
  for (const [speed, idle] of [[299, 0], [450, 100], [2000, 140], [NaN, 0]] as const) {
    expect(planGlide(view, page, page, speed, 0, idle)).toBeNull();
  }
});

it("uses Survey's decay and stops at the viewport edge", () => {
  const glide = planGlide(view, page, page, 500, 0, 0)!;
  expect(glide.target.x).toBeCloseTo(-400 - 0.41 / Math.log(0.998));
  expect(glide.target.y).toBe(view.y);
  expect(glide.easing(0)).toBe(0);
  expect(glide.easing(0.5)).toBeGreaterThan(0.5);
  expect(glide.easing(1)).toBeCloseTo(1);
  const flick = planGlide(view, page, page, 5000, 0, 0)!;
  expect(flick.target.x).toBe(0);
  expect(flick.duration).toBeLessThan(glide.duration);
  expect(planGlide(flick.target, page, page, 5000, 0, 0)).toBeNull();
});
