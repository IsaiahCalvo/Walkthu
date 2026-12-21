// @vitest-environment jsdom
// KAL-953: a pinch, a pan and a flick on Walkthru's web viewer move as
// Survey's do, with Survey's own numbers (vendor/survey-viewer).

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installCanvasTouchNavigation } from "@walkthrough/shared";
import { surveyTouchMotion } from "./survey-touch-motion";
import { clampTransform, type ViewerTransform } from "./viewer-transform";
import { zoomLimitsFor } from "./viewer-zoom-limits";
import { flickLaunchSpeed, IOS_DECELERATION_TAU_MS, TOUCH_PAN_MOMENTUM } from "@/vendor/survey-viewer/src/utils/panMomentum";

let frames: FrameRequestCallback[] = [];
let clock = 1000;
let dispose: (() => void) | null = null;

beforeEach(() => {
  frames = [];
  clock = 1000;
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
    frames.push(callback);
    return frames.length;
  });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  vi.spyOn(performance, "now").mockImplementation(() => clock);
});
afterEach(() => {
  dispose?.();
  dispose = null;
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

function paint(ms = 16) {
  clock += ms;
  const due = frames;
  frames = [];
  due.forEach((callback) => callback(clock));
}

const VIEW = { w: 400, h: 800 };
// One page a little narrower than the phone, much taller than it.
const LAYER = { w: 368, h: 12000 };
const LIMITS = zoomLimitsFor({ viewportWidth: VIEW.w, pageWidths: [LAYER.w], phone: true });

function viewer(start: ViewerTransform) {
  const host = document.createElement("div");
  document.body.append(host);
  host.getBoundingClientRect = () => ({ left: 0, top: 0, width: VIEW.w, height: VIEW.h } as DOMRect);
  let view: ViewerTransform = start;
  dispose = installCanvasTouchNavigation(host, {
    getTransform: () => view,
    applyTransform: (next) => { view = next; },
    minScale: 0.01,
    maxScale: 40,
    zoomLimits: () => LIMITS,
    canPan: () => true,
    momentum: () => true,
    motion: surveyTouchMotion,
    clampView: (next) => ({
      transform: clampTransform(next, VIEW.w, VIEW.h, LAYER.w, LAYER.h),
      width: VIEW.w,
      height: VIEW.h,
      lockX: LAYER.w * next.scale <= VIEW.w,
    }),
  });
  const touch = (identifier: number, clientX: number, clientY: number) =>
    ({ identifier, clientX, clientY, radiusX: 1, radiusY: 1, target: host }) as unknown as Touch;
  const send = (type: string, touches: Touch[], changed = touches) => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperties(event, {
      touches: { value: touches }, changedTouches: { value: changed },
      targetTouches: { value: touches }, timeStamp: { value: clock },
    });
    host.dispatchEvent(event);
  };
  /** Two fingers about (200, 400), `from` px apart, opening to `to` px. */
  const pinch = (from: number, to: number) => {
    const pair = (d: number) => [touch(1, 200 - d / 2, 400), touch(2, 200 + d / 2, 400)];
    send("touchstart", pair(from));
    for (let i = 1; i <= 10; i += 1) {
      clock += 16;
      send("touchmove", pair(from + ((to - from) * i) / 10));
      paint(0);
    }
    return pair(to);
  };
  return { touch, send, pinch, get: () => view };
}

describe("pinch past the zoom limits (Survey's rubberScale and zoomLimitSpring)", () => {
  it("gives with Survey's resistance past the max: a 2x spread shows x1.40", () => {
    const v = viewer({ tx: 0, ty: 0, scale: LIMITS.max });
    v.pinch(100, 200);
    expect(v.get().scale / LIMITS.max).toBeCloseTo(1.3986, 3);
  });

  it("eases home on the first lift, about the fingers, at Survey's spring rate", () => {
    const v = viewer({ tx: -1000, ty: -1000, scale: LIMITS.max });
    const fingers = v.pinch(100, 200);
    const shown = v.get();
    // The content point under the fingers' centre at the lift.
    const docX = (200 - shown.tx) / shown.scale;
    v.send("touchend", [fingers[1]], [fingers[0]]);
    const z0 = Math.log(shown.scale / LIMITS.max);
    // ~95% home by 215 ms (ELASTIC_ZOOM_SPRING_DECAY 14: e^(-14 * 0.215)).
    for (let t = 0; t < 208; t += 16) paint();
    paint(215 - 208);
    expect(Math.log(v.get().scale / LIMITS.max) / z0).toBeCloseTo(Math.exp(-14 * 0.215), 2);
    // The finger left on the glass does not stop it; it lands exactly.
    for (let i = 0; i < 80; i += 1) paint();
    expect(v.get().scale).toBe(LIMITS.max);
    expect((200 - v.get().tx) / v.get().scale).toBeCloseTo(docX, 6);
  });

  it("gives past the quarter-fit-width floor (x0.43 ceiling) and eases back up to it", () => {
    const v = viewer({ tx: 0, ty: 0, scale: LIMITS.min });
    const fingers = v.pinch(200, 100);
    expect(v.get().scale).toBeLessThan(LIMITS.min);
    expect(v.get().scale / LIMITS.min).toBeCloseTo(0.6996, 3);
    v.send("touchend", [], fingers);
    for (let i = 0; i < 90; i += 1) paint();
    expect(v.get().scale).toBe(LIMITS.min);
  });

  it("finishes easing home when a tap lands on a Node the canvas leaves alone", () => {
    const v = viewer({ tx: 0, ty: 0, scale: LIMITS.max });
    const fingers = v.pinch(100, 200);
    v.send("touchend", [], fingers);
    paint();
    expect(v.get().scale).toBeGreaterThan(LIMITS.max);
    const node = document.createElement("button");
    node.setAttribute("data-pin-id", "n1");
    document.body.firstElementChild!.append(node);
    const tap = { identifier: 9, clientX: 50, clientY: 50, radiusX: 1, radiusY: 1, target: node } as unknown as Touch;
    const event = new Event("touchstart", { bubbles: true, cancelable: true });
    Object.defineProperties(event, {
      touches: { value: [tap] }, changedTouches: { value: [tap] },
      targetTouches: { value: [tap] }, timeStamp: { value: clock },
    });
    node.dispatchEvent(event);
    for (let i = 0; i < 90; i += 1) paint();
    expect(v.get().scale).toBe(LIMITS.max);
  });

  it("lands at the limit at once when a wheel or mouse press stops the ease", () => {
    const v = viewer({ tx: 0, ty: 0, scale: LIMITS.max });
    const fingers = v.pinch(100, 200);
    v.send("touchend", [], fingers);
    paint();
    expect(v.get().scale).toBeGreaterThan(LIMITS.max);
    document.body.firstElementChild!.dispatchEvent(new Event("wheel"));
    expect(v.get().scale).toBe(LIMITS.max);
  });

  it("holds hard at the limits under reduced motion", () => {
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: (query: string) => ({ matches: query.includes("reduce"), media: query }),
    });
    const v = viewer({ tx: 0, ty: 0, scale: LIMITS.max });
    v.pinch(100, 200);
    expect(v.get().scale).toBe(LIMITS.max);
    delete (window as { matchMedia?: unknown }).matchMedia;
  });
});

