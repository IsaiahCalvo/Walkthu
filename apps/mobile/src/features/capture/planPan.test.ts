import { expect, it } from "vitest";
import { MAX_PLAN_ZOOM } from "./planGeometry";
import { elasticPlan, pinchPlan, planFrame, planRelease, railStep, startRail } from "./planPan";

const page = { width: 400, height: 800 };
const view = { scale: 4, x: -400, y: -800 };
const center = { x: 200, y: 400 };

it("ignores slow, stale and invalid flicks", () => {
  for (const [speed, idle] of [[299, 0], [450, 100], [2000, 140], [NaN, 0]] as const) {
    const drag = planRelease(view, page, page, speed, 0, idle, center);
    expect(planFrame(drag, 0)).toEqual({ view, done: true });
  }
});

it("uses Survey's decay in bounds and stops at the viewport edge after springing back", () => {
  const glide = planRelease(view, page, page, 500, 0, 0, center);
  expect(planFrame(glide, 0).view).toEqual(view);
  const target = planFrame(glide, glide.stop);
  expect(target.view.x).toBeCloseTo(-400 - 0.41 / Math.log(0.998));
  expect(target.view.y).toBe(view.y);
  expect(target.done).toBe(true);
  expect(planFrame(glide, glide.stop / 2).view.x).toBeGreaterThan((view.x + target.view.x) / 2);
  const flick = planRelease(view, page, page, 5000, 0, 0, center);
  expect(flick.x.hitMs).toBeLessThan(glide.stop);
  expect(planFrame(flick, flick.x.hitMs + 30).view.x).toBeGreaterThan(0);
  expect(planFrame(flick, flick.x.hitMs + 1000 / 11).view.x).toBeCloseTo(page.width * 0.3);
  expect(planFrame(flick, 2000)).toEqual({ view: { ...view, x: 0 }, done: true });
});

it("stretches vertically at fit, keeps the horizontal center and springs home even on cancel", () => {
  const fit = { scale: 1, x: 12, y: 212 };
  const small = { width: 376, height: 376 };
  const pulled = elasticPlan({ ...fit, x: 62, y: 312 }, small, page);
  expect(pulled.x).toBe(fit.x);
  const offset = 800 * (1 - 1 / (1 + 0.55 * 100 / 800));
  expect(pulled.y).toBeCloseTo(fit.y + offset);
  const motion = planRelease(pulled, small, page, 0, 0, 0, center);
  expect(planFrame(motion, 100).view.y).toBeCloseTo(fit.y + offset * 2.1 * Math.exp(-1.1));
  expect(planFrame(motion, 1200)).toEqual({ view: fit, done: true });
});

it("glides along one axis during edge impact, and can be caught without jumping", () => {
  const motion = planRelease({ ...view, x: -32 }, page, page, 700, -700, 0, center);
  const caught = planFrame(motion, 120).view;
  expect(caught.x).toBeGreaterThan(0);
  expect(caught.y).toBeLessThan(view.y);
  expect(planFrame(motion, 240).view.y).toBeLessThan(caught.y);
  const raw = elasticPlan(caught, page, page, true);
  expect(elasticPlan(raw, page, page).x).toBeCloseTo(caught.x);
  const reverse = planRelease(caught, page, page, -900, 0, 0, center);
  expect(planFrame(reverse, 400).view.x).toBeLessThan(0);
  const slow = planRelease(caught, page, page, -1, 0, 0, center);
  expect(planFrame(slow, 1400).view.x).toBe(0);
});

it("tracks both fingertips in bounds and returns to the zoom limit about the last focal point", () => {
  const focal = { x: 160, y: 300 };
  const next = pinchPlan(view, center, focal, 1.2, page, page);
  expect((focal.x - next.x) / next.scale).toBeCloseTo((center.x - view.x) / view.scale);
  expect((focal.y - next.y) / next.scale).toBeCloseTo((center.y - view.y) / view.scale);
  // The same page point under the centre, at 16x, pinched past the 20x limit.
  const deep = { scale: 16, x: -2200, y: -4400 };
  const over = pinchPlan(deep, center, center, 2.5, page, page);
  expect(over.scale).toBeGreaterThan(MAX_PLAN_ZOOM);
  expect(over.scale).toBeLessThan(40);
  const release = planRelease(over, page, page, 0, 0, 0, center);
  expect(planFrame(release, 100).view.scale).toBeCloseTo(MAX_PLAN_ZOOM * Math.pow(over.scale / MAX_PLAN_ZOOM, Math.exp(-1.4)));
  expect(planFrame(release, 1200)).toEqual({ done: true, view: { x: -2800, y: -5600, scale: MAX_PLAN_ZOOM } });
  const under = pinchPlan({ scale: 1, x: 0, y: 0 }, center, center, 0.1, page, page);
  expect(under.scale).toBeGreaterThan(0.43);
  expect(under.scale).toBeLessThan(1);
  const settled = planFrame(planRelease(under, page, page, 0, 0, 0, center), 1200);
  expect(settled.view).toEqual({ x: 0, y: 0, scale: 1 });
});

it("keeps slight wobble on a straight rail, then frees a deliberate diagonal", () => {
  const vertical = railStep(startRail(), 2, 10, 0);
  expect(vertical.axis).toBe("vertical");
  const diagonal = railStep(vertical, 4, 4, 10);
  expect(diagonal.axis).toBe("free");
  const horizontal = railStep(diagonal, 60, 1, 20);
  expect(horizontal.axis).toBe("horizontal");
  expect(railStep(horizontal, 1, 8, 110).axis).toBe("vertical");
});
