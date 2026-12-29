// @vitest-environment jsdom

import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { savesInFlight } from "@/lib/saves-in-flight";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import { useStrokeAnnotationActions } from "./use-stroke-annotation-actions";
import {
  keepPendingMark,
  keepPendingMarkChange,
  listPendingMarkChanges,
  listPendingMarks,
} from "./stroke-outbox";

const mutateSavedAnnotationsAction = vi.fn();
const createAnnotationAction = vi.fn();

vi.mock("@/app/actions/annotation-actions", () => ({
  mutateSavedAnnotationsAction: (...args: unknown[]) =>
    mutateSavedAnnotationsAction(...args),
  createAnnotationAction: (...args: unknown[]) =>
    createAnnotationAction(...args),
}));

const walkthroughId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const annotationId = "11111111-1111-4111-8111-111111111111";
const floorId = "ffffffff-ffff-4fff-8fff-ffffffffffff";
const strokeA: AnnotationStroke = {
  points: [{ xPct: 0.2, yPct: 0.2 }],
  geometry: { type: "centerline", segments: [[{ xPct: 0.2, yPct: 0.2 }]] },
  color: "#000000",
  opacity: 1,
  widthPx: 2,
};
const strokeB: AnnotationStroke = {
  ...strokeA,
  points: [{ xPct: 0.3, yPct: 0.3 }],
  geometry: { type: "centerline", segments: [[{ xPct: 0.3, yPct: 0.3 }]] },
};
const strokeC: AnnotationStroke = {
  ...strokeB,
  color: "#ff0000",
};

function annotation(revision = 5, stroke = strokeA): AnnotationRecord {
  return {
    id: annotationId,
    walkthrough_id: walkthroughId,
    floor_id: floorId,
    pageIndex: 0,
    kind: "pen",
    stroke,
    revision,
    updated_at: "2026-12-01T00:00:00.000Z",
  };
}

function wrapper({ children }: PropsWithChildren) {
  return (
    <ViewerActiveStateProvider value={{ isActive: true, walkthroughId }}>
      {children}
    </ViewerActiveStateProvider>
  );
}

function callbacks() {
  return {
    addOptimisticAnnotation: vi.fn(),
    replaceOptimisticAnnotation: vi.fn(),
    removeOptimisticAnnotation: vi.fn(),
    markAnnotationDeleted: vi.fn(),
    restoreAnnotationDeleted: vi.fn(),
    setAnnotationPatch: vi.fn(),
  };
}

