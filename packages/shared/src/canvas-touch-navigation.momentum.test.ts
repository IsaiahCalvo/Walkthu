// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PAN_MOMENTUM_DECAY_PER_MS,
  flickVelocity,
  installCanvasTouchNavigation,
  momentumStep,
  type CanvasTouchTransform,
} from "./canvas-touch-navigation";

let frames: FrameRequestCallback[] = [];
let clock = 0;
const disposals: (() => void)[] = [];

function fixture(momentum: boolean, bound = -Infinity, noFlick?: (target: EventTarget | null) => boolean) {
  const host = document.createElement("div");
  document.body.append(host);
  host.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 800 } as DOMRect);
  let transform: CanvasTouchTransform = { tx: 0, ty: 0, scale: 1 };
  const apply = vi.fn((next: CanvasTouchTransform) => {
    transform = { ...next, ty: Math.max(bound, next.ty) };
  });
  disposals.push(installCanvasTouchNavigation(host, {
    getTransform: () => transform,
    applyTransform: apply,
    minScale: 0.25,
    maxScale: 4,
    canPan: () => true,
    momentum: () => momentum,
    noFlick,
  }));
  const point = (clientY: number) => ({ identifier: 1, clientX: 200, clientY, target: host }) as Touch;
  const send = (type: string, touches: Touch[], changed = touches, timeStamp = clock) => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperties(event, {
      touches: { value: touches },
      changedTouches: { value: changed },
      targetTouches: { value: touches },
      timeStamp: { value: timeStamp },
    });
    host.dispatchEvent(event);
  };
  return { host, apply, send, point, get: () => transform, set: (next: CanvasTouchTransform) => { transform = next; } };
}

function paint(ms = 16) {
  clock += ms;
  const due = frames;
  frames = [];
  due.forEach((callback) => callback(clock));
}

/** A quick upward flick: 300px in 100ms, lifted at once. */
function flick(f: ReturnType<typeof fixture>) {
  f.send("touchstart", [f.point(600)]);
  for (let i = 1; i <= 5; i += 1) {
    clock += 20;
    f.send("touchmove", [f.point(600 - i * 60)]);
    paint(0);
  }
  f.send("touchend", [], [f.point(300)]);
}

describe("a flick keeps the plan moving, as a phone's scroll does", () => {
  beforeEach(() => {
    frames = [];
    clock = 1000;
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
      frames.push(callback);
      return frames.length;
    });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  });
  afterEach(() => {
    disposals.splice(0).forEach((dispose) => dispose());
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  it("reads the speed of the drag's last stretch, and none from a finger that stopped", () => {
    const samples = [0, 20, 40, 60, 80, 100].map((t) => ({ t, x: 0, y: -3 * t }));
    expect(flickVelocity(samples, 100)).toEqual({ vx: 0, vy: -3 });
    expect(flickVelocity(samples, 200)).toBeNull();
    expect(flickVelocity([{ t: 0, x: 0, y: 0 }, { t: 100, x: 0, y: 10 }], 100)).toBeNull();
  });

  it("slows at iOS's normal rate and travels the exact distance", () => {
    const step = momentumStep({ vx: 0, vy: 2 }, 16);
    expect(step.vy).toBeCloseTo(2 * PAN_MOMENTUM_DECAY_PER_MS ** 16);
    expect(step.dy).toBeGreaterThan(step.vy * 16);
    expect(step.dy).toBeLessThan(2 * 16);
  });

  it("glides on after the lift and slows to a stop", () => {
    const f = fixture(true);
    flick(f);
    const atLift = f.get().ty;
    expect(atLift).toBe(-300);
    paint();
    const first = f.get().ty;
    expect(first).toBeLessThan(atLift);
    let previousStep = atLift - first;
    for (let i = 0; i < 400 && frames.length; i += 1) {
      const before = f.get().ty;
      paint();
      const stepSize = before - f.get().ty;
      expect(stepSize).toBeLessThanOrEqual(previousStep + 1e-9);
      previousStep = stepSize;
    }
    expect(frames.length).toBe(0);
    // About v / -ln(decay) = 3 / 0.002 = 1500px further, not forever.
    expect(atLift - f.get().ty).toBeGreaterThan(1000);
    expect(atLift - f.get().ty).toBeLessThan(1600);
  });

  it("stops at an edge, and when a finger lands", () => {
    const edge = fixture(true, -350);
    flick(edge);
    paint();
    paint();
    expect(edge.get().ty).toBe(-350);
    expect(frames.length).toBe(0);

    const caught = fixture(true);
    flick(caught);
    paint();
    const held = caught.get().ty;
    caught.send("touchstart", [caught.point(100)]);
    paint();
    expect(caught.get().ty).toBe(held);
  });

  // Review: a flick kept writing for ~2.3s, so a zoom, fit or page button
  // pressed during it was undone frame by frame.
  it("stops the moment something else places the view, and leaves it there", () => {
    const f = fixture(true);
    flick(f);
    paint();
    const placed = { tx: 0, ty: -5000, scale: 2 };
    f.set(placed);
    const calls = f.apply.mock.calls.length;
    paint();
    expect(f.apply.mock.calls.length).toBe(calls);
    expect(f.get()).toBe(placed);
    expect(frames.length).toBe(0);
    // Even a fresh copy of the same view counts as someone else's.
    const again = fixture(true);
    flick(again);
    paint();
    again.set({ ...again.get() });
    const before = again.get();
    paint();
    expect(again.get()).toBe(before);
    expect(frames.length).toBe(0);
  });

  // Review: with Select on a phone, a flick could follow a mark's drag.
  it("throws no flick from a touch that started a mark's drag, but still pans", () => {
    const handle = fixture(true, -Infinity, () => true);
    flick(handle);
    expect(handle.get().ty).toBe(-300);
    expect(frames.length).toBe(0);

    // A touch whose pointerdown a mark's move claimed (preventDefault).
    const claimed = fixture(true);
    claimed.host.addEventListener("pointerdown", (event) => event.preventDefault());
    const down = new window.Event("pointerdown", { bubbles: true, cancelable: true });
    Object.defineProperties(down, { pointerType: { value: "touch" }, pointerId: { value: 1 }, isPrimary: { value: true } });
    claimed.host.dispatchEvent(down);
    flick(claimed);
    expect(frames.length).toBe(0);

    // The next touch, on the plan, flicks again.
    const later = fixture(true, -Infinity, (target) => target !== later.host);
    flick(later);
    expect(frames.length).toBe(1);
  });

  it("keeps the old dead stop where momentum is off (the desk)", () => {
    const f = fixture(false);
    flick(f);
    const calls = f.apply.mock.calls.length;
    paint();
    expect(f.apply.mock.calls.length).toBe(calls);
  });
});
