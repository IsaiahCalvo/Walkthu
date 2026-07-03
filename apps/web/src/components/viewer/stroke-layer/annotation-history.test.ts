import { describe, expect, it } from "vitest";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import {
  EMPTY_HISTORY,
  UNDO_HISTORY_CAP,
  actionBelongsToAuthor,
  canRedo,
  canUndo,
  commandFor,
  invertAnnotationHistoryAction,
  popForRedo,
  popForUndo,
  pushHistory,
  recordAuthorId,
  type AnnotationHistoryAction,
} from "./annotation-history";

function record(id: string, extra: Record<string, unknown> = {}): AnnotationRecord {
  return {
    id,
    walkthrough_id: "wt-1",
    floor_id: "floor-1",
    pageIndex: 0,
    kind: "pen",
    stroke: {
      points: [{ xPct: 0.1, yPct: 0.1 }],
      color: "#000000",
      opacity: 1,
      widthPx: 2,
    },
    updated_at: "2026-07-02T00:00:00.000Z",
    ...extra,
  } as AnnotationRecord;
}

describe("invertAnnotationHistoryAction", () => {
  it("inverts create into a delete of the same record", () => {
    const action: AnnotationHistoryAction = { type: "create", record: record("a") };
    expect(invertAnnotationHistoryAction(action)).toEqual({
      type: "delete",
      record: record("a"),
    });
  });

  it("inverts delete into a create of the same record (id-stable)", () => {
    const action: AnnotationHistoryAction = { type: "delete", record: record("a") };
    const inverse = invertAnnotationHistoryAction(action);
    expect(inverse).toEqual({ type: "create", record: record("a") });
    // The recreated record carries the ORIGINAL id, so undo restores the row
    // in place rather than spawning a duplicate.
    expect(inverse.type === "create" && inverse.record.id).toBe("a");
  });

  it("inverts update by swapping before/after", () => {
    const before = record("a");
    const after = record("a", { updated_at: "2026-07-02T01:00:00.000Z" });
    const action: AnnotationHistoryAction = { type: "update", before, after };
    expect(invertAnnotationHistoryAction(action)).toEqual({
      type: "update",
      before: after,
      after: before,
    });
  });

  it("inverts a batch by swapping removed/added per member", () => {
    const original = record("orig");
    const frag = record("frag");
    const action: AnnotationHistoryAction = {
      type: "batch",
      members: [{ removed: [original], added: [frag] }],
    };
    expect(invertAnnotationHistoryAction(action)).toEqual({
      type: "batch",
      members: [{ removed: [frag], added: [original] }],
    });
  });

  it("round-trips: inverting twice returns the original action", () => {
    const action: AnnotationHistoryAction = {
      type: "batch",
      members: [{ removed: [record("a")], added: [record("b"), record("c")] }],
    };
    expect(
      invertAnnotationHistoryAction(invertAnnotationHistoryAction(action)),
    ).toEqual(action);
  });
});

describe("history stack", () => {
  it("pushes commands and enables undo but not redo", () => {
    const state = pushHistory(EMPTY_HISTORY, commandFor({ type: "create", record: record("a") }));
    expect(canUndo(state)).toBe(true);
    expect(canRedo(state)).toBe(false);
  });

  it("moves a command from past to future on undo and back on redo", () => {
    const pushed = pushHistory(EMPTY_HISTORY, commandFor({ type: "create", record: record("a") }));
    const undo = popForUndo(pushed);
    expect(undo).not.toBeNull();
    expect(undo!.command.action.type).toBe("create");
    expect(canUndo(undo!.next)).toBe(false);
    expect(canRedo(undo!.next)).toBe(true);

    const redo = popForRedo(undo!.next);
    expect(redo).not.toBeNull();
    expect(redo!.command.action.type).toBe("create");
    expect(canUndo(redo!.next)).toBe(true);
    expect(canRedo(redo!.next)).toBe(false);
  });

  it("returns null when there is nothing to undo or redo", () => {
    expect(popForUndo(EMPTY_HISTORY)).toBeNull();
    expect(popForRedo(EMPTY_HISTORY)).toBeNull();
  });

  it("clears the redo stack when a new command is pushed", () => {
    const a = pushHistory(EMPTY_HISTORY, commandFor({ type: "create", record: record("a") }));
    const undone = popForUndo(a)!.next;
    expect(canRedo(undone)).toBe(true);
    const b = pushHistory(undone, commandFor({ type: "create", record: record("b") }));
    // A fresh edit forks history: the previously-undone command is gone.
    expect(canRedo(b)).toBe(false);
    expect(b.past).toHaveLength(1);
    expect(b.past[0]!.action.type).toBe("create");
  });

  it("caps the past stack at UNDO_HISTORY_CAP, dropping the oldest", () => {
    let state = EMPTY_HISTORY;
    for (let i = 0; i < UNDO_HISTORY_CAP + 25; i++) {
      state = pushHistory(state, commandFor({ type: "create", record: record(`a${i}`) }));
    }
    expect(state.past).toHaveLength(UNDO_HISTORY_CAP);
    // Oldest 25 were dropped; the newest is still on top.
    const first = state.past[0]!.action;
    expect(first.type === "create" && first.record.id).toBe("a25");
    const last = state.past[state.past.length - 1]!.action;
    expect(last.type === "create" && last.record.id).toBe(`a${UNDO_HISTORY_CAP + 24}`);
  });
});

describe("author scoping", () => {
  it("treats records with no author id as own", () => {
    expect(recordAuthorId(record("a"))).toBeNull();
    expect(actionBelongsToAuthor({ type: "create", record: record("a") }, "user-1")).toBe(true);
  });

  it("reads an explicit author id when present", () => {
    const mine = record("a", { authorId: "user-1" });
    const theirs = record("b", { authorId: "user-2" });
    expect(recordAuthorId(mine)).toBe("user-1");
    expect(actionBelongsToAuthor({ type: "create", record: mine }, "user-1")).toBe(true);
    expect(actionBelongsToAuthor({ type: "delete", record: theirs }, "user-1")).toBe(false);
  });

  it("rejects a batch that touches another author's record", () => {
    const action: AnnotationHistoryAction = {
      type: "batch",
      members: [
        { removed: [record("a", { authorId: "user-1" })], added: [] },
        { removed: [record("b", { authorId: "user-2" })], added: [] },
      ],
    };
    expect(actionBelongsToAuthor(action, "user-1")).toBe(false);
  });

  it("passes everything when no user id is supplied", () => {
    const action: AnnotationHistoryAction = {
      type: "delete",
      record: record("a", { authorId: "user-2" }),
    };
    expect(actionBelongsToAuthor(action, null)).toBe(true);
  });
});
