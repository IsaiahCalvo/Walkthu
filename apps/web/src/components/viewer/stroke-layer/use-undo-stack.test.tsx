// @vitest-environment jsdom

import { act, cleanup, render } from "@testing-library/react";
import { useEffect, type MutableRefObject } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import type { AnnotationHistoryAction } from "./annotation-history";
import { useUndoStack, type ApplyAction } from "./use-undo-stack";

type StackApi = ReturnType<typeof useUndoStack>;

function record(id: string): AnnotationRecord {
  return {
    id,
    walkthrough_id: "wt-1",
    floor_id: "floor-1",
    pageIndex: 0,
    kind: "pen",
    stroke: { points: [{ xPct: 0.1, yPct: 0.1 }], color: "#000", opacity: 1, widthPx: 2 },
    updated_at: "2026-07-02T00:00:00.000Z",
  } as AnnotationRecord;
}

function Harness({
  apiRef,
  applyAction,
  currentUserId,
}: {
  apiRef: MutableRefObject<StackApi | null>;
  applyAction: ApplyAction;
  currentUserId?: string | null;
}) {
  const api = useUndoStack({ applyAction, currentUserId });
  useEffect(() => {
    apiRef.current = api;
  });
  return null;
}

function setup(applyAction: ApplyAction, currentUserId?: string | null) {
  const apiRef: MutableRefObject<StackApi | null> = { current: null };
  render(<Harness apiRef={apiRef} applyAction={applyAction} currentUserId={currentUserId} />);
  return apiRef;
}

const createAction: AnnotationHistoryAction = { type: "create", record: record("a") };

describe("useUndoStack", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("enables undo after a commit and disables redo", async () => {
    const apply = vi.fn<ApplyAction>(async () => ({ ok: true }));
    const apiRef = setup(apply);

    expect(apiRef.current!.canUndo).toBe(false);
    await act(async () => {
      apiRef.current!.commit(createAction);
    });
    expect(apiRef.current!.canUndo).toBe(true);
    expect(apiRef.current!.canRedo).toBe(false);
  });

  it("replays the inverse on undo and the forward action on redo", async () => {
    const apply = vi.fn<ApplyAction>(async () => ({ ok: true }));
    const apiRef = setup(apply);

    await act(async () => {
      apiRef.current!.commit(createAction);
    });
    await act(async () => {
      await apiRef.current!.undo();
    });
    // Undo of a create replays a delete of the same record.
    expect(apply).toHaveBeenLastCalledWith({ type: "delete", record: record("a") });
    expect(apiRef.current!.canUndo).toBe(false);
    expect(apiRef.current!.canRedo).toBe(true);

    await act(async () => {
      await apiRef.current!.redo();
    });
    // Redo replays the original forward action.
    expect(apply).toHaveBeenLastCalledWith(createAction);
    expect(apiRef.current!.canUndo).toBe(true);
    expect(apiRef.current!.canRedo).toBe(false);
  });

  it("parks the command back on the past stack when an undo's server write fails", async () => {
    const apply = vi.fn<ApplyAction>(async () => ({ ok: false }));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const apiRef = setup(apply);

    await act(async () => {
      apiRef.current!.commit(createAction);
    });
    await act(async () => {
      await apiRef.current!.undo();
    });

    // Failed undo → the command is returned to the past stack (retryable) and
    // redo is NOT enabled, so local stack and DB stay consistent.
    expect(apiRef.current!.canUndo).toBe(true);
    expect(apiRef.current!.canRedo).toBe(false);
  });

  it("parks the command on the past stack when an undo's applyAction REJECTS", async () => {
    // applyAction should resolve { ok: false }, but if it ever REJECTS the
    // stack must still park (not leave the command on the future stack with a
    // false canRedo) and must not surface an unhandled rejection.
    const apply = vi.fn<ApplyAction>().mockRejectedValue(new Error("boom"));
    const apiRef = setup(apply);

    await act(async () => {
      apiRef.current!.commit(createAction);
    });
    await act(async () => {
      await apiRef.current!.undo();
    });

    // Rejected undo → command returned to past (retryable), redo NOT enabled.
    expect(apiRef.current!.canUndo).toBe(true);
    expect(apiRef.current!.canRedo).toBe(false);
  });

  it("parks the command on the future stack when a redo's applyAction REJECTS", async () => {
    const apply = vi
      .fn<ApplyAction>()
      .mockResolvedValueOnce({ ok: true }) // undo succeeds
      .mockRejectedValue(new Error("boom")); // redo rejects
    const apiRef = setup(apply);

    await act(async () => {
      apiRef.current!.commit(createAction);
    });
    await act(async () => {
      await apiRef.current!.undo();
    });
    expect(apiRef.current!.canRedo).toBe(true);
    await act(async () => {
      await apiRef.current!.redo();
    });
    // Rejected redo → command returns to the future stack, undo NOT enabled.
    expect(apiRef.current!.canRedo).toBe(true);
    expect(apiRef.current!.canUndo).toBe(false);
  });

  it("parks the command back on the future stack when a redo's server write fails", async () => {
    const apply = vi
      .fn<ApplyAction>()
      .mockResolvedValueOnce({ ok: true }) // undo succeeds
      .mockResolvedValue({ ok: false }); // redo fails
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const apiRef = setup(apply);

    await act(async () => {
      apiRef.current!.commit(createAction);
    });
    await act(async () => {
      await apiRef.current!.undo();
    });
    expect(apiRef.current!.canRedo).toBe(true);
    await act(async () => {
      await apiRef.current!.redo();
    });
    // Failed redo → command returns to the future stack.
    expect(apiRef.current!.canRedo).toBe(true);
    expect(apiRef.current!.canUndo).toBe(false);
  });

  it("clears the redo stack when a new command is committed after an undo", async () => {
    const apply = vi.fn<ApplyAction>(async () => ({ ok: true }));
    const apiRef = setup(apply);

    await act(async () => {
      apiRef.current!.commit(createAction);
    });
    await act(async () => {
      await apiRef.current!.undo();
    });
    expect(apiRef.current!.canRedo).toBe(true);
    await act(async () => {
      apiRef.current!.commit({ type: "create", record: record("b") });
    });
    expect(apiRef.current!.canRedo).toBe(false);
  });

  it("resets both stacks", async () => {
    const apply = vi.fn<ApplyAction>(async () => ({ ok: true }));
    const apiRef = setup(apply);
    await act(async () => {
      apiRef.current!.commit(createAction);
    });
    await act(async () => {
      apiRef.current!.reset();
    });
    expect(apiRef.current!.canUndo).toBe(false);
    expect(apiRef.current!.canRedo).toBe(false);
  });

  it("drops another author's action from the stack", async () => {
    const apply = vi.fn<ApplyAction>(async () => ({ ok: true }));
    const apiRef = setup(apply, "user-1");
    await act(async () => {
      apiRef.current!.commit({
        type: "delete",
        record: { ...record("x"), authorId: "user-2" } as AnnotationRecord,
      });
    });
    // Not my action — never entered the stack.
    expect(apiRef.current!.canUndo).toBe(false);
  });
});
