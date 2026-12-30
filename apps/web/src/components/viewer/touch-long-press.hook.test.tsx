// @vitest-environment jsdom
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LONG_PRESS_MS, useTouchLongPress } from "./touch-long-press";

const finger = { pointerType: "touch", pointerId: 1, clientX: 10, clientY: 10 };
const moved = (x: number, pointerId = 1) => new PointerEvent("pointermove", { clientX: x, clientY: 10, pointerId });

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// Each row of Home's list has this hook: 1,000 files put 4,000 listeners on the window.
it("follows the window only while a press is held", () => {
  const add = vi.spyOn(window, "addEventListener");
  const remove = vi.spyOn(window, "removeEventListener");
  const pointers = (spy: typeof add | typeof remove) => spy.mock.calls.filter(([kind]) => String(kind).startsWith("pointer")).length;
  const onFire = vi.fn();
  const { result } = renderHook(() => useTouchLongPress(onFire));
  expect(pointers(add)).toBe(0);

  result.current.onPointerDown(finger);
  expect(pointers(add)).toBe(4);
  vi.advanceTimersByTime(LONG_PRESS_MS);
  expect(onFire).toHaveBeenCalledWith({ x: 10, y: 10, input: "touch" });
  expect(result.current.consumeClick()).toBe(true);
  expect(pointers(remove)).toBe(4);
});

it("ends on a move past the slop, a second finger, or when the row goes", () => {
  const onFire = vi.fn();
  const { result, unmount } = renderHook(() => useTouchLongPress(onFire));
  for (const stop of [
    () => window.dispatchEvent(moved(40)),
    () => window.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 2 })),
    () => window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 })),
    () => result.current.cancelForNativeMenu(),
    unmount,
  ]) {
    result.current.onPointerDown(finger);
    stop();
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(onFire).not.toHaveBeenCalled();
  }
});
