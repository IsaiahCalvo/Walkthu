// @vitest-environment jsdom

import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { followFrames, followersLookNow, onCameraMove, type FrameFollower } from "./follow-frames";

let follower: FrameFollower | null = null;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "setTimeout", "clearTimeout", "performance"] });
});

afterEach(() => {
  follower?.stop();
  follower = null;
  document.body.innerHTML = "";
  vi.useRealTimers();
});

it("looks in every frame at first, then only now and then", () => {
  const run = vi.fn();
  follower = followFrames(run);
  vi.advanceTimersByTime(500);
  expect(run.mock.calls.length).toBeGreaterThan(25);
  vi.advanceTimersByTime(500);
  run.mockClear();
  vi.advanceTimersByTime(1000);
  expect(run.mock.calls.length).toBeLessThanOrEqual(5);
  expect(run.mock.calls.length).toBeGreaterThanOrEqual(3);
});

it("a wheel, a press or a glide wakes it in the next frame, even when the page keeps the event", () => {
  const run = vi.fn();
  follower = followFrames(run);
  for (const sign of ["wheel", "pointerdown", "scroll", "transitionrun", "keydown"]) {
    vi.advanceTimersByTime(2000);
    run.mockClear();
    const box = document.body.appendChild(document.createElement("div"));
    box.addEventListener(sign, (event) => event.stopPropagation());
    box.dispatchEvent(new Event(sign));
    vi.advanceTimersByTime(17);
    expect(run, sign).toHaveBeenCalled();
    vi.advanceTimersByTime(400);
    expect(run.mock.calls.length, sign).toBeGreaterThan(20);
  }
});

it("looks at the end of the frame, where the browser can tell of it, once for each bar", () => {
  let tell = () => {};
  class Told {
    constructor(callback: () => void) { tell = callback; }
    observe() {}
    disconnect() {}
  }
  vi.stubGlobal("ResizeObserver", Told);
  const widths: string[] = [];
  const first = vi.fn();
  const second = vi.fn();
  follower = followFrames(first);
  const other = followFrames(second);
  for (let frame = 0; frame < 3; frame++) {
    vi.advanceTimersByTime(16);
    expect(first).toHaveBeenCalledTimes(frame);
    tell();
    expect(first).toHaveBeenCalledTimes(frame + 1);
    expect(second).toHaveBeenCalledTimes(frame + 1);
    widths.push(document.querySelector<HTMLElement>("body > [aria-hidden]")!.style.width);
  }
  expect(widths[0]).not.toBe(widths[1]);
  expect(widths[1]).not.toBe(widths[2]);
  vi.advanceTimersByTime(16);
  other.stop();
  tell();
  expect(second).toHaveBeenCalledTimes(3);
  vi.unstubAllGlobals();
});

it("at rest looks without asking the browser for a frame", () => {
  class Told {
    observe() {}
    disconnect() {}
  }
  vi.stubGlobal("ResizeObserver", Told);
  const run = vi.fn();
  follower = followFrames(run);
  vi.advanceTimersByTime(1000);
  const box = document.querySelector<HTMLElement>("body > [aria-hidden]")!;
  const width = vi.spyOn(box.style, "width", "set");
  run.mockClear();
  vi.advanceTimersByTime(1000);
  expect(run.mock.calls.length).toBeGreaterThanOrEqual(3);
  expect(width).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});

it("does nothing once stopped", () => {
  const run = vi.fn();
  follower = followFrames(run);
  follower.stop();
  follower.wake();
  vi.advanceTimersByTime(2000);
  expect(run).not.toHaveBeenCalled();
});

it("hears the plan's transform on any box up to the viewer", async () => {
  document.body.innerHTML = '<div data-testid="viewer-viewport"><div id="plan"><i id="pin"></i></div></div>';
  const moved = vi.fn();
  const stop = onCameraMove(document.getElementById("pin")!, moved);
  document.getElementById("plan")!.style.transform = "scale(2)";
  await Promise.resolve();
  expect(moved).toHaveBeenCalledTimes(1);
  stop();
  document.getElementById("plan")!.style.transform = "scale(3)";
  await Promise.resolve();
  expect(moved).toHaveBeenCalledTimes(1);
});

it("looks at once when a glide is set back in the same frame", () => {
  const run = vi.fn();
  follower = followFrames(run);
  followersLookNow();
  expect(run).toHaveBeenCalledTimes(1);
  follower.stop();
  followersLookNow();
  expect(run).toHaveBeenCalledTimes(1);
});
