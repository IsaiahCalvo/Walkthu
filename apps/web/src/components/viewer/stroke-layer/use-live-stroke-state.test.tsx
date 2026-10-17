// @vitest-environment jsdom

import { StrictMode } from "react";
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useLiveStrokeState } from "./use-live-stroke-state";

const start = {
  pageKey: "floor-1:0",
  floorId: "floor-1",
  pageIndex: 0,
  kind: "pen" as const,
  points: [{ xPct: 0.2, yPct: 0.2 }],
  pointerId: 7,
};

describe("useLiveStrokeState cancel", () => {
  it("preserves a rapid stroke released before the next animation frame", () => {
    const finalized = vi.fn();
    const { result } = renderHook(() => useLiveStrokeState(finalized));
    act(() => result.current.handleStrokeStart(start));
    act(() => {
      for (let i = 1; i <= 100; i++) result.current.handleStrokePoint({ xPct: i / 100, yPct: 0.4 }, 7);
      result.current.handleStrokeEnd(7);
    });
    expect(finalized).toHaveBeenCalledTimes(1);
    expect(finalized.mock.calls[0]![0].points).toHaveLength(101);
    expect(finalized.mock.calls[0]![0].points.at(-1)).toEqual({ xPct: 1, yPct: 0.4 });
  });
  it("discards pointercancel without finalizing or saving", () => {
    const finalized = vi.fn();
    const { result } = renderHook(() => useLiveStrokeState(finalized));
    act(() => result.current.handleStrokeStart(start));
    act(() => result.current.handleStrokeCancel(7));
    expect(result.current.liveStroke).toBeNull();
    expect(finalized).not.toHaveBeenCalled();
  });

  it("finalizes exactly once under StrictMode and duplicate pointerup", () => {
    const finalized = vi.fn();
    const { result } = renderHook(() => useLiveStrokeState(finalized), {
      wrapper: StrictMode,
    });
    act(() => result.current.handleStrokeStart(start));
    act(() => {
      result.current.handleStrokeEnd(7);
      result.current.handleStrokeEnd(7);
    });
    expect(finalized).toHaveBeenCalledTimes(1);
  });
});
