// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { MOTION_MS } from "./motion";
import { keepGlideThroughStalls } from "./panel-glide";

type Clock = { startTime: number | null };

function bench(animations: Clock[]) {
  const frames: FrameRequestCallback[] = [];
  let now = 0;
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => frames.push(fn));
  Object.defineProperty(document, "timeline", { configurable: true, value: { get currentTime() { return now; } } });
  Object.defineProperty(document, "getAnimations", { configurable: true, value: () => animations });
  return {
    waiting: () => frames.length,
    frameAt(time: number) {
      now = time;
      frames.splice(0).forEach((fn) => fn(time));
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, "timeline");
  Reflect.deleteProperty(document, "getAnimations");
});

// KAL-1054: putting a panel up held one frame past 100 ms. The glide's clock
// ran on under it, so the page stood still and then leapt most of its way.
describe("a glide beside a panel through a late frame", () => {
  it("counts a late frame as one frame, for every part alike", () => {
    const [page, panel, other] = [{ startTime: 1000 }, { startTime: 1000 }, { startTime: 400 }];
    const clock = bench([page, panel, other]);
    keepGlideThroughStalls(1000);
    clock.frameAt(1120);
    expect(1120 - page.startTime).toBeCloseTo(1000 / 60);
    expect(panel.startTime).toBe(page.startTime);
    expect(other.startTime).toBe(400);
    // A second late frame moves the same parts again.
    clock.frameAt(1220);
    expect(1220 - page.startTime).toBeCloseTo(2000 / 60);
  });

  it("holds back for one missed frame at the start, where the steps are biggest, and not later", () => {
    const page = { startTime: 3000 };
    const clock = bench([page]);
    keepGlideThroughStalls(3000);
    clock.frameAt(3033);
    expect(3033 - page.startTime).toBeCloseTo(1000 / 60);
    clock.frameAt(3050);
    const start = page.startTime;
    clock.frameAt(3083);
    expect(page.startTime).toBe(start);
  });

  it("leaves a glide on time alone, and stops looking when it ends", () => {
    const page = { startTime: 5000 };
    const clock = bench([page]);
    keepGlideThroughStalls(5000);
    keepGlideThroughStalls(5000);
    expect(clock.waiting()).toBe(1);
    for (let t = 5016; t < 5000 + MOTION_MS.panel + 32; t += 16) clock.frameAt(t);
    expect(page.startTime).toBe(5000);
    expect(clock.waiting()).toBe(0);
  });
});
