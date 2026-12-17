import { expect, it } from "vitest";
import { MAX_PLAN_ZOOM } from "./planGeometry";
import { elasticPlan, inverseRubberScale, planFrame, planRelease, railStep, rubberScale, startRail, ZOOM_SPRING_DECAY } from "./planPan";
import { beginPinch, pinchView } from "./pinchGesture";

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

it("gives past the zoom limits as Survey's rubberScale: x1.40, x1.57, x1.70 for 2x, 3x, 5x past the max", () => {
  // elasticEdges.js: ceilings x1.8 over the max and x0.43 under the min.
  expect(rubberScale(2 * 20, 0.25, 20) / 20).toBeCloseTo(1.3986, 3);
  expect(rubberScale(3 * 20, 0.25, 20) / 20).toBeCloseTo(1.5753, 3);
  expect(rubberScale(5 * 20, 0.25, 20) / 20).toBeCloseTo(1.7035, 3);
  expect(rubberScale(1e9, 0.25, 20) / 20).toBeLessThan(1.8);
  expect(rubberScale(0.25 / 1e9, 0.25, 20) / 0.25).toBeGreaterThan(0.43);
  expect(rubberScale(3, 0.25, 20)).toBe(3);
  for (const shown of [21, 30, 0.2, 0.12]) {
    expect(rubberScale(inverseRubberScale(shown, 0.25, 20), 0.25, 20)).toBeCloseTo(shown, 6);
  }
});

it("settles a pinch let go past the max with Survey's zoomLimitSpring, the point under the fingers held still", () => {
  const focal = { x: 160, y: 300 };
  const deep = { scale: 16, x: -2200, y: -4400 };
  const fingers = (spread: number) => [{ id: 1, x: focal.x - spread / 2, y: focal.y }, { id: 2, x: focal.x + spread / 2, y: focal.y }] as const;
  const anchor = beginPinch(deep, ...fingers(100), page, page, 1);
  const over = pinchView(anchor, ...fingers(250), page, page, 1);
  expect(over.scale).toBeGreaterThan(MAX_PLAN_ZOOM);
  expect(over.scale).toBeLessThan(MAX_PLAN_ZOOM * 1.8);
  const release = planRelease(over, page, page, 0, 0, 0, focal);
  const at = (time: number) => planFrame(release, time).view;
  const content = (view: { scale: number; x: number; y: number }) => ({ x: (focal.x - view.x) / view.scale, y: (focal.y - view.y) / view.scale });
  expect(ZOOM_SPRING_DECAY).toBe(14);
  expect(at(100).scale).toBeCloseTo(MAX_PLAN_ZOOM * Math.pow(over.scale / MAX_PLAN_ZOOM, Math.exp(-1.4)));
  for (const time of [0, 50, 100, 200]) {
    expect(content(at(time)).x).toBeCloseTo(content(over).x, 6);
    expect(content(at(time)).y).toBeCloseTo(content(over).y, 6);
  }
  expect(planFrame(release, 1200)).toEqual({ done: true, view: release.target });
  expect(release.target.scale).toBe(MAX_PLAN_ZOOM);
  const fit = { scale: 1, x: 0, y: 0 };
  const under = pinchView(beginPinch(fit, ...fingers(200), page, page, 1), ...fingers(20), page, page, 1);
  expect(under.scale).toBeGreaterThan(0.43);
  expect(under.scale).toBeLessThan(1);
  const settled = planFrame(planRelease(under, page, page, 0, 0, 0, focal), 1200);
  expect(settled.view).toEqual(fit);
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
