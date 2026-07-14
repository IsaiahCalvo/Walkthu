// @vitest-environment jsdom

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
  it("discards pointercancel without finalizing or saving", () => {
    const finalized = vi.fn();
    const { result } = renderHook(() => useLiveStrokeState(finalized));
    act(() => result.current.handleStrokeStart(start));
    act(() => result.current.handleStrokeCancel(7));
    expect(result.current.liveStroke).toBeNull();
    expect(finalized).not.toHaveBeenCalled();
  });
});
