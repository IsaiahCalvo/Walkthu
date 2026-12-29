// @vitest-environment jsdom

import type { ReactNode } from "react";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import {
  historyCommandForCreate,
  historyCommandForSavedMutation,
  syncHistoryCommandRevisions,
  type AnnotationHistoryMutationCommand,
} from "./annotation-history-mutation";
import { useAnnotationHistoryActions } from "./use-annotation-history-actions";
import { useAnnotationMutationGate } from "./use-annotation-mutation-gate";
import { useStrokeAnnotationState } from "./use-stroke-annotation-state";
import { useUndoStack } from "./use-undo-stack";

const mutateSavedAnnotationsAction = vi.fn();
vi.mock("@/app/actions/annotation-actions", () => ({
  mutateSavedAnnotationsAction: (...args: unknown[]) =>
    mutateSavedAnnotationsAction(...args),
}));

const walkthroughId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const annotationId = "11111111-1111-4111-8111-111111111111";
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
const annotation = {
  id: annotationId,
  walkthrough_id: walkthroughId,
  floor_id: null,
  pageIndex: 0,
  kind: "pen" as const,
  stroke,
  revision: 2,
  updated_at: "2026-07-14T00:00:00.000Z",
};

function command(operation: "update" | "delete"): AnnotationHistoryMutationCommand {
  const change = {
    annotation,
    operation:
      operation === "delete"
        ? ({ type: "delete", annotationId, expectedRevision: 2 } as const)
        : ({
            type: "update",
            annotationId,
            expectedRevision: 2,
            stroke: { ...stroke, color: "#ff0000" },
          } as const),
  };
  return {
    walkthroughId,
    undo: {
      mutationId: "22222222-2222-4222-8222-222222222222",
      changes: [change],
    },
    redo: {
      mutationId: "33333333-3333-4333-8333-333333333333",
      changes: [change],
    },
  };
}

function setup() {
  const callbacks = {
    setAnnotationPatch: vi.fn(),
    markAnnotationDeleted: vi.fn(),
    restoreAnnotationDeleted: vi.fn(),
    onFailure: vi.fn(),
    onSuccess: vi.fn(),
  };
  const hook = renderHook(() =>
    useAnnotationHistoryActions({ walkthroughId, ...callbacks }),
  );
  return { ...hook, callbacks };
}

