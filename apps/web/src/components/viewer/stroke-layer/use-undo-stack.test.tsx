// @vitest-environment jsdom

import { useCallback } from "react";
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ANNOTATION_HISTORY_LIMITS } from "./annotation-history";
import { useAnnotationMutationGate } from "./use-annotation-mutation-gate";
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

  // On a slow connection five presses took as long as five saves to be seen.
  describe("shows the presses that wait behind a save", () => {
    const step = (name: string) => ({ walkthroughId: "walk-1", undo: { name }, redo: { name } });
    const setUp = () => {
      const saves: Array<(ok: boolean) => void> = [];
      const apply = vi.fn(
        (_direction: string, saved: ReturnType<typeof step>) =>
          new Promise<{ ok: true; command: typeof saved } | { ok: false }>((resolve) => {
            saves.push((ok) => resolve(ok ? { ok, command: saved } : { ok }));
          }),
      );
      const seen: string[] = [];
      const show = (direction: string, shown: ReturnType<typeof step>, back: boolean) => {
        seen.push(`${back ? "off" : "on"} ${direction} ${shown.undo.name}`);
        return true;
      };
      const { result } = renderHook(() =>
        useUndoStack({ walkthroughId: "walk-1", ownsActiveViewer: true, apply, show }),
      );
      for (const name of ["a", "b", "c"]) act(() => result.current.commit(step(name)));
      return { apply, saves, seen, result };
    };

    it("each at once, and saves them in order", async () => {
      const { apply, saves, seen, result } = setUp();
      act(() => {
        for (const way of ["undo", "undo", "undo", "redo"] as const) void result.current[way]();
      });
      expect(seen).toEqual(["on undo b", "on undo a", "on redo a"]);
      await act(async () => saves.shift()!(true));
      // One mark moved three times must not jump back at each answer.
      expect(seen.slice(3)).toEqual(["on undo a", "on redo a"]);
      for (const _ of [0, 1, 2]) await act(async () => saves.shift()!(true));
      expect(apply.mock.calls.map(([way, saved]) => `${way} ${saved.undo.name}`)).toEqual([
        "undo c", "undo b", "undo a", "redo a",
      ]);
      expect(seen.some((line) => line.startsWith("off"))).toBe(false);
    });

    it("and takes them off, newest first, when the one before them fails", async () => {
      const { apply, saves, seen, result } = setUp();
      act(() => {
        for (const way of ["undo", "undo", "undo"] as const) void result.current[way]();
      });
      await act(async () => saves.shift()!(false));
      expect(seen.slice(2)).toEqual(["off undo a", "off undo b", "off undo c"]);
      expect(apply).toHaveBeenCalledTimes(1);
      expect(result.current.canUndo).toBe(true);
    });
  });

  // On a slow connection an Undo used to wait for every save in line, and then
  // took away a mark drawn after the press.
  describe("puts an Undo pressed during a save in line behind that save", () => {
    const step = (name: string) => ({ walkthroughId: "walk-1", undo: { name }, redo: { name } });
    const settle = () => act(async () => {
      for (let turn = 0; turn < 10; turn += 1) await Promise.resolve();
    });
    const setUp = () => {
      const log: string[] = [];
      const apply = vi.fn(async (way: string, saved: ReturnType<typeof step>) => {
        log.push(`${way} ${saved.undo.name}`);
        return { ok: true as const, command: saved };
      });
      const { result } = renderHook(() => {
        const gate = useAnnotationMutationGate();
        const shownUndone = useCallback((saved: { undo: { name: string } }) => (undone: boolean) =>
          void log.push(`${undone ? "hide" : "show"} ${saved.undo.name}`), []);
        return {
          gate,
          history: useUndoStack({ walkthroughId: "walk-1", ownsActiveViewer: true, apply, mutationGate: gate, shownUndone }),
        };
      });
      const { gate } = result.current;
      /** Draws a mark: gives what the server's answer does. */
      const draw = (name: string, groupId: string | null = null) => {
        const ended = result.current.history.beginStep({
          groupId,
          showUndone: (undone) => log.push(`${undone ? "hide" : "show"} ${name}`),
        });
        const turn = gate.takeTurn();
        return async (ok = true) => {
          await turn;
          act(() => {
            gate.release();
            if (ok) result.current.history.commit(step(name));
            log.push(`${ok ? "saved" : "failed"} ${name}`);
            ended();
          });
        };
      };
      const press = (way: "undo" | "redo") => act(() => void result.current.history[way]());
      return { draw, press, log, result };
    };

    it("and leaves the mark drawn after the press alone", async () => {
      const { draw, press, log, result } = setUp();
      const first = draw("a");
      press("undo");
      expect(log).toEqual(["hide a"]);
      const second = draw("b");
      await first();
      await settle();
      expect(log).toEqual(["hide a", "saved a", "show a", "undo a"]);
      await second();
      expect(log.at(-1)).toBe("saved b");
      expect(result.current.history.canUndo).toBe(true);
    });

    it("and shows two presses at once, newest first", async () => {
      const { draw, press, log } = setUp();
      const first = draw("a");
      const second = draw("b");
      press("undo");
      press("undo");
      expect(log).toEqual(["hide b", "hide a"]);
      await first();
      await second();
      await settle();
      expect(log.filter((line) => line.startsWith("undo"))).toEqual(["undo b", "undo a"]);
    });

    it("and shows the steps before it at once too, each once", async () => {
      const { draw, press, log } = setUp();
      await draw("a")();
      await draw("b")();
      await settle();
      log.length = 0;
      const third = draw("c");
      press("undo");
      press("undo");
      press("undo");
      press("undo");
      expect(log).toEqual(["hide c", "hide b", "hide a"]);
      press("redo");
      press("redo");
      expect(log.slice(3)).toEqual(["show a"]);
      await third();
      await settle();
      expect(log.filter((line) => line.startsWith("undo"))).toEqual(["undo c", "undo b", "undo a"]);
    });

    it("and a Node moved after the presses is left alone", async () => {
      const { draw, press, log, result } = setUp();
      await draw("a")();
      await settle();
      const second = draw("b");
      press("undo");
      press("undo");
      act(() => result.current.history.commit(step("node"), { ignoreMutationGate: true, apart: true }));
      await second();
      await settle();
      expect(log.filter((line) => line.startsWith("undo"))).toEqual(["undo b", "undo a"]);
      press("undo");
      await settle();
      expect(log.at(-1)).toBe("undo node");
    });

    it("and one more press, after a Node was moved, takes back the Node", async () => {
      const { draw, press, log, result } = setUp();
      await draw("a")();
      await settle();
      const second = draw("b");
      press("undo");
      act(() => result.current.history.commit(step("node"), { ignoreMutationGate: true, apart: true }));
      press("undo");
      await second();
      await settle();
      expect(log.filter((line) => line.startsWith("undo"))).toEqual(["undo b", "undo node"]);
    });

    it("and a Node moved after the presses can be undone when the save failed", async () => {
      const { draw, press, log, result } = setUp();
      const first = draw("a");
      press("undo");
      act(() => result.current.history.commit(step("node"), { ignoreMutationGate: true, apart: true }));
      await first(false);
      await settle();
      expect(log.filter((line) => line.startsWith("undo"))).toEqual([]);
      expect(result.current.history.canUndo).toBe(true);
    });

    it("and still counts right when a save is answered between two presses", async () => {
      const { draw, press, log } = setUp();
      await draw("a")();
      await settle();
      const second = draw("b");
      const third = draw("c");
      press("undo");
      press("undo");
      await second();
      await settle();
      press("undo");
      expect(log.filter((line) => line.startsWith("hide"))).toEqual(["hide c", "hide b", "hide a"]);
      await third();
      await settle();
      expect(log.filter((line) => line.startsWith("undo"))).toEqual(["undo c", "undo b", "undo a"]);
      const left = log.filter((line) => /^(hide|show)/.test(line)).map((line) => line.slice(5));
      expect(left.sort()).toEqual(["a", "a", "b", "b", "c", "c"]);
    });

    it("and a Redo puts the mark back before the save is done", async () => {
      const { draw, press, log, result } = setUp();
      const first = draw("a");
      press("undo");
      press("redo");
      expect(log).toEqual(["hide a", "show a"]);
      await first();
      await settle();
      expect(log.slice(3)).toEqual(["undo a", "redo a"]);
      expect(result.current.history.canUndo).toBe(true);
    });

    it("and hides every save of one step together", () => {
      const { draw, press, log } = setUp();
      draw("a");
      draw("b", "group");
      draw("c", "group");
      press("undo");
      expect(log).toEqual(["hide c", "hide b"]);
    });

    it("and never undoes an older step when that save fails", async () => {
      const { draw, press, log, result } = setUp();
      await draw("old")();
      const next = draw("new");
      press("undo");
      await next(false);
      await settle();
      expect(log).toEqual(["saved old", "hide new", "failed new", "show new"]);
      expect(result.current.history.canUndo).toBe(true);
      press("undo");
      await settle();
      expect(log.at(-1)).toBe("undo old");
    });
  });
});
