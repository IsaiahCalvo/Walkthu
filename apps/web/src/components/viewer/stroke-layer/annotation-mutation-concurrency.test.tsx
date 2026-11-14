// @vitest-environment jsdom

import { act, renderHook, waitFor } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import { useAnnotationMutationGate } from "./use-annotation-mutation-gate";
import { useStrokeAnnotationActions } from "./use-stroke-annotation-actions";
import { useUndoStack } from "./use-undo-stack";

const createAnnotationAction = vi.fn();
const mutateSavedAnnotationsAction = vi.fn();
vi.mock("@/app/actions/annotation-actions", () => ({
  createAnnotationAction: (...args: unknown[]) => createAnnotationAction(...args),
  mutateSavedAnnotationsAction: (...args: unknown[]) =>
    mutateSavedAnnotationsAction(...args),
}));

const walkthroughId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const annotationId = "11111111-1111-4111-8111-111111111111";
const floorId = "ffffffff-ffff-4fff-8fff-ffffffffffff";
const stroke = {
  points: [{ xPct: 0.1, yPct: 0.2 }],
  geometry: {
    type: "centerline" as const,
    segments: [[{ xPct: 0.1, yPct: 0.2 }]],
  },
  color: "#000000",
  opacity: 1,
  widthPx: 2,
};
const historyCommand = {
  walkthroughId,
  undo: { value: "before" },
  redo: { value: "after" },
};

function wrapper({ children }: PropsWithChildren) {
  return (
    <ViewerActiveStateProvider value={{ walkthroughId, isActive: true }}>
      {children}
    </ViewerActiveStateProvider>
  );
}

function useHarness() {
  const gate = useAnnotationMutationGate();
  const apply = vi.fn().mockResolvedValue({ ok: false });
  const actions = useStrokeAnnotationActions({
    walkthroughId,
    mutationGate: gate,
    addOptimisticAnnotation: vi.fn(),
    replaceOptimisticAnnotation: vi.fn(),
    removeOptimisticAnnotation: vi.fn(),
    markAnnotationDeleted: vi.fn(),
    restoreAnnotationDeleted: vi.fn(),
    setAnnotationPatch: vi.fn(),
  });
  const history = useUndoStack({
    walkthroughId,
    ownsActiveViewer: true,
    apply,
    mutationGate: gate,
    beforeReplay: actions.discardMutationRetry,
  });
  return { actions, history, apply };
}

describe("annotation mutation concurrency", () => {
  beforeEach(() => vi.clearAllMocks());
  it("keeps undo parked while a deterministic create is pending", async () => {
    let resolve!: (value: unknown) => void;
    createAnnotationAction.mockReturnValue(
      new Promise((next) => {
        resolve = next;
      }),
    );
    const { result } = renderHook(useHarness, { wrapper });
    act(() => result.current.history.commit(historyCommand));
    let create!: Promise<boolean>;
    act(() => {
      create = result.current.actions.handleStrokeFinalized({
        pageKey: `${floorId}:0`,
        floorId,
        pageIndex: 0,
        kind: "pen",
        points: stroke.points,
        pointerId: 1,
      });
    });
    await waitFor(() => expect(result.current.actions.mutationBusy).toBe(true));
    await act(() => result.current.history.undo());
    expect(result.current.apply).not.toHaveBeenCalled();
    expect(result.current.history.canUndo).toBe(true);
    resolve({
      ok: true,
      annotation: {
        id: annotationId,
        walkthroughId,
        floorId,
        pageIndex: 0,
        kind: "pen",
        stroke,
        revision: 1,
        updatedAt: "2026-07-14T00:00:00.000Z",
      },
    });
    await act(() => create);
  });

  it("keeps undo parked while an update is pending", async () => {
    let resolve!: (value: unknown) => void;
    mutateSavedAnnotationsAction.mockReturnValue(
      new Promise((next) => {
        resolve = next;
      }),
    );
    const { result } = renderHook(useHarness, { wrapper });
    act(() => result.current.history.commit(historyCommand));
    let update!: Promise<void>;
    act(() => {
      update = result.current.actions.handleStrokeUpdated(
        {
          id: annotationId,
          walkthrough_id: walkthroughId,
          floor_id: floorId,
          pageIndex: 0,
          kind: "pen",
          stroke,
          revision: 1,
          updated_at: "2026-07-14T00:00:00.000Z",
        },
        { ...stroke, color: "#ff0000" },
      );
    });
    await waitFor(() => expect(result.current.actions.mutationBusy).toBe(true));
    await act(() => result.current.history.undo());
    expect(result.current.apply).not.toHaveBeenCalled();
    expect(result.current.history.canUndo).toBe(true);
    resolve({
      ok: true,
      mutationId: "22222222-2222-4222-8222-222222222222",
      annotations: [
        {
          id: annotationId,
          revision: 2,
          updatedAt: "2026-07-14T00:00:01.000Z",
          deletedAt: null,
          stroke: { ...stroke, color: "#ff0000" },
        },
      ],
    });
    await act(() => update);
  });

  it("discards a failed update retry before accepted history replay", async () => {
    mutateSavedAnnotationsAction.mockResolvedValue({
      ok: false,
      reason: "Connection interrupted.",
    });
    const { result } = renderHook(useHarness, { wrapper });
    await act(() =>
      result.current.actions.handleStrokeUpdated(
        {
          id: annotationId,
          walkthrough_id: walkthroughId,
          floor_id: floorId,
          pageIndex: 0,
          kind: "pen",
          stroke,
          revision: 1,
          updated_at: "2026-07-14T00:00:00.000Z",
        },
        { ...stroke, color: "#ff0000" },
      ),
    );
    expect(result.current.actions.mutationError?.retryable).toBe(true);
    result.current.apply.mockResolvedValue({
      ok: true,
      command: historyCommand,
    });
    act(() => result.current.history.commit(historyCommand));
    await act(() => result.current.history.undo());
    expect(result.current.actions.mutationError).toBeNull();
    await act(() => result.current.actions.retryMutation());
    expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(1);
  });
});
