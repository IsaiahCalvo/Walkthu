// KAL-953: ctrl/cmd + wheel and Safari's trackpad pinch zoom as Survey's
// wheel listener does (PdfjsViewerContainer.jsx:4236-4366), with its numbers.

import { describe, expect, it } from "vitest";
import {
  WHEEL_ZOOM_OVERSHOOT_SETTLE_MS,
  WHEEL_ZOOM_SETTLE_MS,
  createWheelZoomController,
} from "./viewer-wheel-zoom";
import type { ViewerTransform } from "./viewer-transform";
import { WHEEL_NOTCH_STEP_FACTOR } from "@/vendor/survey-viewer/src/utils/pdfZoomMath";

function rig({ start = { tx: 0, ty: 0, scale: 1 }, limits = { min: 0.25, max: 40 }, elastic = true, reduced = false } = {}) {
  let view: ViewerTransform = start;
  let clock = 0;
  let frames: ((time: number) => void)[] = [];
  let timers: { at: number; fn: () => void; id: number }[] = [];
  let nextId = 1;
  const zoom = createWheelZoomController({
    read: () => view,
    write: (next) => { view = next; },
    clamp: (next) => next,
    limits: () => limits,
    elasticAllowed: () => elastic,
    reducedMotion: () => reduced,
    requestFrame: (fn) => { frames.push(fn); return frames.length; },
    cancelFrame: () => { frames = []; },
    now: () => clock,
    setTimer: (fn, ms) => { const id = nextId++; timers.push({ at: clock + ms, fn, id }); return id; },
    clearTimer: (id) => { timers = timers.filter((t) => t.id !== id); },
  });
  const advance = (ms = 16) => {
    clock += ms;
    const due = timers.filter((t) => t.at <= clock);
    timers = timers.filter((t) => t.at > clock);
    due.forEach((t) => t.fn());
    const run = frames;
    frames = [];
    run.forEach((fn) => fn(clock));
  };
  const tick = (deltaY: number, at = { x: 300, y: 200 }, deltaMode = 0) =>
    zoom.wheel({ deltaY, deltaMode, viewportHeight: 800 }, at);
  return { zoom, tick, advance, set: (next: ViewerTransform) => { view = next; }, get: () => view, frames: () => frames.length, timers: () => timers };
}

describe("trackpad pinch (ctrl + wheel, a pixel delta under 50)", () => {
  it("zooms exp(-deltaY * 0.0125) per event, about the pointer", () => {
    const r = rig();
    r.tick(-4);
    r.advance(0);
    expect(r.get().scale).toBeCloseTo(Math.exp(4 * 0.0125), 12);
    // The content under the pointer stays under it.
    expect((300 - r.get().tx) / r.get().scale).toBeCloseTo(300, 9);
    expect((200 - r.get().ty) / r.get().scale).toBeCloseTo(200, 9);
  });

  it("thirty 4 px ticks take 100% to about 448%, Survey's rate", () => {
    const r = rig();
    for (let i = 0; i < 30; i += 1) { r.tick(-4); r.advance(1); }
    expect(r.get().scale).toBeCloseTo(4.4817, 3);
  });

  it("gives past the max with resistance and springs home after it settles", () => {
    const r = rig({ start: { tx: 0, ty: 0, scale: 40 } });
    for (let i = 0; i < 20; i += 1) { r.tick(-10); r.advance(1); }
    const peak = r.get().scale;
    expect(peak).toBeGreaterThan(40);
    expect(peak).toBeLessThan(40 * 1.8);
    // Past a limit it lets go after 65 ms, not 110.
    expect(r.timers()[0].at).toBe(19 + WHEEL_ZOOM_OVERSHOOT_SETTLE_MS);
    for (let i = 0; i < 100; i += 1) r.advance();
    expect(r.get().scale).toBe(40);
  });

  it("lets go at once on Safari's gestureend", () => {
    const r = rig({ start: { tx: 0, ty: 0, scale: 40 } });
    r.tick(-20);
    r.advance(0);
    r.zoom.release();
    expect(r.frames()).toBe(1);
    r.advance(215);
    const left = Math.log(r.get().scale / 40);
    expect(left).toBeGreaterThan(0);
    for (let i = 0; i < 100; i += 1) r.advance();
    expect(r.get().scale).toBe(40);
  });

  it("unwinds at once when pinching back in after an overshoot", () => {
    const r = rig({ start: { tx: 0, ty: 0, scale: 40 } });
    for (let i = 0; i < 40; i += 1) { r.tick(-40); r.advance(1); }
    const peak = r.get().scale;
    r.tick(10);
    r.advance(1);
    expect(r.get().scale).toBeLessThan(peak);
  });

  it("settles 110 ms after the last tick inside the limits", () => {
    const r = rig();
    r.tick(-4);
    expect(r.timers()[0].at).toBe(WHEEL_ZOOM_SETTLE_MS);
  });

  it("holds hard at the limits on a phone or under reduced motion", () => {
    for (const opts of [{ elastic: false }, { reduced: true }]) {
      const r = rig({ start: { tx: 0, ty: 0, scale: 40 }, ...opts });
      for (let i = 0; i < 10; i += 1) { r.tick(-10); r.advance(1); }
      expect(r.get().scale).toBe(40);
    }
  });
});

describe("mouse-wheel notch", () => {
  it("glides x1.156 per 100 px notch under the cursor (Survey's chase)", () => {
    const r = rig();
    r.tick(-100);
    r.advance(16);
    const first = r.get().scale;
    // A chase: part of the way on the first frame, all of it soon after.
    expect(first).toBeGreaterThan(1);
    expect(first).toBeLessThan(WHEEL_NOTCH_STEP_FACTOR);
    for (let i = 0; i < 30; i += 1) r.advance();
    expect(r.get().scale).toBeCloseTo(WHEEL_NOTCH_STEP_FACTOR, 10);
    expect(WHEEL_NOTCH_STEP_FACTOR).toBeCloseTo(Math.exp(0.145), 12);
  });

  it("stops hard at a limit with a small bounce that returns exactly", () => {
    const r = rig({ start: { tx: 0, ty: 0, scale: 40 } });
    r.tick(-100);
    let peak = 0;
    for (let i = 0; i < 40; i += 1) { r.advance(); peak = Math.max(peak, r.get().scale); }
    expect(peak).toBeGreaterThan(40);
    expect(peak).toBeLessThan(40 * 1.18 + 1e-9);
    expect(r.get().scale).toBeCloseTo(40, 9);
  });

  it("lands at once under reduced motion", () => {
    const r = rig({ reduced: true });
    r.tick(-100);
    r.advance(0);
    expect(r.get().scale).toBeCloseTo(WHEEL_NOTCH_STEP_FACTOR, 12);
  });

  it("yields to anything else that places the view", () => {
    const r = rig();
    r.tick(-100);
    r.advance();
    // A zoom button lands a new view between frames.
    const placed = { tx: 5, ty: 5, scale: 2 };
    r.set(placed);
    for (let i = 0; i < 10; i += 1) r.advance();
    expect(r.get()).toBe(placed);
    expect(r.zoom.active()).toBe(false);
  });
});

describe("Safari trackpad pinch (gesturechange)", () => {
  it("zooms by the gesture's scale change, with the same rubber band", () => {
    const r = rig();
    r.zoom.pinchBy(1.5, { x: 100, y: 100 });
    r.advance(0);
    expect(r.get().scale).toBeCloseTo(1.5, 12);
    expect((100 - r.get().tx) / r.get().scale).toBeCloseTo(100, 9);
  });
});
