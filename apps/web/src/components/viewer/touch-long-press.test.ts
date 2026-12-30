import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createLongPressTracker, isBrowserFingerPress, LONG_PRESS_MS, longPressMayArm } from "./touch-long-press";

function harness() {
  const timers: { fn: () => void; ms: number }[] = [];
  const onFire = vi.fn();
  const tracker = createLongPressTracker({
    onFire,
    setTimer: (fn, ms) => timers.push({ fn, ms }) - 1,
    clearTimer: (id) => {
      timers[id] = { fn: () => {}, ms: -1 };
    },
  });
  const elapse = () => timers.forEach((timer) => timer.fn());
  return { tracker, onFire, timers, elapse };
}

describe("touch long press", () => {
  it("arms for a finger or pen, never a mouse", () => {
    expect(longPressMayArm("touch")).toBe(true);
    expect(longPressMayArm("pen")).toBe(true);
    expect(longPressMayArm("mouse")).toBe(false);
  });

  it("fires once after a still hold, at the press point", () => {
    const { tracker, onFire, timers, elapse } = harness();
    tracker.start(100, 200, "touch", 1);
    expect(timers[0]?.ms).toBe(LONG_PRESS_MS);
    tracker.move(106, 195, 1);
    elapse();
    expect(onFire).toHaveBeenCalledWith({ x: 100, y: 200, input: "touch" });
    expect(tracker.isArmed()).toBe(false);
  });

  it("cancels on a move past the slop, a lift, or a cancel", () => {
    for (const stop of [
      (t: ReturnType<typeof createLongPressTracker>) => t.move(100, 215, 1),
      (t: ReturnType<typeof createLongPressTracker>) => t.end(1),
      (t: ReturnType<typeof createLongPressTracker>) => t.cancel(),
    ]) {
      const { tracker, onFire, elapse } = harness();
      tracker.start(100, 200, "pen", 1);
      stop(tracker);
      elapse();
      expect(onFire).not.toHaveBeenCalled();
    }
  });

  it("ignores another finger's moves and lifts", () => {
    const { tracker, onFire, elapse } = harness();
    tracker.start(100, 200, "touch", 1);
    tracker.move(400, 400, 2);
    tracker.end(2);
    elapse();
    expect(onFire).toHaveBeenCalledTimes(1);
  });
});

describe("Android's own long press on the drawing", () => {
  // KAL-1018: a slow drag of a picked mark by its Move handle opened the page's
  // menu and dropped the drag.
  const press = (over: object) => ({ isTrusted: true, pointerType: "touch", ...over }) as unknown as MouseEvent;
  it("is dropped, so a slow drag never opens a menu", () => {
    expect(isBrowserFingerPress(press({}))).toBe(true);
  });
  it("leaves a mouse, a pen's button and our own press alone", () => {
    expect(isBrowserFingerPress(press({ pointerType: "mouse" }))).toBe(false);
    expect(isBrowserFingerPress(press({ pointerType: "pen" }))).toBe(false);
    expect(isBrowserFingerPress(press({ isTrusted: false }))).toBe(false);
  });
});

it("every rule that names the picked mark's grabbers names the Move grip too", () => {
  for (const file of ["blank-page-double-tap.ts", "pdf-imported-annotation-overlay.tsx", "use-viewer-touch-navigation.ts", "selection/use-pan-clicks.ts", "stroke-layer/stroke-layer.tsx"]) {
    const rules = readFileSync(join(import.meta.dirname, file), "utf8").split("\n")
      .filter((line) => line.includes("[data-selection-handle]") && line.includes("[data-add-vertex]"));
    expect(rules.length, file).toBeGreaterThan(0);
    for (const rule of rules) expect(rule, file).toContain("[data-box-move-grip]");
  }
});