describe("useStrokeAnnotationActions offline timeout & mid-flush drain (#611, #613)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it("counts an edit as on its way until the server answers, and the one in line behind it", async () => {
    const answers: Array<(value: unknown) => void> = [];
    mutateSavedAnnotationsAction.mockImplementation(
      () => new Promise((resolve) => answers.push(resolve)),
    );
    const { result } = renderHook(
      () => useStrokeAnnotationActions({ walkthroughId, ...callbacks() }),
      { wrapper },
    );
    const other = { ...annotation(), id: "22222222-2222-4222-8222-222222222222" };
    await act(async () => {
      void result.current.handleStrokeUpdated(annotation(), strokeB);
      void result.current.handleStrokeUpdated(other, strokeB);
    });
    expect(savesInFlight(walkthroughId)).toBe(2);
    await act(async () => answers[0]!({ ok: false, reason: "Save failed." }));
    expect(savesInFlight(walkthroughId)).toBe(1);
    await waitFor(() => expect(answers).toHaveLength(2));
    await act(async () => answers[1]!({ ok: false, reason: "Save failed." }));
    expect(savesInFlight(walkthroughId)).toBe(0);
  });

  it("keeps a queued offline mark on screen and offers Try again when reconnect save times out (#611)", async () => {
    keepPendingMark(walkthroughId, {
      tempId: "optimistic-1",
      input: {
        annotationId,
        mutationId: "33333333-3333-4333-8333-333333333333",
        walkthroughId,
        floorId,
        pageIndex: 0,
        kind: "pen",
        stroke: strokeA,
      },
      record: {
        ...annotation(0, strokeA),
        id: "optimistic-1",
      },
    });

    createAnnotationAction
      .mockResolvedValueOnce({ ok: false, reason: "Save timed out. Try again." })
      .mockResolvedValueOnce({
        ok: true,
        annotation: {
          id: annotationId,
          walkthroughId,
          floorId,
          pageIndex: 0,
          kind: "pen",
          stroke: strokeA,
          revision: 1,
          updatedAt: "2026-12-01T00:01:00.000Z",
        },
      });

    const state = callbacks();
    const { result } = renderHook(
      () => useStrokeAnnotationActions({ walkthroughId, ...state }),
      { wrapper },
    );

    await waitFor(() => expect(createAnnotationAction).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current.mutationError).not.toBeNull());

    expect(state.removeOptimisticAnnotation).not.toHaveBeenCalled();
    expect(result.current.mutationError?.retryable).toBe(true);
    expect(result.current.mutationError?.message).toMatch(/timed out/i);
    expect(result.current.mutationError?.message).not.toMatch(/changed elsewhere/i);
    expect(listPendingMarks(walkthroughId)).toHaveLength(1);

    await act(async () => {
      await result.current.retryMutation();
    });

    await waitFor(() => expect(createAnnotationAction).toHaveBeenCalledTimes(2));
    expect(createAnnotationAction.mock.calls[1]?.[0]).toEqual(
      expect.objectContaining({
        annotationId,
        mutationId: "33333333-3333-4333-8333-333333333333",
      }),
    );
    await waitFor(() => expect(listPendingMarks(walkthroughId)).toEqual([]));
    expect(state.replaceOptimisticAnnotation).toHaveBeenCalledWith(
      "optimistic-1",
      expect.objectContaining({ id: annotationId, revision: 1 }),
    );
    expect(result.current.mutationError).toBeNull();
  });

  it("keeps queued offline mark edits, avoids saying changed elsewhere, and retries in order after timeout (#611)", async () => {
    keepPendingMarkChange(walkthroughId, {
      mutationId: "44444444-4444-4444-8444-444444444444",
      operations: [{ type: "update", annotationId, expectedRevision: 5, stroke: strokeB }],
      patches: [{ annotationId, stroke: strokeB, revision: 6 }],
    });
    keepPendingMarkChange(walkthroughId, {
      mutationId: "55555555-5555-4555-8555-555555555555",
      operations: [{ type: "update", annotationId, expectedRevision: 6, stroke: strokeC }],
      patches: [{ annotationId, stroke: strokeC, revision: 7 }],
    });

    mutateSavedAnnotationsAction
      .mockResolvedValueOnce({ ok: false, reason: "Save timed out. Try again." })
      .mockResolvedValueOnce({
        ok: true,
        mutationId: "44444444-4444-4444-8444-444444444444",
        annotations: [{ id: annotationId, revision: 6, updatedAt: "t1", deletedAt: null, stroke: strokeB }],
      })
      .mockResolvedValueOnce({
        ok: true,
        mutationId: "55555555-5555-4555-8555-555555555555",
        annotations: [{ id: annotationId, revision: 7, updatedAt: "t2", deletedAt: null, stroke: strokeC }],
      });

    const state = callbacks();
    const { result } = renderHook(
      () => useStrokeAnnotationActions({ walkthroughId, ...state }),
      { wrapper },
    );

    await waitFor(() => expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current.mutationError).not.toBeNull());

    expect(result.current.mutationError?.retryable).toBe(true);
    expect(result.current.mutationError?.message).toMatch(/timed out/i);
    expect(result.current.mutationError?.message).not.toMatch(/changed elsewhere/i);
    expect(listPendingMarkChanges(walkthroughId).map((c) => c.mutationId)).toEqual([
      "44444444-4444-4444-8444-444444444444",
      "55555555-5555-4555-8555-555555555555",
    ]);

    await act(async () => {
      await result.current.retryMutation();
    });

    await waitFor(() => expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(3));
    expect(mutateSavedAnnotationsAction.mock.calls[1]?.[0]).toEqual(
      expect.objectContaining({ mutationId: "44444444-4444-4444-8444-444444444444" }),
    );
    expect(mutateSavedAnnotationsAction.mock.calls[2]?.[0]).toEqual(
      expect.objectContaining({ mutationId: "55555555-5555-4555-8555-555555555555" }),
    );
    await waitFor(() => expect(listPendingMarkChanges(walkthroughId)).toEqual([]));
    expect(result.current.mutationError).toBeNull();
  });

  it("uploads a second edit made while the first queued edit is still saving (#613)", async () => {
    keepPendingMarkChange(walkthroughId, {
      mutationId: "66666666-6666-4666-8666-666666666666",
      operations: [{ type: "update", annotationId, expectedRevision: 5, stroke: strokeB }],
      patches: [{ annotationId, stroke: strokeB, revision: 6 }],
    });

    let finishFirst!: (value: unknown) => void;
    mutateSavedAnnotationsAction
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishFirst = resolve;
          }),
      )
      .mockImplementationOnce(async (input: { mutationId: string }) => ({
        ok: true,
        mutationId: input.mutationId,
        annotations: [{ id: annotationId, revision: 7, updatedAt: "t2", deletedAt: null, stroke: strokeC }],
      }));

    const state = callbacks();
    const { result } = renderHook(
      () => useStrokeAnnotationActions({ walkthroughId, ...state }),
      { wrapper },
    );

    await waitFor(() => expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(1));

    // User makes a second edit to the same mark while the first queued edit is still saving.
    await act(async () => {
      await result.current.handleStrokeUpdated(annotation(6, strokeB), strokeC);
    });

    await act(async () => {
      finishFirst({
        ok: true,
        mutationId: "66666666-6666-4666-8666-666666666666",
        annotations: [{ id: annotationId, revision: 6, updatedAt: "t1", deletedAt: null, stroke: strokeB }],
      });
    });

    await waitFor(() => expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(2));
    expect(mutateSavedAnnotationsAction.mock.calls[1]?.[0].operations[0]).toEqual(
      expect.objectContaining({ expectedRevision: 6 }),
    );
    await waitFor(() => expect(listPendingMarkChanges(walkthroughId)).toEqual([]));
    await waitFor(() => expect(result.current.mutationError).toBeNull());
  });

  it("sends marks made with no connection, and their later edits, while the walk is behind Home (KAL-1017)", async () => {
    keepPendingMark(walkthroughId, {
      tempId: `optimistic-${annotationId}`,
      input: { annotationId, mutationId: "33333333-3333-4333-8333-333333333333", walkthroughId, floorId, pageIndex: 0, kind: "pen", stroke: strokeA },
      record: { ...annotation(1), id: `optimistic-${annotationId}` },
      editedStroke: strokeB,
    });
    createAnnotationAction.mockRejectedValue(new TypeError("Failed to fetch"));
    let front = true;
    const inFront = ({ children }: PropsWithChildren) => (
      <ViewerActiveStateProvider value={{ isActive: front, walkthroughId: front ? walkthroughId : null }}>
        {children}
      </ViewerActiveStateProvider>
    );
    const cb = callbacks();
    const { rerender } = renderHook(() => useStrokeAnnotationActions({ walkthroughId, ...cb }), { wrapper: inFront });
    await act(async () => {});
    front = false;
    rerender();
    expect(listPendingMarks(walkthroughId)).toHaveLength(1);

    createAnnotationAction.mockResolvedValue({
      ok: true,
      annotation: { id: annotationId, walkthroughId, floorId, pageIndex: 0, kind: "pen", stroke: strokeA, revision: 1, updatedAt: "2026-12-29T00:00:00.000Z" },
    });
    mutateSavedAnnotationsAction.mockResolvedValue({
      ok: true,
      annotations: [{ id: annotationId, revision: 2, stroke: strokeB, updatedAt: "2026-12-29T00:00:01.000Z" }],
    });
    await act(async () => {
      window.dispatchEvent(new Event("online"));
    });
    await waitFor(() => expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(1));
    expect(listPendingMarks(walkthroughId)).toHaveLength(0);
    expect(cb.replaceOptimisticAnnotation).toHaveBeenCalled();
  });
});
