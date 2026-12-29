// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ANNOTATION_HISTORY_LIMITS } from "./annotation-history";
import { useUndoStack } from "./use-undo-stack";

const command = {
  walkthroughId: "walk-1",
  undo: { revision: 1 },
  redo: { revision: 2 },
};

describe("useUndoStack", () => {
  it("records only the exact active viewer and clears on switch", () => {
    const apply = vi.fn();
    const { result, rerender } = renderHook(
      ({ walkthroughId, ownsActiveViewer }) =>
        useUndoStack({ walkthroughId, ownsActiveViewer, apply }),
      { initialProps: { walkthroughId: "walk-1", ownsActiveViewer: true } },
    );
    act(() => result.current.commit(command));
    expect(result.current.canUndo).toBe(true);
    rerender({ walkthroughId: "walk-2", ownsActiveViewer: true });
    expect(result.current.canUndo).toBe(false);
    act(() => result.current.commit(command));
    expect(result.current.canUndo).toBe(false);
  });

  it("rejects a late confirmed command through a stale viewer closure", () => {
    const apply = vi.fn();
    const { result, rerender } = renderHook(
      ({ walkthroughId }) =>
        useUndoStack({ walkthroughId, ownsActiveViewer: true, apply }),
      { initialProps: { walkthroughId: "walk-1" } },
    );
    const staleCommit = result.current.commit;
    rerender({ walkthroughId: "walk-2" });
    act(() => staleCommit(command));
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(false);
  });

  it("does not resurrect history after same-viewer deactivation and reactivation", () => {
    const apply = vi.fn();
    const { result, rerender } = renderHook(
      ({ ownsActiveViewer }) =>
        useUndoStack({
          walkthroughId: "walk-1",
          ownsActiveViewer,
          apply,
        }),
      { initialProps: { ownsActiveViewer: true } },
    );
    act(() => result.current.commit(command));
    expect(result.current.canUndo).toBe(true);
    rerender({ ownsActiveViewer: false });
    expect(result.current.canUndo).toBe(false);
    rerender({ ownsActiveViewer: true });
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(false);
  });

  it("parks a failed replay and uses authoritative command state after success", async () => {
    const authoritative = {
      ...command,
      undo: { revision: 3 },
      redo: { revision: 4 },
    };
    const apply = vi
      .fn()
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce({ ok: true, command: authoritative })
      .mockResolvedValueOnce({ ok: true, command: authoritative });
    const { result } = renderHook(() =>
      useUndoStack({
        walkthroughId: "walk-1",
        ownsActiveViewer: true,
        apply,
      }),
    );
    act(() => result.current.commit(command));
    await act(() => result.current.undo());
    expect(result.current.canUndo).toBe(true);
    expect(result.current.canRedo).toBe(false);
    await act(() => result.current.undo());
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(true);
    await act(() => result.current.redo());
    expect(apply).toHaveBeenLastCalledWith("redo", authoritative);
  });

  // KAL-1048: a step saved while an Undo was running was thrown away, so what
  // it made could never be undone.
  it("serializes replay and keeps a step made meanwhile", async () => {
    let release!: () => void;
    const apply = vi.fn(
      () =>
        new Promise<{ ok: false }>((resolve) => {
          release = () => resolve({ ok: false });
        }),
    );
    const { result } = renderHook(() =>
      useUndoStack({ walkthroughId: "walk-1", ownsActiveViewer: true, apply }),
    );
    act(() => result.current.commit(command));
    const newer = { walkthroughId: "walk-1", undo: { revision: 99 }, redo: { revision: 100 } };
    let first!: Promise<void>;
    act(() => {
      first = result.current.undo();
      void result.current.undo();
      result.current.commit(newer);
    });
    expect(apply).toHaveBeenCalledTimes(1);
    release();
    await act(() => first);
    expect(result.current.canUndo).toBe(true);
    let second!: Promise<void>;
    act(() => {
      second = result.current.undo();
    });
    expect(apply).toHaveBeenLastCalledWith("undo", newer);
    release();
    await act(() => second);
  });

  it("releases the shared gate when replay preparation throws", async () => {
    const beforeReplay = vi.fn(() => {
      throw new Error("discard failed");
    });
    const apply = vi.fn();
    const { result } = renderHook(() =>
      useUndoStack({
        walkthroughId: "walk-1",
        ownsActiveViewer: true,
        apply,
        beforeReplay,
      }),
    );
    act(() => result.current.commit(command));
    await act(() => result.current.undo());
    await act(() => result.current.undo());
    expect(beforeReplay).toHaveBeenCalledTimes(2);
    expect(apply).not.toHaveBeenCalled();
    expect(result.current.canUndo).toBe(true);
    expect(result.current.busy).toBe(false);
  });

  it("drops history after durable success with an unrecordable response", async () => {
    const apply = vi.fn().mockResolvedValue({
      ok: true,
      command: {
        walkthroughId: "walk-1",
        undo: { value: "x".repeat(ANNOTATION_HISTORY_LIMITS.maxCommandBytes) },
        redo: null,
      },
    });
    const { result } = renderHook(() =>
      useUndoStack({ walkthroughId: "walk-1", ownsActiveViewer: true, apply }),
    );
    act(() => result.current.commit(command));
    await act(() => result.current.undo());
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(false);
  });

  it("does not resurrect history when the viewer switches during replay", async () => {
    let release!: () => void;
    const apply = vi.fn(
      () =>
        new Promise<{ ok: true; command: typeof command }>((resolve) => {
          release = () => resolve({ ok: true, command });
        }),
    );
    const { result, rerender } = renderHook(
      ({ walkthroughId }) =>
        useUndoStack({ walkthroughId, ownsActiveViewer: true, apply }),
      { initialProps: { walkthroughId: "walk-1" } },
    );
    act(() => result.current.commit(command));
    let replay!: Promise<void>;
    act(() => {
      replay = result.current.undo();
    });
    rerender({ walkthroughId: "walk-2" });
    release();
    await act(() => replay);
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(false);
  });

  it("drops a late replay across same-viewer ABA reactivation", async () => {
    let release!: () => void;
    const apply = vi.fn(
      () =>
        new Promise<{ ok: true; command: typeof command }>((resolve) => {
          release = () => resolve({ ok: true, command });
        }),
    );
    const { result, rerender } = renderHook(
      ({ ownsActiveViewer }) =>
        useUndoStack({
          walkthroughId: "walk-1",
          ownsActiveViewer,
          apply,
        }),
      { initialProps: { ownsActiveViewer: true } },
    );
    act(() => result.current.commit(command));
    let replay!: Promise<void>;
    act(() => {
      replay = result.current.undo();
    });
    rerender({ ownsActiveViewer: false });
    rerender({ ownsActiveViewer: true });
    release();
    await act(() => replay);
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(false);
  });
});