describe("useAnnotationHistoryActions", () => {
  beforeEach(() => vi.clearAllMocks());

  it("applies authoritative delete state and renews the opposite CAS", async () => {
    mutateSavedAnnotationsAction.mockResolvedValue({
      ok: true,
      mutationId: "22222222-2222-4222-8222-222222222222",
      annotations: [
        {
          id: annotationId,
          revision: 3,
          updatedAt: "2026-07-14T00:00:01.000Z",
          deletedAt: "2026-07-14T00:00:01.000Z",
        },
      ],
    });
    const { result, callbacks } = setup();
    let replay!: Awaited<ReturnType<typeof result.current>>;
    await act(async () => {
      replay = await result.current("undo", command("delete"));
    });
    expect(replay.ok).toBe(true);
    expect(replay.ok && replay.command?.redo.changes[0]?.operation).toMatchObject({
      expectedRevision: 3,
    });
    expect(callbacks.markAnnotationDeleted).toHaveBeenCalledWith(annotationId);
  });

  it("rolls back and reports a step that someone else's change has ended", async () => {
    mutateSavedAnnotationsAction.mockResolvedValue({
      ok: false,
      reason: "Annotation changed. Refresh and try again.",
    });
    const current = command("update");
    const { result, callbacks } = setup();
    let replay!: Awaited<ReturnType<typeof result.current>>;
    await act(async () => {
      replay = await result.current("undo", current);
    });
    expect(replay).toEqual({ ok: false, gone: true });
    expect(mutateSavedAnnotationsAction).toHaveBeenCalledWith(
      expect.objectContaining({ mutationId: current.undo.mutationId }),
    );
    expect(callbacks.setAnnotationPatch).toHaveBeenLastCalledWith(
      annotationId,
      expect.objectContaining({ stroke }),
    );
    expect(callbacks.onFailure).toHaveBeenCalledWith(
      "Annotation changed. Refresh and try again.",
    );
  });

  it("reconciles durable rows before dropping an unrenewable command", async () => {
    mutateSavedAnnotationsAction.mockResolvedValue({
      ok: true,
      mutationId: "22222222-2222-4222-8222-222222222222",
      annotations: [
        {
          id: annotationId,
          revision: 3,
          updatedAt: "2026-07-14T00:00:01.000Z",
          deletedAt: null,
          stroke: { ...stroke, color: "#ff0000" },
        },
      ],
    });
    const current = command("update");
    current.redo.changes[0]!.operation = {
      ...current.redo.changes[0]!.operation,
      annotationId: "44444444-4444-4444-8444-444444444444",
    };
    const { result, callbacks } = setup();
    const replay = await act(() => result.current("undo", current));
    expect(replay).toEqual({ ok: true, command: null });
    expect(callbacks.setAnnotationPatch).toHaveBeenLastCalledWith(
      annotationId,
      expect.objectContaining({ revision: 3 }),
    );
  });

  it("restores a deleted stroke in UI when toolbar Undo times out (#425)", async () => {
    vi.useFakeTimers();
    try {
      mutateSavedAnnotationsAction.mockReturnValueOnce(new Promise(() => {}));
      const { result, callbacks } = setup();

      let replayPromise!: ReturnType<typeof result.current>;
      act(() => {
        replayPromise = result.current("undo", command("delete"));
      });
      // Optimistically hidden while the Undo request is in flight.
      expect(callbacks.markAnnotationDeleted).toHaveBeenCalledWith(annotationId);
      expect(callbacks.restoreAnnotationDeleted).not.toHaveBeenCalled();

      let replay!: Awaited<ReturnType<typeof result.current>>;
      await act(async () => {
        await vi.advanceTimersByTimeAsync(20_000);
        replay = await replayPromise;
      });

      expect(replay).toEqual({ ok: false });
      expect(callbacks.restoreAnnotationDeleted).toHaveBeenCalledWith(annotationId);
      expect(callbacks.setAnnotationPatch).toHaveBeenLastCalledWith(
        annotationId,
        expect.objectContaining({ stroke, revision: 2 }),
      );
      expect(callbacks.onFailure).toHaveBeenCalledWith("Save timed out. Try again.");
    } finally {
      vi.useRealTimers();
    }
  });

  it("rolls back cleanly if the server action returns undefined or missing rows on Undo (#425)", async () => {
    mutateSavedAnnotationsAction.mockResolvedValueOnce(undefined);
    const { result, callbacks } = setup();
    let replay!: Awaited<ReturnType<typeof result.current>>;
    await act(async () => {
      replay = await result.current("undo", command("delete"));
    });
    expect(replay).toEqual({ ok: false });
    expect(callbacks.restoreAnnotationDeleted).toHaveBeenCalledWith(annotationId);
    expect(callbacks.setAnnotationPatch).toHaveBeenLastCalledWith(
      annotationId,
      expect.objectContaining({ stroke, revision: 2 }),
    );
    expect(callbacks.onFailure).toHaveBeenCalledWith("Save failed.");
  });

  it("keeps effectiveByPage, undo stack, and mutationGate consistent when Undo of a new highlighter times out (#425)", async () => {
    vi.useFakeTimers();
    try {
      mutateSavedAnnotationsAction.mockReturnValueOnce(new Promise(() => {}));
      const onFailure = vi.fn();
      const wrapper = ({ children }: { children: ReactNode }) => (
        <ViewerActiveStateProvider value={{ isActive: true, walkthroughId }}>
          {children}
        </ViewerActiveStateProvider>
      );
      const { result } = renderHook(
        () => {
          const state = useStrokeAnnotationState({}, { walkthroughId });
          const mutationGate = useAnnotationMutationGate();
          const apply = useAnnotationHistoryActions({
            walkthroughId,
            setAnnotationPatch: state.setAnnotationPatch,
            markAnnotationDeleted: state.markAnnotationDeleted,
            restoreAnnotationDeleted: state.restoreAnnotationDeleted,
            onFailure,
          });
          const undoStack = useUndoStack({
            walkthroughId,
            ownsActiveViewer: true,
            apply,
            mutationGate,
          });
          return { state, undoStack, mutationGate };
        },
        { wrapper },
      );

      const highlighter = {
        ...annotation,
        kind: "highlighter" as const,
        revision: 1,
        stroke: { ...stroke, color: "#fde047", opacity: 0.4, widthPx: 20 },
      };
      const createCmd = historyCommandForCreate(highlighter)!;

      act(() => {
        result.current.state.addOptimisticAnnotation(highlighter);
        result.current.undoStack.commit(createCmd);
      });
      expect(result.current.state.effectiveByPage["all:0"]).toHaveLength(1);
      expect(result.current.undoStack.canUndo).toBe(true);

      let pendingUndo!: Promise<void>;
      act(() => {
        pendingUndo = result.current.undoStack.undo();
      });
      // While hung in flight, stroke is hidden and gate is busy.
      expect(result.current.state.effectiveByPage["all:0"] ?? []).toHaveLength(0);
      expect(result.current.mutationGate.isBusy()).toBe(true);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(20_000);
        await pendingUndo;
      });

      // After timeout, stroke is visibly restored, Undo stays available, gate is free.
      expect(result.current.state.effectiveByPage["all:0"]).toHaveLength(1);
      expect(result.current.state.effectiveByPage["all:0"]?.[0]?.id).toBe(annotationId);
      expect(result.current.undoStack.canUndo).toBe(true);
      expect(result.current.undoStack.busy).toBe(false);
      expect(result.current.mutationGate.isBusy()).toBe(false);
      expect(onFailure).toHaveBeenCalledWith("Save timed out. Try again.");
    } finally {
      vi.useRealTimers();
    }
  });

  it("undoes and redoes across create + partial erase without hitting stale expectedRevision (#483)", async () => {
    // Simulate a strict CAS store like /try's device-walkthrough engine.
    let currentRevision = 1;
    let currentDeletedAt: string | null = null;
    const originalStroke = stroke;
    const erasedStroke = { ...stroke, color: "#22c55e" };
    let currentStroke = originalStroke;

    mutateSavedAnnotationsAction.mockImplementation(
      async (input: {
        mutationId: string;
        operations: Array<{
          type: "update" | "delete" | "restore";
          annotationId: string;
          expectedRevision: number;
          stroke?: typeof stroke;
        }>;
      }) => {
        const op = input.operations[0]!;
        if (op.expectedRevision !== currentRevision) {
          return {
            ok: false,
            reason: "Annotation changed. Refresh and try again.",
          };
        }
        currentRevision += 1;
        if (op.type === "delete") {
          currentDeletedAt = `2026-07-14T00:00:0${currentRevision}.000Z`;
        } else if (op.type === "restore") {
          currentDeletedAt = null;
        } else if (op.type === "update" && op.stroke) {
          currentStroke = op.stroke;
          currentDeletedAt = null;
        }
        return {
          ok: true,
          mutationId: input.mutationId,
          annotations: [
            {
              id: op.annotationId,
              revision: currentRevision,
              updatedAt: `2026-07-14T00:00:0${currentRevision}.000Z`,
              deletedAt: currentDeletedAt,
              ...(op.type === "update" ? { stroke: currentStroke } : {}),
            },
          ],
        };
      },
    );

    const onFailure = vi.fn();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ViewerActiveStateProvider value={{ isActive: true, walkthroughId }}>
        {children}
      </ViewerActiveStateProvider>
    );
    const { result } = renderHook(
      () => {
        const state = useStrokeAnnotationState({}, { walkthroughId });
        const mutationGate = useAnnotationMutationGate();
        let reconcileRef: ((rows: Parameters<typeof syncHistoryCommandRevisions>[1]) => void) | null = null;
        const apply = useAnnotationHistoryActions({
          walkthroughId,
          setAnnotationPatch: state.setAnnotationPatch,
          markAnnotationDeleted: state.markAnnotationDeleted,
          restoreAnnotationDeleted: state.restoreAnnotationDeleted,
          onReconcileRows: (rows) => reconcileRef?.(rows),
          onFailure,
        });
        const undoStack = useUndoStack({
          walkthroughId,
          ownsActiveViewer: true,
          apply,
          mutationGate,
        });
        reconcileRef = (rows) =>
          undoStack.reconcile((cmd) => syncHistoryCommandRevisions(cmd, rows));
        return { state, undoStack };
      },
      { wrapper },
    );

    const created = { ...annotation, revision: 1, stroke: originalStroke };
    const createCmd = historyCommandForCreate(created)!;
    act(() => {
      result.current.state.addOptimisticAnnotation(created);
      result.current.undoStack.commit(createCmd);
    });

    // Partial erase updates annotation to revision 2.
    currentRevision = 2;
    currentStroke = erasedStroke;
    const eraseRows = [
      {
        id: annotationId,
        revision: 2,
        updatedAt: "2026-07-14T00:00:02.000Z",
        deletedAt: null,
        stroke: erasedStroke,
      },
    ];
    const eraseCmd = historyCommandForSavedMutation({
      walkthroughId,
      changes: [{ annotation: created, stroke: erasedStroke }],
      rows: eraseRows,
    })!;
    act(() => {
      result.current.state.setAnnotationPatch(annotationId, {
        stroke: erasedStroke,
        revision: 2,
        updated_at: "2026-07-14T00:00:02.000Z",
      });
      result.current.undoStack.reconcile((cmd) => syncHistoryCommandRevisions(cmd, eraseRows));
      result.current.undoStack.commit(eraseCmd);
    });

    // Undo #1 restores the original stroke (rev 2 -> rev 3) and reconciles createCmd to rev 3.
    await act(async () => {
      await result.current.undoStack.undo();
    });
    expect(onFailure).not.toHaveBeenCalled();
    expect(result.current.state.effectiveByPage["all:0"]?.[0]?.stroke).toEqual(originalStroke);
    expect(result.current.undoStack.canUndo).toBe(true);
    expect(result.current.undoStack.canRedo).toBe(true);

    // Undo #2 deletes the created stroke cleanly (rev 3 -> rev 4).
    await act(async () => {
      await result.current.undoStack.undo();
    });
    expect(onFailure).not.toHaveBeenCalled();
    expect(result.current.state.effectiveByPage["all:0"] ?? []).toHaveLength(0);
    expect(result.current.undoStack.canUndo).toBe(false);
    expect(result.current.undoStack.canRedo).toBe(true);

    // Redo #1 restores the stroke (rev 4 -> rev 5), Redo #2 reapplies partial erase (rev 5 -> rev 6).
    await act(async () => {
      await result.current.undoStack.redo();
    });
    expect(result.current.state.effectiveByPage["all:0"]?.[0]?.stroke).toEqual(originalStroke);
    await act(async () => {
      await result.current.undoStack.redo();
    });
    expect(result.current.state.effectiveByPage["all:0"]?.[0]?.stroke).toEqual(erasedStroke);
    expect(result.current.undoStack.canRedo).toBe(false);
    expect(onFailure).not.toHaveBeenCalled();

    // A genuine remote conflict (another tab bumped revision to 99) still fails safely.
    currentRevision = 99;
    await act(async () => {
      await result.current.undoStack.undo();
    });
    expect(onFailure).toHaveBeenCalledWith("Annotation changed. Refresh and try again.");
    expect(result.current.state.effectiveByPage["all:0"]?.[0]?.stroke).toEqual(erasedStroke);
  });
});
