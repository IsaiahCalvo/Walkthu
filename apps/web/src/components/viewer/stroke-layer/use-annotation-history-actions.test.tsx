// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AnnotationHistoryMutationCommand } from "./annotation-history-mutation";
import { useAnnotationHistoryActions } from "./use-annotation-history-actions";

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

  it("rolls back and reports a safe failure while preserving retry payload", async () => {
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
    expect(replay).toEqual({ ok: false });
    expect(mutateSavedAnnotationsAction).toHaveBeenCalledWith(
      expect.objectContaining({ mutationId: current.undo.mutationId }), "undo",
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
});