describe("one-finger pan (Survey's elastic edges and flick)", () => {
  it("stretches past the top edge on iOS's rubber band and springs home", () => {
    const v = viewer({ tx: 16, ty: 0, scale: 1 });
    v.send("touchstart", [v.touch(1, 200, 100)]);
    for (let i = 1; i <= 10; i += 1) {
      clock += 100; // slow: no flick
      v.send("touchmove", [v.touch(1, 200, 100 + 20 * i)]);
      paint(0);
    }
    // 200 px of finger past the edge shows (1 - 1 / (200 * 0.55 / 800 + 1)) * 800.
    expect(v.get().ty).toBeCloseTo(96.7033, 3);
    clock += 200;
    v.send("touchend", [], [v.touch(1, 200, 300)]);
    // Critically damped, omega 11: 35.5% left at 200 ms, home by ~600 ms.
    for (let t = 0; t < 192; t += 16) paint();
    paint(8);
    expect(v.get().ty / 96.7033).toBeCloseTo(0.355, 2);
    for (let i = 0; i < 60; i += 1) paint();
    expect(v.get().ty).toBe(0);
  });

  it("never moves across a page that fits across (Survey's rule 1)", () => {
    const v = viewer({ tx: 16, ty: -500, scale: 1 });
    v.send("touchstart", [v.touch(1, 100, 400)]);
    clock += 16;
    v.send("touchmove", [v.touch(1, 260, 400)]);
    paint(0);
    expect(v.get().tx).toBe(16);
  });

  it("throws a flick at the finger's own speed (no boost, Drawboard's iPhone app) and coasts at iOS's rate", () => {
    const v = viewer({ tx: 16, ty: -6000, scale: 1 });
    v.send("touchstart", [v.touch(1, 200, 700)]);
    for (let i = 1; i <= 8; i += 1) {
      clock += 16;
      v.send("touchmove", [v.touch(1, 200, 700 - 3 * 16 * i)]); // 3 px/ms upward
      paint(0);
    }
    const lifted = v.get().ty;
    v.send("touchend", [], [v.touch(1, 200, 700 - 3 * 16 * 8)]);
    for (let i = 0; i < 400; i += 1) paint();
    const travel = lifted - v.get().ty;
    const launch = flickLaunchSpeed(3, TOUCH_PAN_MOMENTUM);
    expect(launch).toBe(3);
    // The exact integral of the glide down to the finger's rest floor.
    expect(travel).toBeGreaterThan((launch - TOUCH_PAN_MOMENTUM.minRestSpeed) * IOS_DECELERATION_TAU_MS * 0.97);
    expect(travel).toBeLessThan(launch * IOS_DECELERATION_TAU_MS);
  });

  it("lets a slow, careful drag stop dead (under Survey's 0.3 px/ms)", () => {
    const v = viewer({ tx: 16, ty: -1500, scale: 1 });
    v.send("touchstart", [v.touch(1, 200, 700)]);
    for (let i = 1; i <= 8; i += 1) {
      clock += 16;
      v.send("touchmove", [v.touch(1, 200, 700 - 0.2 * 16 * i)]);
      paint(0);
    }
    const lifted = v.get().ty;
    v.send("touchend", [], [v.touch(1, 200, 700 - 0.2 * 16 * 8)]);
    for (let i = 0; i < 30; i += 1) paint();
    expect(v.get().ty).toBe(lifted);
  });
});

describe("rails (Survey's panAxisRules.js)", () => {
  // Zoomed in so the page is wider than the view: it may move across.
  const wide = { tx: -400, ty: -3000, scale: 3 };

  it("keeps a near-straight drag exactly straight", () => {
    const v = viewer(wide);
    v.send("touchstart", [v.touch(1, 200, 600)]);
    for (let i = 1; i <= 10; i += 1) {
      clock += 16;
      // 20 px down for every 3 px across: 15% sideways, under the 30% break-off.
      v.send("touchmove", [v.touch(1, 200 + 3 * i, 600 - 20 * i)]);
      paint(0);
    }
    expect(v.get().tx).toBe(-400);
    expect(v.get().ty).toBe(-3200);
  });

  it("lets a clearly diagonal drag move freely", () => {
    const v = viewer(wide);
    v.send("touchstart", [v.touch(1, 200, 600)]);
    for (let i = 1; i <= 10; i += 1) {
      clock += 16;
      v.send("touchmove", [v.touch(1, 200 - 15 * i, 600 - 15 * i)]);
      paint(0);
    }
    expect(v.get().tx).toBeLessThan(-400);
    expect(v.get().ty).toBeLessThan(-3000);
  });
});
