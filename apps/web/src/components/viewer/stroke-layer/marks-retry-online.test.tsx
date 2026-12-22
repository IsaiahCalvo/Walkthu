// @vitest-environment jsdom

import { act, cleanup, renderHook } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { RETRY_WHILE_ONLINE_MS } from "@/lib/retry-while-online";
import { ServerActionError } from "@/lib/web-runtime/action-client";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import { listPendingMarkChanges } from "./stroke-outbox";
import { useStrokeAnnotationActions } from "./use-stroke-annotation-actions";

const mutate = vi.fn();
vi.mock("@/app/actions/annotation-actions", () => ({
  mutateSavedAnnotationsAction: (...args: unknown[]) => mutate(...args),
  createAnnotationAction: vi.fn(),
}));

const walkthroughId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const stroke = {
  points: [{ xPct: 0.2, yPct: 0.2 }],
  geometry: { type: "centerline" as const, segments: [[{ xPct: 0.2, yPct: 0.2 }]] },
  color: "#000000",
  opacity: 1,
  widthPx: 2,
};
const mark: AnnotationRecord = {
  id: "11111111-1111-4111-8111-111111111111",
  walkthrough_id: walkthroughId,
  floor_id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
  pageIndex: 0,
  kind: "pen",
  stroke,
  revision: 5,
  updated_at: "2026-12-01T00:00:00.000Z",
};
const wrapper = ({ children }: PropsWithChildren) => (
  <ViewerActiveStateProvider value={{ isActive: true, walkthroughId }}>{children}</ViewerActiveStateProvider>
);

function setup() {
  const state = {
    addOptimisticAnnotation: vi.fn(),
    replaceOptimisticAnnotation: vi.fn(),
    removeOptimisticAnnotation: vi.fn(),
    markAnnotationDeleted: vi.fn(),
    restoreAnnotationDeleted: vi.fn(),
    setAnnotationPatch: vi.fn(),
  };
  const { result } = renderHook(() => useStrokeAnnotationActions({ walkthroughId, ...state }), { wrapper });
  return { state, result };
}

describe("a mark edit whose save got no answer while the browser stayed online (#1002)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.localStorage.clear();
    mutate.mockReset();
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it.each([
    ["a dropped request", () => Promise.reject(new ServerActionError("network error.", { isTransportError: true }))],
    ["an ended sign-in", () => Promise.resolve(undefined)],
  ])("keeps the edit after %s and sends it by itself", async (_name, fail) => {
    mutate.mockImplementationOnce(fail);
    const { state, result } = setup();
    await act(async () => {
      await result.current.handleEraseAnnotation(mark);
    });
    expect(listPendingMarkChanges(walkthroughId)).toHaveLength(1);
    expect(state.restoreAnnotationDeleted).not.toHaveBeenCalled();

    mutate.mockResolvedValue({
      ok: true,
      annotations: [{ id: mark.id, revision: 6, updatedAt: "2026-12-01T00:01:00.000Z" }],
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(RETRY_WHILE_ONLINE_MS + 10);
    });
    expect(mutate).toHaveBeenCalledTimes(2);
    expect(mutate.mock.calls[1]![0].mutationId).toBe(mutate.mock.calls[0]![0].mutationId);
    expect(listPendingMarkChanges(walkthroughId)).toHaveLength(0);
  });
});
