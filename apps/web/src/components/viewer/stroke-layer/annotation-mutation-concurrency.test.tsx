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
    beforeWait: actions.lineUpHeldEdits,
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

  it("saves an edit held back behind a new mark's save before an Undo for that edit", async () => {
    let resolve!: (value: unknown) => void;
    createAnnotationAction.mockReturnValue(new Promise((next) => { resolve = next; }));
    mutateSavedAnnotationsAction.mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(useHarness, { wrapper });
    act(() => {
      void result.current.actions.handleStrokeFinalized({
        pageKey: `${floorId}:0`, floorId, pageIndex: 0, kind: "pen", points: stroke.points, pointerId: 1,
      });
    });
    await waitFor(() => expect(createAnnotationAction).toHaveBeenCalled());
    const drawn = createAnnotationAction.mock.calls[0][0] as { annotationId: string };
    const mark = {
      id: `optimistic-${drawn.annotationId}`, walkthrough_id: walkthroughId, floor_id: floorId,
      pageIndex: 0, kind: "pen" as const, stroke, updated_at: "",
    };
    await act(() => result.current.actions.handleStrokeUpdated(mark, { ...stroke, color: "#ff0000" }));
    act(() => void result.current.history.undo());
    await act(async () => resolve({
      ok: true,
      annotation: {
        id: drawn.annotationId, walkthroughId, floorId, pageIndex: 0, kind: "pen", stroke,
        revision: 1, updatedAt: "2026-07-14T00:00:00.000Z",
      },
    }));
    await waitFor(() => expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(1));
    expect(JSON.stringify(mutateSavedAnnotationsAction.mock.calls[0])).toContain("#ff0000");
    expect(JSON.stringify(mutateSavedAnnotationsAction.mock.calls[0])).not.toContain("optimistic-");
    expect(result.current.apply).not.toHaveBeenCalled();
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

  it("undoes a Highlighter stroke immediately when Ctrl+Z is pressed while create is still saving (#422)", async () => {
    let resolveCreate!: (value: unknown) => void;
    createAnnotationAction.mockReturnValue(
      new Promise((next) => {
        resolveCreate = next;
      }),
    );

    const highlighterStroke = {
      ...stroke,
      color: "#facc15",
      opacity: 0.4,
      widthPx: 20,
    };
    const apply = vi.fn().mockImplementation(async (_direction, command) => ({
      ok: true as const,
      command,
    }));

    const { result } = renderHook(() => {
      const gate = useAnnotationMutationGate();
      const history = useUndoStack<{ annotationId: string }>({
        walkthroughId,
        ownsActiveViewer: true,
        apply,
        mutationGate: gate,
      });
      const actions = useStrokeAnnotationActions({
        walkthroughId,
        mutationGate: gate,
        addOptimisticAnnotation: vi.fn(),
        replaceOptimisticAnnotation: vi.fn(),
        removeOptimisticAnnotation: vi.fn(),
        markAnnotationDeleted: vi.fn(),
        restoreAnnotationDeleted: vi.fn(),
        setAnnotationPatch: vi.fn(),
        onCreateConfirmed: (created) => {
          history.commit({
            walkthroughId,
            undo: { annotationId: created.id },
            redo: { annotationId: created.id },
          });
        },
      });
      return { actions, history };
    }, { wrapper });

    let create!: Promise<boolean>;
    act(() => {
      create = result.current.actions.handleStrokeFinalized({
        pageKey: `${floorId}:0`,
        floorId,
        pageIndex: 0,
        kind: "highlighter",
        points: highlighterStroke.points,
        pointerId: 1,
      });
    });
    await waitFor(() => expect(result.current.actions.mutationBusy).toBe(true));

    // User presses Ctrl+Z (even twice rapidly) while createAnnotationAction holds the gate.
    await act(async () => {
      await result.current.history.undo();
      await result.current.history.undo();
    });
    expect(apply).not.toHaveBeenCalled();

    // Server confirms the Highlighter stroke -> commit pushes the entry and drains the queued undo once.
    resolveCreate({
      ok: true,
      annotation: {
        id: annotationId,
        walkthroughId,
        floorId,
        pageIndex: 0,
        kind: "highlighter",
        stroke: highlighterStroke,
        revision: 1,
        updatedAt: "2026-11-26T00:00:00.000Z",
      },
    });
    await act(() => create);

    await waitFor(() => {
      expect(apply).toHaveBeenCalledTimes(1);
    });
    expect(apply).toHaveBeenCalledWith("undo", {
      walkthroughId,
      undo: { annotationId },
      redo: { annotationId },
    });
    await waitFor(() => {
      expect(result.current.history.canUndo).toBe(false);
      expect(result.current.history.canRedo).toBe(true);
    });
  });

  it("drops a queued undo when an in-flight create fails so an earlier stroke is not undone", async () => {
    let resolveCreate!: (value: unknown) => void;
    createAnnotationAction.mockReturnValue(
      new Promise((next) => {
        resolveCreate = next;
      }),
    );
    const apply = vi.fn().mockImplementation(async (_direction, command) => ({
      ok: true as const,
      command,
    }));

    const { result } = renderHook(() => {
      const gate = useAnnotationMutationGate();
      const history = useUndoStack<{ annotationId: string }>({
        walkthroughId,
        ownsActiveViewer: true,
        apply,
        mutationGate: gate,
      });
      const actions = useStrokeAnnotationActions({
        walkthroughId,
        mutationGate: gate,
        addOptimisticAnnotation: vi.fn(),
        replaceOptimisticAnnotation: vi.fn(),
        removeOptimisticAnnotation: vi.fn(),
        markAnnotationDeleted: vi.fn(),
        restoreAnnotationDeleted: vi.fn(),
        setAnnotationPatch: vi.fn(),
        onCreateConfirmed: (created) => {
          history.commit({
            walkthroughId,
            undo: { annotationId: created.id },
            redo: { annotationId: created.id },
          });
        },
      });
      return { actions, history };
    }, { wrapper });

    // An earlier stroke is already on the undo stack.
    act(() => {
      result.current.history.commit({
        walkthroughId,
        undo: { annotationId: "earlier-stroke" },
        redo: { annotationId: "earlier-stroke" },
      });
    });

    let create!: Promise<boolean>;
    act(() => {
      create = result.current.actions.handleStrokeFinalized({
        pageKey: `${floorId}:0`,
        floorId,
        pageIndex: 0,
        kind: "highlighter",
        points: stroke.points,
        pointerId: 1,
      });
    });
    await waitFor(() => expect(result.current.actions.mutationBusy).toBe(true));

    await act(() => result.current.history.undo());

    // The new stroke fails to save and is rolled back optimistically; earlier stroke must remain untouched.
    resolveCreate({ ok: false, reason: "Connection interrupted." });
    await act(() => create);
    await act(async () => {
      await Promise.resolve();
    });

    expect(apply).not.toHaveBeenCalled();
    expect(result.current.history.canUndo).toBe(true);

    // Normal Ctrl+Z afterwards still undoes the earlier stroke cleanly.
    await act(() => result.current.history.undo());
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply).toHaveBeenCalledWith("undo", {
      walkthroughId,
      undo: { annotationId: "earlier-stroke" },
      redo: { annotationId: "earlier-stroke" },
    });
  });

  it("one undo pressed after several quick strokes takes back the last of them", async () => {
    const answers: Array<() => void> = [];
    createAnnotationAction.mockImplementation((input: { annotationId: string }) => new Promise((resolve) => {
      answers.push(() => resolve({
        ok: true,
        annotation: {
          id: input.annotationId, walkthroughId, floorId, pageIndex: 0, kind: "pen", stroke,
          revision: 1, updatedAt: "2026-12-22T00:00:00.000Z",
        },
      }));
    }));
    const apply = vi.fn().mockImplementation(async (_direction, command) => ({ ok: true as const, command }));
    const { result } = renderHook(() => {
      const gate = useAnnotationMutationGate();
      const history = useUndoStack<{ annotationId: string }>({ walkthroughId, ownsActiveViewer: true, apply, mutationGate: gate });
      const actions = useStrokeAnnotationActions({
        walkthroughId,
        mutationGate: gate,
        addOptimisticAnnotation: vi.fn(),
        replaceOptimisticAnnotation: vi.fn(),
        removeOptimisticAnnotation: vi.fn(),
        markAnnotationDeleted: vi.fn(),
        restoreAnnotationDeleted: vi.fn(),
        setAnnotationPatch: vi.fn(),
        onCreateConfirmed: ({ id }) => history.commit({ walkthroughId, undo: { annotationId: id }, redo: { annotationId: id } }),
      });
      return { actions, history };
    }, { wrapper });
    const draw = () => result.current.actions.handleStrokeFinalized({
      pageKey: `${floorId}:0`, floorId, pageIndex: 0, kind: "pen", points: stroke.points, pointerId: 1,
    });
    let strokes!: Promise<boolean[]>;
    act(() => {
      strokes = Promise.all([draw(), draw(), draw()]);
    });
    await act(() => result.current.history.undo());
    for (let index = 0; index < 3; index += 1) {
      await waitFor(() => expect(answers).toHaveLength(index + 1));
      expect(apply).not.toHaveBeenCalled();
      await act(async () => answers[index]!());
    }
    await act(() => strokes);
    await waitFor(() => expect(apply).toHaveBeenCalledTimes(1));
    const lastDrawn = createAnnotationAction.mock.calls[2]![0].annotationId;
    expect(apply.mock.calls[0]![1].undo).toEqual({ annotationId: lastDrawn });
    createAnnotationAction.mockReset();
  });
});
