import { describe, expect, it, vi } from "vitest";
import { createModalExitGate } from "./afterModalExit";

function fakeTimers() {
  const frames: Array<() => void> = [];
  const timeouts = new Map<number, () => void>();
  let id = 0;
  return {
    frames,
    timeouts,
    timers: {
      setTimeout: (fn: () => void) => { id += 1; timeouts.set(id, fn); return id; },
      clearTimeout: (handle: unknown) => { timeouts.delete(handle as number); },
      nextFrame: (fn: () => void) => { frames.push(fn); return frames.length; },
    },
  };
}

describe("the next Modal waits for the closing one (iOS)", () => {
  it("runs the step on onDismiss, never in the closing commit", () => {
    const clock = fakeTimers();
    const gate = createModalExitGate({ waitsForDismiss: true, timers: clock.timers });
    const step = vi.fn();
    gate.wait(step);
    expect(step).not.toHaveBeenCalled();
    gate.dismissed();
    expect(step).toHaveBeenCalledTimes(1);
    // The fallback is cleared, so it never runs twice.
    expect(clock.timeouts.size).toBe(0);
    gate.dismissed();
    expect(step).toHaveBeenCalledTimes(1);
  });

  it("falls back to a timer when onDismiss never comes", () => {
    const clock = fakeTimers();
    const gate = createModalExitGate({ waitsForDismiss: true, timers: clock.timers });
    const step = vi.fn();
    gate.wait(step);
    [...clock.timeouts.values()][0]!();
    expect(step).toHaveBeenCalledTimes(1);
  });

  it("waits a frame when onDismiss came first", () => {
    const clock = fakeTimers();
    const gate = createModalExitGate({ waitsForDismiss: true, timers: clock.timers });
    const step = vi.fn();
    gate.dismissed();
    gate.wait(step);
    expect(step).not.toHaveBeenCalled();
    clock.frames.shift()!();
    expect(step).toHaveBeenCalledTimes(1);
  });

  it("drops the step when the Modal opens again, and keeps only the newest", () => {
    const clock = fakeTimers();
    const gate = createModalExitGate({ waitsForDismiss: true, timers: clock.timers });
    const old = vi.fn();
    const newer = vi.fn();
    gate.wait(old);
    gate.wait(newer);
    gate.dismissed();
    expect(old).not.toHaveBeenCalled();
    expect(newer).toHaveBeenCalledTimes(1);
    const dropped = vi.fn();
    gate.wait(dropped);
    gate.cancel();
    gate.dismissed();
    expect(dropped).not.toHaveBeenCalled();
  });

  it("waits one frame where there is no onDismiss (Android)", () => {
    const clock = fakeTimers();
    const gate = createModalExitGate({ waitsForDismiss: false, timers: clock.timers });
    const step = vi.fn();
    gate.wait(step);
    expect(step).not.toHaveBeenCalled();
    clock.frames.shift()!();
    expect(step).toHaveBeenCalledTimes(1);
  });
});
