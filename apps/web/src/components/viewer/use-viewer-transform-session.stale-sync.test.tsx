// @vitest-environment jsdom

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useViewerTransformSession } from "./use-viewer-transform-session";

// Walkthru #559 (Codex retest): scroll with the wheel, then pick Grid within
// a moment. The layout switch placed the view on the page, then the wheel's
// delayed React sync put the old view back, over the new layout.

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("a view placed after a wheel scroll is not undone by the scroll's delayed sync", () => {
  const { result } = renderHook(() => useViewerTransformSession({ initialViewerSession: null }));
  const wheel = { tx: 0, ty: -700, scale: 1 };
  act(() => result.current.applyLiveTransform(wheel));
  const placed = { tx: -1074, ty: 20, scale: 1 };
  act(() => result.current.setTransform(placed));
  act(() => {
    vi.advanceTimersByTime(1000);
  });
  expect(result.current.transform).toEqual(placed);
  expect(result.current.transformRef.current).toEqual(placed);
});

it("a wheel scroll on its own still reaches React state", () => {
  const { result } = renderHook(() => useViewerTransformSession({ initialViewerSession: null }));
  const wheel = { tx: 0, ty: -700, scale: 1 };
  act(() => result.current.applyLiveTransform(wheel));
  act(() => {
    vi.advanceTimersByTime(1000);
  });
  expect(result.current.transform).toEqual(wheel);
});
