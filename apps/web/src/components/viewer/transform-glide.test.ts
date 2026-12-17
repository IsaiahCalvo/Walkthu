import { describe, expect, it } from "vitest";
import { ZOOM_GLIDE_MS, createZoomGlide, easeOutCubic, retargetZoomGlide, stepZoomGlide } from "./zoom-glide";
import { PAGE_GLIDE_MS, createTransformGlider, glideFrame, pageGlideStart } from "./transform-glide";
import { DESK_ZOOM_STEP, PHONE_ZOOM_STEP, zoomStepFactor } from "./use-viewer-zoom-controls";
import type { ViewerTransform } from "./viewer-transform";

describe("the zoom glide (Survey utils/zoomGlide.js)", () => {
  it("eases out over 220ms and lands exactly on its target", () => {
    expect(ZOOM_GLIDE_MS).toBe(220);
    let glide = createZoomGlide({ from: 1, to: 2, now: 0 });
    const half = stepZoomGlide(glide, 110);
    // Ease out: past halfway (in log scale) at half the time, never past 2.
    expect(Math.log(half.shown) / Math.log(2)).toBeGreaterThan(0.6);
    expect(half.shown).toBeLessThan(2);
    glide = stepZoomGlide(glide, 220);
    expect(glide.done).toBe(true);
    expect(glide.shown).toBe(2);
  });

  it("never overshoots, and a second press carries on from what is shown", () => {
    let glide = createZoomGlide({ from: 1, to: 1.25, now: 0 });
    glide = stepZoomGlide(glide, 60);
    const shownAtPress = glide.shown;
    glide = retargetZoomGlide(glide, { to: 1.5625, now: 60 });
    expect(glide.from).toBe(shownAtPress);
    let last = shownAtPress;
    for (let t = 70; t <= 300; t += 10) {
      glide = stepZoomGlide(glide, t);
      expect(glide.shown).toBeGreaterThanOrEqual(last);
      expect(glide.shown).toBeLessThanOrEqual(1.5625);
      last = glide.shown;
    }
    expect(glide.shown).toBe(1.5625);
  });

  it("uses the cubic ease out", () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(0.5)).toBe(0.875);
    expect(easeOutCubic(2)).toBe(1);
  });
});

describe("the phone's zoom step", () => {
  it("is Survey's 1.25x on a phone; the desk keeps 1.2x", () => {
    expect(zoomStepFactor(true)).toBe(PHONE_ZOOM_STEP);
    expect(PHONE_ZOOM_STEP).toBe(1.25);
    expect(zoomStepFactor(false)).toBe(DESK_ZOOM_STEP);
  });
});

describe("a view glide", () => {
  it("keeps the zoom's fixed point still all the way", () => {
    // Zoom 1 -> 2 about screen point (100, 100): tx = 100 - 100 * s.
    const from = { tx: 0, ty: 0, scale: 1 };
    const to = { tx: -100, ty: -100, scale: 2 };
    const state = { from, to, zoom: createZoomGlide({ from: 1, to: 2, now: 0 }), t0: 0, durationMs: 220 };
    const { next } = glideFrame(state, 80);
    expect(next.tx).toBeCloseTo(100 - 100 * next.scale);
    expect(next.ty).toBeCloseTo(100 - 100 * next.scale);
  });

  it("moves a page glide on the ease out and ends on its target", () => {
    const state = { from: { tx: 0, ty: 0, scale: 1 }, to: { tx: 0, ty: -800, scale: 1 }, zoom: null, t0: 0, durationMs: PAGE_GLIDE_MS };
    expect(glideFrame(state, 125).next.ty).toBeCloseTo(-800 * 0.875);
    expect(glideFrame(state, 250)).toMatchObject({ next: state.to, done: true });
  });

  it("lands a long jump one screen short first", () => {
    const from = { tx: 0, ty: 0, scale: 1 };
    expect(pageGlideStart(from, { tx: 5, ty: -5000, scale: 1 }, 700)).toEqual({ tx: 5, ty: -4300, scale: 1 });
    expect(pageGlideStart(from, { tx: 0, ty: 3000, scale: 1 }, 700)).toEqual({ tx: 0, ty: 2300, scale: 1 });
    expect(pageGlideStart(from, { tx: 0, ty: -1200, scale: 1 }, 700)).toBe(from);
  });
});

function fakeClock() {
  let time = 0;
  let queued: ((now: number) => void) | null = null;
  return {
    now: () => time,
    requestFrame: (callback: (now: number) => void) => {
      queued = callback;
      return 1;
    },
    cancelFrame: () => {
      queued = null;
    },
    tick(ms: number) {
      time += ms;
      const callback = queued;
      queued = null;
      callback?.(time);
    },
    get pending() {
      return queued !== null;
    },
  };
}

describe("the glider", () => {
  function setup() {
    const clock = fakeClock();
    let current: ViewerTransform = { tx: 0, ty: 0, scale: 1 };
    const writes: Array<{ next: ViewerTransform; final: boolean }> = [];
    const glider = createTransformGlider({
      read: () => current,
      write: (next, final) => {
        current = next;
        writes.push({ next, final });
      },
      ...clock,
    });
    return { clock, glider, writes, set: (next: ViewerTransform) => (current = next), get: () => current };
  }

  it("writes frames, then lands the last one in state", () => {
    const { clock, glider, writes, get } = setup();
    glider.glideTo({ tx: -10, ty: -10, scale: 1.25 });
    expect(glider.target()).toEqual({ tx: -10, ty: -10, scale: 1.25 });
    clock.tick(16);
    expect(writes.at(-1)?.final).toBe(false);
    for (let i = 0; i < 20; i += 1) clock.tick(16);
    expect(writes.at(-1)).toEqual({ next: { tx: -10, ty: -10, scale: 1.25 }, final: true });
    expect(get().scale).toBe(1.25);
    expect(glider.target()).toBeNull();
    expect(clock.pending).toBe(false);
  });

  it("stops where it is when someone else moves the view", () => {
    const { clock, glider, writes, set } = setup();
    glider.glideTo({ tx: 0, ty: -900, scale: 1 }, { durationMs: PAGE_GLIDE_MS });
    clock.tick(16);
    const count = writes.length;
    set({ tx: 3, ty: 4, scale: 1 }); // a pinch
    clock.tick(16);
    expect(writes.length).toBe(count);
    expect(glider.target()).toBeNull();
  });

  it("jumps to a long jump's start before it glides", () => {
    const { clock, glider, writes } = setup();
    glider.glideTo({ tx: 0, ty: -5000, scale: 1 }, { durationMs: PAGE_GLIDE_MS, start: { tx: 0, ty: -4300, scale: 1 } });
    expect(writes[0]).toEqual({ next: { tx: 0, ty: -4300, scale: 1 }, final: false });
    clock.tick(300);
    expect(writes.at(-1)).toEqual({ next: { tx: 0, ty: -5000, scale: 1 }, final: true });
  });
});
