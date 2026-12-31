// @vitest-environment jsdom

import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import { useStrokeAnnotationActions } from "./use-stroke-annotation-actions";
import { useAnnotationMutationGate } from "./use-annotation-mutation-gate";
import { shapeDraftStroke } from "./shape-geometry";
import { listPendingMarkChanges, listPendingMarks } from "./stroke-outbox";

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
const secondAnnotationId = "22222222-2222-4222-8222-222222222222";
const floorId = "ffffffff-ffff-4fff-8fff-ffffffffffff";
const previous: AnnotationStroke = {
  points: [{ xPct: 0.2, yPct: 0.2 }],
  geometry: {
    type: "centerline",
    segments: [[{ xPct: 0.2, yPct: 0.2 }]],
  },
  color: "#000000",
  opacity: 1,
  widthPx: 2,
};
const next: AnnotationStroke = {
  ...previous,
  points: [{ xPct: 0.3, yPct: 0.3 }],
  geometry: {
    type: "centerline",
    segments: [[{ xPct: 0.3, yPct: 0.3 }]],
  },
};

function annotation(
  id = annotationId,
  revision: number | undefined = 5,
): AnnotationRecord {
  return {
    id,
    walkthrough_id: walkthroughId,
    floor_id: floorId,
    pageIndex: 0,
    kind: "pen",
    stroke: previous,
    revision,
    updated_at: "2026-07-14T00:00:00.000Z",
  };
}

