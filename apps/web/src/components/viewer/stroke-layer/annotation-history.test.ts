import { describe, expect, it } from "vitest";
import {
  ANNOTATION_HISTORY_LIMITS,
  boundAnnotationHistory,
  emptyAnnotationHistory,
  popHistory,
  pushConfirmedHistory,
} from "./annotation-history";

describe("annotation history", () => {
  it("caps confirmed commands and clears redo on a new edit", () => {
    let state = emptyAnnotationHistory<{ value: number }>();
    for (let value = 0; value <= ANNOTATION_HISTORY_LIMITS.maxCommands; value += 1) {
      state = pushConfirmedHistory(state, {
        walkthroughId: "walk-1",
        undo: { value },
        redo: { value: value + 1 },
      });
    }
    expect(state.past).toHaveLength(ANNOTATION_HISTORY_LIMITS.maxCommands);
    expect(state.past[0]!.command.undo.value).toBe(1);
    expect(state.future).toHaveLength(0);
  });

  it("rejects oversized or unserializable commands", () => {
    const state = emptyAnnotationHistory<unknown>();
    expect(
      pushConfirmedHistory(state, {
        walkthroughId: "walk-1",
        undo: "x".repeat(ANNOTATION_HISTORY_LIMITS.maxCommandBytes),
        redo: null,
      }),
    ).toBe(state);
    const circular: { self?: unknown } = {};
    circular.self = circular;
    expect(
      pushConfirmedHistory(state, {
        walkthroughId: "walk-1",
        undo: circular,
        redo: null,
      }),
    ).toBe(state);
  });

  it("clears stale redo when a confirmed edit cannot be recorded", () => {
    const recorded = pushConfirmedHistory(emptyAnnotationHistory<unknown>(), {
      walkthroughId: "walk-1",
      undo: 1,
      redo: 2,
    });
    const undone = {
      past: [],
      future: recorded.past,
    };

    expect(
      pushConfirmedHistory(undone, {
        walkthroughId: "walk-1",
        undo: "x".repeat(ANNOTATION_HISTORY_LIMITS.maxCommandBytes),
        redo: null,
      }),
    ).toEqual({ past: [], future: [] });
  });

  it("pops undo and redo from deterministic ends", () => {
    const command = { walkthroughId: "walk-1", undo: 1, redo: 2 };
    const state = pushConfirmedHistory(emptyAnnotationHistory<number>(), command);
    expect(popHistory(state, "undo")?.entry.command).toEqual(command);
    expect(popHistory({ past: [], future: state.past }, "redo")?.entry.command).toEqual(
      command,
    );
  });

  it("enforces the byte budget across past and future", () => {
    const bytes = 500_000;
    const entries = Array.from({ length: 9 }, (_, index) => ({
      bytes,
      command: { walkthroughId: "walk-1", undo: index, redo: index },
    }));
    const bounded = boundAnnotationHistory({
      past: entries.slice(0, 5),
      future: entries.slice(5),
    });
    expect([...bounded.past, ...bounded.future].reduce((sum, entry) => sum + entry.bytes, 0))
      .toBeLessThanOrEqual(ANNOTATION_HISTORY_LIMITS.maxHistoryBytes);
  });
});