function wrapper({
  children,
  isActive = true,
  activeWalkthroughId = walkthroughId,
}: PropsWithChildren<{
  isActive?: boolean;
  activeWalkthroughId?: string | null;
}>) {
  return (
    <ViewerActiveStateProvider
      value={{ isActive, walkthroughId: activeWalkthroughId }}
    >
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

function renderActions(
  state: ReturnType<typeof callbacks> & Pick<Parameters<typeof useStrokeAnnotationActions>[0], "onSavedMutationConfirmed"> = callbacks(),
) {
  return {
    state,
    ...renderHook(
      () => useStrokeAnnotationActions({ walkthroughId, ...state }),
      { wrapper: ({ children }) => wrapper({ children }) },
    ),
  };
}

function deferredResponse() {
  let resolve!: (value: unknown) => void;
  const promise = new Promise<unknown>((finish) => { resolve = finish; });
  return { promise, resolve };
}

const latest: AnnotationStroke = {
  ...previous,
  points: [{ xPct: 0.4, yPct: 0.4 }],
  geometry: {
    type: "centerline",
    segments: [[{ xPct: 0.4, yPct: 0.4 }]],
  },
};

function savedRow(stroke: AnnotationStroke, revision: number) {
  return {
    id: annotationId,
    stroke,
    revision,
    updatedAt: "2026-07-14T00:00:02.000Z",
    deletedAt: null,
  };
}

async function beginCreateWithEdit(onStep?: (gateBusy: boolean) => void) {
  const state = callbacks();
  const { result } = renderHook(() => {
    const gate = useAnnotationMutationGate();
    const onCreateConfirmed = () => onStep?.(gate.isBusy());
    return { gate, ...useStrokeAnnotationActions({ walkthroughId, mutationGate: gate, onCreateConfirmed, ...state }) };
  }, { wrapper: ({ children }) => wrapper({ children }) });
  const response = deferredResponse();
  createAnnotationAction.mockReturnValueOnce(response.promise);
  let saving!: Promise<boolean>;
  act(() => {
    saving = result.current.handleStrokeFinalized({
      pageKey: `${floorId}:0`,
      floorId,
      pageIndex: 0,
      kind: "pen",
      points: previous.points,
      pointerId: 1,
    });
  });
  const optimistic = state.addOptimisticAnnotation.mock.calls[0]![0] as AnnotationRecord;
  await act(() => result.current.handleStrokeUpdated(optimistic, next));
  const finishCreate = () => act(async () => {
    response.resolve({
      ok: true,
      annotation: { ...savedRow(previous, 1), walkthroughId, floorId, pageIndex: 0, kind: "pen" },
    });
    await saving;
  });
  return { state, result, finishCreate };
}

describe("useStrokeAnnotationActions", () => {
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("waits for another release when a competing waiter wins the gate", async () => {
    const { result, state, finishCreate } = await beginCreateWithEdit();
    const { gate } = result.current;
    const compete = () => {
      const unsubscribe = gate.onRelease!(() => {
        unsubscribe();
        expect(gate.tryAcquire()).toBe(true);
      });
    };
    mutateSavedAnnotationsAction.mockResolvedValueOnce({
      ok: true, annotations: [savedRow(latest, 2)],
    });

    compete();
    await finishCreate();
    compete();
    await act(async () => gate.release());
    expect(gate.isBusy()).toBe(true);
    expect(mutateSavedAnnotationsAction).not.toHaveBeenCalled();

    const real = state.replaceOptimisticAnnotation.mock.calls[0]![1] as AnnotationRecord;
    await act(() => result.current.handleStrokeUpdated(real, latest));
    await act(async () => gate.release());

    expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(1);
    expect(mutateSavedAnnotationsAction).toHaveBeenCalledWith(expect.objectContaining({
      operations: [{ type: "update", annotationId, expectedRevision: 1, stroke: latest }],
    }));
    expect(result.current.mutationError).toBeNull();
  });

  it("tells a new mark's step before the change made to it meanwhile takes the gate", async () => {
    // A step told while the gate is held is not kept: Undo left the mark there.
    const steps: boolean[] = [];
    const { finishCreate } = await beginCreateWithEdit((gateBusy) => steps.push(gateBusy));
    mutateSavedAnnotationsAction.mockResolvedValueOnce({ ok: true, annotations: [savedRow(next, 2)] });
    await finishCreate();
    expect(steps).toEqual([false]);
    expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(1);
  });

  it("paints and saves the latest real-ID edit after the first replay finishes", async () => {
    const { result, state, finishCreate } = await beginCreateWithEdit();
    const firstSave = deferredResponse();
    mutateSavedAnnotationsAction.mockReturnValueOnce(firstSave.promise).mockResolvedValueOnce({
      ok: true, annotations: [savedRow(latest, 3)],
    });

    await finishCreate();
    expect(result.current.gate.isBusy()).toBe(true);
    expect(mutateSavedAnnotationsAction).toHaveBeenCalledWith(expect.objectContaining({
      operations: [{ type: "update", annotationId, expectedRevision: 1, stroke: next }],
    }));
    const real = state.replaceOptimisticAnnotation.mock.calls[0]![1] as AnnotationRecord;
    await act(() => result.current.handleStrokeUpdated(real, previous));
    await act(() => result.current.handleStrokeUpdated(real, latest));
    expect(state.setAnnotationPatch).toHaveBeenLastCalledWith(annotationId, expect.objectContaining({
      stroke: latest,
    }));
    expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(1);
    expect(result.current.mutationError).toBeNull();
    state.setAnnotationPatch.mockClear();

    await act(async () => {
      firstSave.resolve({ ok: true, annotations: [savedRow(next, 2)] });
    });
    expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(2);
    expect(mutateSavedAnnotationsAction).toHaveBeenLastCalledWith(expect.objectContaining({
      operations: [{ type: "update", annotationId, expectedRevision: 2, stroke: latest }],
    }));
    expect(state.setAnnotationPatch.mock.calls.map(([, patch]) => patch.stroke)).toEqual([
      latest, latest, latest,
    ]);
    expect(result.current.mutationError).toBeNull();
  });

  it("saves one mutation and records one history step after a multi-mark opacity preview", async () => {
    const annotations = [annotation(), annotation(secondAnnotationId)];
    const onSavedMutationConfirmed = vi.fn((..._args: unknown[]) => {});
    const state = callbacks();
    mutateSavedAnnotationsAction.mockResolvedValue({
      ok: true,
      annotations: annotations.map((mark) => ({
        id: mark.id,
        revision: 6,
        updatedAt: mark.updated_at,
        stroke: { ...mark.stroke, opacity: 0.05 },
      })),
    });
    renderHook(() => useStrokeAnnotationActions({ walkthroughId, ...state, onSavedMutationConfirmed }), {
      wrapper: ({ children }) => wrapper({ children }),
    });
    act(() => {
      for (const value of [0.5, 0.23, 0.05]) {
        dispatchWalkthroughEvent("walkthrough.stroke.opacity.preview", { walkthroughId, channel: "opacity", value });
      }
    });
    expect(mutateSavedAnnotationsAction).not.toHaveBeenCalled();
    await act(async () => {
      dispatchWalkthroughEvent("walkthrough.stroke.opacity.commit", {
        walkthroughId, channel: "opacity", value: 0.05, annotations,
      });
    });
    expect(mutateSavedAnnotationsAction).toHaveBeenCalledOnce();
    expect(mutateSavedAnnotationsAction).toHaveBeenCalledWith(expect.objectContaining({
      operations: annotations.map((mark) => expect.objectContaining({
        annotationId: mark.id,
        expectedRevision: 5,
        stroke: expect.objectContaining({ color: "#000000", opacity: 0.05 }),
      })),
    }));
    expect(onSavedMutationConfirmed).toHaveBeenCalledOnce();
    expect(onSavedMutationConfirmed.mock.calls[0]?.[0]).toHaveLength(2);
  });

  it("fails closed when the exact cached viewer is missing or inactive", async () => {
    const state = callbacks();
    const { result } = renderHook(
      () => useStrokeAnnotationActions({ walkthroughId, ...state }),
      {
        wrapper: ({ children }) =>
          wrapper({
            children,
            isActive: true,
            activeWalkthroughId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
          }),
      },
    );
    await act(() => result.current.handleStrokeUpdated(annotation(), next));
    expect(mutateSavedAnnotationsAction).not.toHaveBeenCalled();
    expect(state.setAnnotationPatch).not.toHaveBeenCalled();
    expect(result.current.mutationError?.message).toMatch(/active viewer/i);
  });

  it("fails closed before optimistic state when revision is unavailable", async () => {
    const { result, state } = renderActions();
    await act(() =>
      result.current.handleStrokeUpdated(
        { ...annotation(), revision: undefined },
        next,
      ),
    );
    expect(mutateSavedAnnotationsAction).not.toHaveBeenCalled();
    expect(state.setAnnotationPatch).not.toHaveBeenCalled();
    expect(result.current.mutationError?.message).toMatch(/reload/i);
  });

  it("uses the create result revision for an immediate saved-stroke update", async () => {
    createAnnotationAction.mockResolvedValue({
      ok: true,
      annotation: {
        id: annotationId,
        walkthroughId,
        floorId,
        pageIndex: 0,
        kind: "pen",
        stroke: previous,
        revision: 1,
        updatedAt: "2026-07-14T00:00:01.000Z",
      },
    });
    mutateSavedAnnotationsAction.mockResolvedValue({
      ok: true,
      mutationId: "ignored",
      annotations: [
        {
          id: annotationId,
          revision: 2,
          updatedAt: "2026-07-14T00:00:02.000Z",
          deletedAt: null,
          stroke: next,
        },
      ],
    });
    const { result, state } = renderActions();
    await act(() =>
      result.current.handleStrokeFinalized({
        pageKey: `${floorId}:0`,
        floorId,
        pageIndex: 0,
        kind: "pen",
        points: previous.points,
        pointerId: 1,
      }),
    );
    const created = state.replaceOptimisticAnnotation.mock.calls[0]?.[1] as
      AnnotationRecord | undefined;
    expect(created?.revision).toBe(1);

    await act(() => result.current.handleStrokeUpdated(created!, next));
    expect(mutateSavedAnnotationsAction).toHaveBeenCalledWith(
      expect.objectContaining({
        operations: [
          expect.objectContaining({
            annotationId,
            expectedRevision: 1,
            type: "update",
          }),
        ],
      }),
    );
    expect(state.setAnnotationPatch).toHaveBeenLastCalledWith(annotationId, {
      stroke: next,
      revision: 2,
      updated_at: "2026-07-14T00:00:02.000Z",
    });
  });

  it("retries a lost create response with the same annotation and mutation ids", async () => {
    createAnnotationAction
      .mockResolvedValueOnce({ ok: false, reason: "Connection interrupted." })
      .mockResolvedValueOnce({
        ok: true,
        annotation: {
          id: annotationId,
          walkthroughId,
          floorId,
          pageIndex: 0,
          kind: "pen",
          stroke: previous,
          revision: 1,
          updatedAt: "2026-07-14T00:00:01.000Z",
        },
      });
    const onCreateConfirmed = vi.fn();
    const state = callbacks();
    const { result } = renderHook(
      () =>
        useStrokeAnnotationActions({
          walkthroughId,
          ...state,
          onCreateConfirmed,
        }),
      { wrapper: ({ children }) => wrapper({ children }) },
    );
    await act(() =>
      result.current.handleStrokeFinalized({
        pageKey: `${floorId}:0`,
        floorId,
        pageIndex: 0,
        kind: "pen",
        points: previous.points,
        pointerId: 1,
      }),
    );
    expect(result.current.mutationError?.retryable).toBe(true);
    await act(() => result.current.retryMutation());
    expect(createAnnotationAction).toHaveBeenCalledTimes(2);
    const first = createAnnotationAction.mock.calls[0]![0];
    const second = createAnnotationAction.mock.calls[1]![0];
    expect(second.annotationId).toBe(first.annotationId);
    expect(second.mutationId).toBe(first.mutationId);
    expect(onCreateConfirmed).toHaveBeenCalledTimes(1);
  });

  it("keeps a mark drawn offline and saves it with the same ids once back online (KAL-687)", async () => {
    window.localStorage.clear();
    createAnnotationAction.mockRejectedValueOnce(new Error("Failed to fetch"));
    // Opening the viewer tries the (empty) queue first; nothing to send.
    const { result, state } = renderActions();
    await act(() =>
      result.current.handleStrokeFinalized({
        pageKey: `${floorId}:0`,
        floorId,
        pageIndex: 0,
        kind: "pen",
        points: previous.points,
        pointerId: 1,
      }),
    );
    expect(state.removeOptimisticAnnotation).not.toHaveBeenCalled();
    expect(result.current.mutationError?.message).toMatch(/kept on this device/);
    expect(result.current.mutationError?.retryable).toBe(false);

    createAnnotationAction.mockResolvedValueOnce({
      ok: true,
      annotation: {
        id: annotationId,
        walkthroughId,
        floorId,
        pageIndex: 0,
        kind: "pen",
        stroke: previous,
        revision: 1,
        updatedAt: "2026-07-14T00:00:01.000Z",
      },
    });
    await act(async () => {
      window.dispatchEvent(new Event("online"));
    });
    await waitFor(() => expect(state.replaceOptimisticAnnotation).toHaveBeenCalledTimes(1));
    const first = createAnnotationAction.mock.calls[0]![0];
    const second = createAnnotationAction.mock.calls[1]![0];
    expect(second.annotationId).toBe(first.annotationId);
    expect(second.mutationId).toBe(first.mutationId);
    await waitFor(() => expect(result.current.mutationError).toBeNull());
    expect(listPendingMarks(walkthroughId)).toEqual([]);
  });

  it.each(["line", "arrow", "rect", "ellipse"] as const)(
    "preserves the %s marker through a saved style update",
    async (kind) => {
      const shaped = shapeDraftStroke({
        tool: `shape-${kind}`,
        start: { xPct: 0.2, yPct: 0.2 },
        end: { xPct: 0.7, yPct: 0.7 },
        constrain: false,
        pageWidth: 1_000,
        pageHeight: 500,
        color: "#000000",
        widthPx: 2,
      })!;
      const styled = { ...shaped, color: "#ff0000", widthPx: 5 };
      mutateSavedAnnotationsAction.mockResolvedValue({
        ok: true,
        mutationId: "33333333-3333-4333-8333-333333333333",
        annotations: [
          {
            id: annotationId,
            revision: 6,
            updatedAt: "2026-07-14T00:00:01.000Z",
            deletedAt: null,
            stroke: styled,
          },
        ],
      });
      const { result, state } = renderActions();
      await act(() =>
        result.current.handleStrokeUpdated(
          { ...annotation(), stroke: shaped },
          styled,
        ),
      );
      expect(
        mutateSavedAnnotationsAction.mock.calls[0]![0].operations[0].stroke
          .shape,
      ).toEqual({ kind });
      expect(state.setAnnotationPatch).toHaveBeenLastCalledWith(
        annotationId,
        expect.objectContaining({ stroke: expect.objectContaining({ shape: { kind } }) }),
      );
    },
  );

  it("uses the create result revision for an immediate saved-stroke delete", async () => {
    createAnnotationAction.mockResolvedValue({
      ok: true,
      annotation: {
        id: annotationId,
        walkthroughId,
        floorId,
        pageIndex: 0,
        kind: "pen",
        stroke: previous,
        revision: 1,
        updatedAt: "2026-07-14T00:00:01.000Z",
      },
    });
    mutateSavedAnnotationsAction.mockResolvedValue({
      ok: true,
      mutationId: "ignored",
      annotations: [
        {
          id: annotationId,
          revision: 2,
          updatedAt: "2026-07-14T00:00:02.000Z",
          deletedAt: "2026-07-14T00:00:02.000Z",
        },
      ],
    });
    const { result, state } = renderActions();
    await act(() =>
      result.current.handleStrokeFinalized({
        pageKey: `${floorId}:0`,
        floorId,
        pageIndex: 0,
        kind: "pen",
        points: previous.points,
        pointerId: 1,
      }),
    );
    const created = state.replaceOptimisticAnnotation.mock.calls[0]?.[1] as
      AnnotationRecord | undefined;

    await act(() => result.current.handleEraseAnnotation(created!));
    expect(mutateSavedAnnotationsAction).toHaveBeenCalledWith(
      expect.objectContaining({
        operations: [
          {
            annotationId,
            expectedRevision: 1,
            type: "delete",
          },
        ],
      }),
    );
    expect(state.markAnnotationDeleted).toHaveBeenCalledWith(annotationId);
    expect(state.restoreAnnotationDeleted).not.toHaveBeenCalled();
  });

  it("persists partial erase updates and deletes in one ordered batch", async () => {
    const second = annotation(secondAnnotationId, 8);
    mutateSavedAnnotationsAction.mockResolvedValue({
      ok: true,
      mutationId: "ignored",
      annotations: [
        {
          id: annotationId,
          revision: 6,
          updatedAt: "updated",
          deletedAt: null,
          stroke: next,
        },
        {
          id: secondAnnotationId,
          revision: 9,
          updatedAt: "deleted",
          deletedAt: "deleted",
        },
      ],
    });
    const { result, state } = renderActions();
    await act(() =>
      result.current.handlePartialErase([
        { annotation: annotation(), stroke: next },
        { annotation: second, stroke: null },
      ]),
    );

    const input = mutateSavedAnnotationsAction.mock.calls[0]?.[0];
    expect(input.operations).toEqual([
      {
        type: "update",
        annotationId,
        expectedRevision: 5,
        stroke: next,
      },
      {
        type: "delete",
        annotationId: secondAnnotationId,
        expectedRevision: 8,
      },
    ]);
    expect(state.markAnnotationDeleted).toHaveBeenCalledWith(
      secondAnnotationId,
    );
    expect(state.setAnnotationPatch).toHaveBeenLastCalledWith(annotationId, {
      stroke: next,
      revision: 6,
      updated_at: "updated",
    });
  });

  it("rolls a stale revision back and says someone else changed it", async () => {
    mutateSavedAnnotationsAction.mockResolvedValue({
      ok: false,
      reason: "Annotation changed. Refresh and try again.",
    });
    const { result, state } = renderActions();
    await act(() => result.current.handleStrokeUpdated(annotation(), next));
    expect(state.setAnnotationPatch).toHaveBeenLastCalledWith(
      annotationId,
      expect.objectContaining({ stroke: previous, revision: 5 }),
    );
    expect(result.current.mutationError).toEqual(
      expect.objectContaining({ retryable: false }),
    );
    expect(result.current.mutationError?.message).toMatch(/someone else changed/i);
  });

  it("says a locked document is locked, with nothing to try again (KAL-1048)", async () => {
    // The server fails the call for a locked walk, so waiting work stays waiting.
    const locked = new Error("This document is locked.");
    mutateSavedAnnotationsAction.mockRejectedValue(locked);
    createAnnotationAction.mockRejectedValue(locked);
    const { result } = renderActions();
    const says = { message: "That wasn’t saved, because this document is locked.", retryable: false };
    await act(() => result.current.handleStrokeUpdated(annotation(), next));
    expect(result.current.mutationError).toEqual(expect.objectContaining(says));
    act(() => result.current.dismissMutationError());
    await act(() =>
      result.current.handleStrokeFinalized({
        pageKey: `${floorId}:0`,
        floorId,
        pageIndex: 0,
        kind: "pen",
        points: previous.points,
        pointerId: 1,
      }),
    );
    expect(result.current.mutationError).toEqual(expect.objectContaining(says));
  });

  it("replays a failed request with the exact mutation id", async () => {
    mutateSavedAnnotationsAction
      .mockResolvedValueOnce({
        ok: false,
        reason: "Save failed.",
      })
      .mockResolvedValueOnce({
        ok: true,
        mutationId: "ignored",
        annotations: [
          {
            id: annotationId,
            revision: 6,
            updatedAt: "updated",
            deletedAt: null,
            stroke: next,
          },
        ],
      });
    const { result, state } = renderActions();
    await act(() => result.current.handleStrokeUpdated(annotation(), next));
    expect(state.setAnnotationPatch).toHaveBeenLastCalledWith(
      annotationId,
      expect.objectContaining({ stroke: previous, revision: 5 }),
    );
    expect(result.current.mutationError?.retryable).toBe(true);
    const firstMutationId =
      mutateSavedAnnotationsAction.mock.calls[0]?.[0].mutationId;

    await act(() => result.current.retryMutation());
    expect(mutateSavedAnnotationsAction.mock.calls[1]?.[0].mutationId).toBe(
      firstMutationId,
    );
    expect(state.setAnnotationPatch).toHaveBeenLastCalledWith(annotationId, {
      stroke: next,
      revision: 6,
      updated_at: "updated",
    });
  });

  it("keeps offline edits to a saved mark in order and sends them once back online (KAL-688)", async () => {
    window.localStorage.clear();
    mutateSavedAnnotationsAction.mockRejectedValue(new Error("Failed to fetch"));
    const { result, state } = renderActions();
    // Let the opening try of the (empty) queue finish.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    await act(() => result.current.handleStrokeUpdated(annotation(), next));
    // Kept on screen with the revision the server will give it.
    expect(state.setAnnotationPatch).toHaveBeenLastCalledWith(
      annotationId,
      expect.objectContaining({ stroke: next, revision: 6 }),
    );
    expect(result.current.mutationError?.message).toMatch(/kept on this device/);

    // A second edit, still offline, lines up behind the first: it is never
    // sent ahead of it (the only call is a try of the queue, oldest first).
    const third: AnnotationStroke = { ...next, color: "#ff0000" };
    await act(() => result.current.handleStrokeUpdated(annotation(annotationId, 6), third));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    const offlineCalls = mutateSavedAnnotationsAction.mock.calls.length;
    expect(
      mutateSavedAnnotationsAction.mock.calls.map((call) => call[0].operations[0].expectedRevision),
    ).toEqual(Array(offlineCalls).fill(5));
    expect(JSON.stringify(listPendingMarkChanges(walkthroughId))).toContain("ff0000");

    mutateSavedAnnotationsAction.mockImplementation(async (input: { operations: Array<{ expectedRevision: number; stroke: AnnotationStroke }> }) => ({
      ok: true,
      mutationId: "m",
      annotations: [
        {
          id: annotationId,
          revision: input.operations[0]!.expectedRevision + 1,
          updatedAt: "saved",
          deletedAt: null,
          stroke: input.operations[0]!.stroke,
        },
      ],
    }));
    await act(async () => {
      window.dispatchEvent(new Event("online"));
    });
    await waitFor(() => expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(offlineCalls + 2));
    const sentRevisions = mutateSavedAnnotationsAction.mock.calls
      .slice(offlineCalls)
      .map((call) => call[0].operations[0].expectedRevision);
    expect(sentRevisions).toEqual([5, 6]);
    await waitFor(() =>
      expect(state.setAnnotationPatch).toHaveBeenLastCalledWith(annotationId, {
        stroke: expect.objectContaining({ color: "#ff0000" }),
        revision: 7,
        updated_at: "saved",
      }),
    );
    expect(listPendingMarkChanges(walkthroughId)).toEqual([]);
    mutateSavedAnnotationsAction.mockReset();
  });

  it("sends an edit made while another one saves after it, never at the same time", async () => {
    const first = deferredResponse();
    mutateSavedAnnotationsAction.mockReturnValueOnce(first.promise).mockResolvedValueOnce({
      ok: true,
      annotations: [{ id: secondAnnotationId, revision: 4, updatedAt: "erased", deletedAt: "erased" }],
    });
    const { result, state } = renderActions();
    act(() => {
      void result.current.handleStrokeUpdated(annotation(), next);
    });
    let erase!: Promise<void>;
    act(() => {
      erase = result.current.handleEraseAnnotation(annotation(secondAnnotationId, 3));
    });
    // Gone from the page at once, but its save waits for the first one.
    expect(state.markAnnotationDeleted).toHaveBeenCalledWith(secondAnnotationId);
    expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(1);
    expect(result.current.mutationError).toBeNull();

    await act(async () => {
      first.resolve({ ok: true, annotations: [savedRow(next, 6)] });
      await erase;
    });
    expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(2);
    expect(mutateSavedAnnotationsAction.mock.calls[1]![0].operations).toEqual([
      { type: "delete", annotationId: secondAnnotationId, expectedRevision: 3 },
    ]);
    expect(result.current.mutationBusy).toBe(false);
  });

  it("moves a waiting edit on to the revision the one before it made", async () => {
    const first = deferredResponse();
    mutateSavedAnnotationsAction.mockReturnValueOnce(first.promise).mockResolvedValueOnce({
      ok: true, annotations: [savedRow(latest, 7)],
    });
    const { result, state } = renderActions();
    let second!: Promise<void>;
    act(() => {
      void result.current.handlePartialErase([{ annotation: annotation(), stroke: next }]);
      second = result.current.handlePartialErase([{ annotation: { ...annotation(), stroke: next }, stroke: latest }]);
    });
    await act(async () => {
      first.resolve({ ok: true, annotations: [savedRow(next, 6)] });
      await second;
    });
    expect(mutateSavedAnnotationsAction.mock.calls[1]![0].operations).toEqual([
      { type: "update", annotationId, expectedRevision: 6, stroke: latest },
    ]);
    // The first save landing never puts the older ink back on the page.
    const shown = state.setAnnotationPatch.mock.calls.map(([, patch]) => patch.stroke);
    expect(shown.slice(1).every((stroke) => stroke.points[0].xPct === 0.4)).toBe(true);
  });

  const drawn = (index: number) => ({
    pageKey: `${floorId}:0`, floorId, pageIndex: 0, kind: "pen" as const,
    points: [{ xPct: index / 10, yPct: 0.5 }], pointerId: index,
  });
  const landed = (input: { annotationId: string; stroke: AnnotationStroke }) => ({
    ok: true,
    annotation: { ...savedRow(input.stroke, 1), id: input.annotationId, walkthroughId, floorId, pageIndex: 0, kind: "pen" },
  });

  it("keeps every mark drawn while the one before it saves, in order", async () => {
    const first = deferredResponse();
    createAnnotationAction
      .mockReturnValueOnce(first.promise)
      .mockImplementation(async (input) => landed(input));
    const { result, state } = renderActions();
    let all!: Promise<boolean[]>;
    act(() => {
      all = Promise.all([1, 2, 3].map((index) => result.current.handleStrokeFinalized(drawn(index))));
    });
    expect(state.addOptimisticAnnotation).toHaveBeenCalledTimes(3);
    expect(createAnnotationAction).toHaveBeenCalledTimes(1);
    await act(async () => {
      first.resolve(landed(createAnnotationAction.mock.calls[0]![0]));
      expect(await all).toEqual([true, true, true]);
    });
    expect(createAnnotationAction.mock.calls.map(([input]) => input.stroke.points[0].xPct)).toEqual([0.1, 0.2, 0.3]);
    expect(state.removeOptimisticAnnotation).not.toHaveBeenCalled();
    createAnnotationAction.mockReset();
  });

  it("deletes a mark erased before its first save landed", async () => {
    const first = deferredResponse();
    createAnnotationAction.mockReturnValueOnce(first.promise);
    mutateSavedAnnotationsAction.mockResolvedValueOnce({
      ok: true, annotations: [{ id: annotationId, revision: 2, updatedAt: "gone", deletedAt: "gone" }],
    });
    const { result, state } = renderActions();
    act(() => {
      void result.current.handleStrokeFinalized(drawn(1));
    });
    const temp = state.addOptimisticAnnotation.mock.calls[0]![0] as AnnotationRecord;
    let erase!: Promise<void>;
    act(() => {
      erase = result.current.handlePartialErase([{ annotation: temp, stroke: null }]);
    });
    expect(state.markAnnotationDeleted).toHaveBeenCalledWith(temp.id);
    await act(async () => {
      first.resolve({
        ok: true,
        annotation: { ...savedRow(previous, 1), walkthroughId, floorId, pageIndex: 0, kind: "pen" },
      });
      await erase;
    });
    expect(state.markAnnotationDeleted).toHaveBeenCalledWith(annotationId);
    expect(mutateSavedAnnotationsAction.mock.calls.at(-1)![0].operations).toEqual([
      { type: "delete", annotationId, expectedRevision: 1 },
    ]);
  });

  it("Retry sends every mark that failed while its message showed", async () => {
    createAnnotationAction.mockResolvedValue({ ok: false, reason: "Save failed." });
    const { result } = renderActions();
    await act(async () => {
      await Promise.all([1, 2].map((index) => result.current.handleStrokeFinalized(drawn(index))));
    });
    expect(result.current.mutationError?.retryable).toBe(true);
    createAnnotationAction.mockClear();
    createAnnotationAction.mockImplementation(async (input) => landed(input));
    await act(() => result.current.retryMutation());
    expect(createAnnotationAction.mock.calls.map(([input]) => input.stroke.points[0].xPct)).toEqual([0.1, 0.2]);
    expect(result.current.mutationError).toBeNull();
    createAnnotationAction.mockReset();
  });

  it("still says so, and offers Retry, when a later save goes through after one failed", async () => {
    const other = annotation(secondAnnotationId, 3);
    mutateSavedAnnotationsAction.mockReset();
    mutateSavedAnnotationsAction
      .mockResolvedValueOnce({ ok: false, reason: "Save failed." })
      .mockImplementation(async (input: { operations: Array<{ annotationId: string; stroke: AnnotationStroke }> }) => ({
        ok: true,
        annotations: input.operations.map(({ annotationId: id, stroke }) => ({
          ...annotation(), id, stroke, revision: 6, updatedAt: "2026-07-26T00:00:01.000Z",
        })),
      }));
    const { result } = renderActions();
    await act(async () => {
      await Promise.all([
        result.current.handlePartialErase([{ annotation: annotation(), stroke: next }]),
        result.current.handlePartialErase([{ annotation: other, stroke: next }]),
      ]);
    });
    expect(result.current.mutationError?.retryable).toBe(true);
    await act(() => result.current.retryMutation());
    const sent = mutateSavedAnnotationsAction.mock.calls.map(([input]) => input);
    expect(sent.map((input) => input.operations[0].annotationId)).toEqual([annotationId, secondAnnotationId, annotationId]);
    expect(sent[2].mutationId).toBe(sent[0].mutationId);
    expect(result.current.mutationError).toBeNull();
    mutateSavedAnnotationsAction.mockReset();
  });

  it("deletes more marks than one save holds in several saves, undone as one", async () => {
    mutateSavedAnnotationsAction.mockReset();
    mutateSavedAnnotationsAction.mockImplementation(async (input: { operations: Array<{ annotationId: string }> }) => ({
      ok: true,
      annotations: input.operations.map(({ annotationId: id }) => ({ id, revision: 6, updatedAt: "erased", deletedAt: "erased" })),
    }));
    const onSavedMutationConfirmed = vi.fn((..._args: unknown[]) => {});
    const { result } = renderActions({ ...callbacks(), onSavedMutationConfirmed });
    const many = Array.from({ length: 120 }, (_, index) => annotation(`mark-${index}`, 5));
    await act(() => result.current.handleDeleteAnnotations(many, null));
    expect(mutateSavedAnnotationsAction.mock.calls.map(([input]) => input.operations.length)).toEqual([50, 50, 20]);
    const groups = new Set(onSavedMutationConfirmed.mock.calls.map(([, , meta]) => (meta as { historyGroupId: string | null }).historyGroupId));
    expect(groups.size).toBe(1);
    expect([...groups][0]).toBeTruthy();
    expect(result.current.mutationError).toBeNull();
    mutateSavedAnnotationsAction.mockReset();
  });

  // A phone can end a hidden app while its saves hang on a dead connection (KAL-1017).
  const show = (state: "hidden" | "visible") =>
    act(() => {
      Object.defineProperty(document, "visibilityState", { configurable: true, value: state });
      document.dispatchEvent(new Event("visibilitychange"));
    });

  it("keeps a mark on its way while the page is hidden, and lets go of it once back", async () => {
    window.localStorage.clear();
    let answer!: (value: unknown) => void;
    createAnnotationAction.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const { result } = renderActions();
    let saving!: Promise<boolean>;
    act(() => void (saving = result.current.handleStrokeFinalized(drawn(1))));
    show("hidden");
    expect(listPendingMarks(walkthroughId)).toHaveLength(1);
    show("visible");
    expect(listPendingMarks(walkthroughId)).toHaveLength(0);
    show("hidden");
    await act(async () => {
      answer({ ok: false, reason: "invalid" });
      await saving;
    });
    expect(listPendingMarks(walkthroughId)).toHaveLength(0);
    show("visible");
    createAnnotationAction.mockReset();
  });

  it("keeps edits and deletes on their way while the page is hidden, each on the version before it", async () => {
    window.localStorage.clear();
    mutateSavedAnnotationsAction.mockReset();
    const answers: Array<(value: unknown) => void> = [];
    mutateSavedAnnotationsAction.mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
    const { result } = renderActions();
    const saves: Promise<unknown>[] = [];
    act(() => {
      saves.push(result.current.handlePartialErase([{ annotation: annotation(), stroke: next }]));
      saves.push(result.current.handleDeleteAnnotations([annotation()], null));
    });
    show("hidden");
    const kept = () =>
      listPendingMarkChanges(walkthroughId).map((change) =>
        (change.operations as Array<{ type: string; expectedRevision: number }>).map((one) => [one.type, one.expectedRevision]),
      );
    expect(kept()).toEqual([[["update", 5]], [["delete", 6]]]);
    // The first is saved: only the second is left to keep.
    await act(async () => {
      answers[0]!({ ok: true, annotations: [{ id: annotationId, revision: 6, updatedAt: "saved", stroke: next }] });
      await saves[0];
    });
    expect(kept()).toEqual([[["delete", 6]]]);
    show("visible");
    expect(kept()).toEqual([]);
    await act(async () => {
      answers[1]!({ ok: true, annotations: [{ id: annotationId, revision: 7, updatedAt: "gone", deletedAt: "gone" }] });
      await saves[1];
    });
    expect(kept()).toEqual([]);
    mutateSavedAnnotationsAction.mockReset();
  });

  it("keeps marks still in line on the device when the page closes", async () => {
    window.localStorage.clear();
    createAnnotationAction.mockReturnValue(new Promise(() => {}));
    const { result } = renderActions();
    act(() => {
      void result.current.handleStrokeFinalized(drawn(1));
      void result.current.handleStrokeFinalized(drawn(2));
    });
    act(() => {
      window.dispatchEvent(new Event("pagehide"));
    });
    expect(listPendingMarks(walkthroughId).map((mark) => mark.input.stroke.points[0]!.xPct)).toEqual([0.1, 0.2]);
    window.localStorage.clear();
    createAnnotationAction.mockReset();
  });

  it("releases mutationBusy and unblocks drawing when a partial-erase save times out (#423, #424)", async () => {
    vi.useFakeTimers();
    try {
      mutateSavedAnnotationsAction.mockReturnValueOnce(new Promise(() => {}));
      const { result, state } = renderActions();

      let pendingErase!: Promise<void>;
      act(() => {
        pendingErase = result.current.handlePartialErase([
          { annotation: annotation(), stroke: next },
        ]);
      });
      expect(result.current.mutationBusy).toBe(true);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(20_000);
        await pendingErase;
      });

      expect(result.current.mutationBusy).toBe(false);
      expect(state.setAnnotationPatch).toHaveBeenLastCalledWith(
        annotationId,
        expect.objectContaining({ stroke: previous, revision: 5 }),
      );
      expect(result.current.mutationError?.message).toMatch(/timed out/i);
      expect(result.current.mutationError?.retryable).toBe(true);

      // Pen/Highlighter drawing works immediately after timeout recovery.
      createAnnotationAction.mockResolvedValueOnce({
        ok: true,
        annotation: {
          id: secondAnnotationId,
          walkthroughId,
          floorId,
          pageIndex: 0,
          kind: "highlighter",
          stroke: next,
          revision: 1,
          updatedAt: "saved-after-timeout",
        },
      });
      let drew = false;
      await act(async () => {
        drew = await result.current.handleStrokeFinalized({
          pageKey: `${floorId}:0`,
          floorId,
          pageIndex: 0,
          kind: "highlighter",
          points: next.points,
          pointerId: 2,
        });
      });
      expect(drew).toBe(true);
      expect(result.current.mutationBusy).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("rolls back instead of queuing offline on a Next.js 504 unexpected server response (#424)", async () => {
    window.localStorage.clear();
    mutateSavedAnnotationsAction.mockRejectedValueOnce(
      new Error("An unexpected response was received from the server."),
    );
    const { result, state } = renderActions();
    await act(() =>
      result.current.handlePartialErase([{ annotation: annotation(), stroke: next }]),
    );
    expect(result.current.mutationBusy).toBe(false);
    expect(state.setAnnotationPatch).toHaveBeenLastCalledWith(
      annotationId,
      expect.objectContaining({ stroke: previous, revision: 5 }),
    );
    expect(result.current.mutationError?.retryable).toBe(true);
    expect(result.current.mutationError?.message).not.toMatch(/kept on this device/i);
    expect(listPendingMarkChanges(walkthroughId)).toEqual([]);
  });
});
