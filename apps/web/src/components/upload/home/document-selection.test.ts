import { describe, expect, it } from "vitest";
import {
  allPicked,
  archivedMessage,
  batchResultMessage,
  nextSelection,
  projectChangeMessage,
  pruneSelection,
  selectAllCheckState,
  selectAllState,
  selectModeActionState,
  selectionModeFromEvent,
  selectionToggles,
  toggleAll,
} from "./document-selection";

const order = ["a", "b", "c", "d", "e"];

describe("which rule a click asks for", () => {
  it("reads Shift, Cmd and Ctrl, and toggles on a plain click in Select mode", () => {
    expect(selectionModeFromEvent({})).toBe("single");
    expect(selectionModeFromEvent({ shiftKey: true })).toBe("range");
    expect(selectionModeFromEvent({ metaKey: true })).toBe("toggle");
    expect(selectionModeFromEvent({ ctrlKey: true })).toBe("toggle");
    expect(selectionModeFromEvent({}, true)).toBe("toggle");
    expect(selectionModeFromEvent({ shiftKey: true }, true)).toBe("range");
    expect(selectionModeFromEvent(null)).toBe("single");
  });
});

describe("nextSelection", () => {
  it("picks one row on a plain click and makes it the anchor", () => {
    expect(nextSelection({ order, selected: new Set(["a", "b"]), anchor: "a", id: "d", mode: "single" }))
      .toEqual({ selected: new Set(["d"]), anchor: "d" });
  });

  it("adds and takes away one row on Cmd-click", () => {
    const added = nextSelection({ order, selected: new Set(["a"]), anchor: "a", id: "c", mode: "toggle" });
    expect(added).toEqual({ selected: new Set(["a", "c"]), anchor: "c" });
    expect(nextSelection({ order, selected: added.selected, anchor: "c", id: "a", mode: "toggle" }).selected)
      .toEqual(new Set(["c"]));
  });

  it("picks the range from the anchor, either way, in place of the rest", () => {
    expect(nextSelection({ order, selected: new Set(["e"]), anchor: "b", id: "d", mode: "range" }))
      .toEqual({ selected: new Set(["b", "c", "d"]), anchor: "b" });
    expect(nextSelection({ order, selected: new Set(), anchor: "d", id: "b", mode: "range" }).selected)
      .toEqual(new Set(["b", "c", "d"]));
  });

  it("falls back to one row when the anchor is gone", () => {
    expect(nextSelection({ order, selected: new Set(), anchor: "zz", id: "c", mode: "range" }))
      .toEqual({ selected: new Set(["c"]), anchor: "c" });
    expect(nextSelection({ order, selected: new Set(), anchor: null, id: "c", mode: "range" }).selected)
      .toEqual(new Set(["c"]));
  });
});

describe("whole-list helpers", () => {
  it("drops rows no longer shown and keeps the same set when nothing changed", () => {
    const picked = new Set(["a", "c"]);
    expect(pruneSelection(picked, order)).toBe(picked);
    expect(pruneSelection(picked, ["a", "b"])).toEqual(new Set(["a"]));
  });

  it("selects all, then none", () => {
    expect(toggleAll(new Set(["a"]), ["a", "b"])).toEqual(new Set(["a", "b"]));
    expect(toggleAll(new Set(["a", "b"]), ["a", "b"])).toEqual(new Set());
    expect(allPicked(new Set(), [])).toBe(false);
  });

  it("gives the header box's state", () => {
    expect(selectAllCheckState(0, 4)).toBe("false");
    expect(selectAllCheckState(2, 4)).toBe("mixed");
    expect(selectAllCheckState(4, 4)).toBe("true");
    expect(selectAllCheckState(0, 0)).toBe("false");
  });

  it("lists the rows to flip for a parent that only toggles", () => {
    expect(selectionToggles(new Set(["a", "b"]), new Set(["b", "c"])).sort()).toEqual(["a", "c"]);
    expect(selectionToggles(new Set(["a"]), new Set(["a"]))).toEqual([]);
  });
});

describe("Select-mode actions (Survey's disabledActions)", () => {
  it("is off with nothing picked and says what is missing", () => {
    expect(selectModeActionState("delete", "Delete", { count: 0 }))
      .toEqual({ enabled: false, tooltip: "Select something to delete", reason: null });
  });

  it("says why a selection can't take it", () => {
    expect(selectModeActionState("share", "Share", { count: 2, can: "Share one document at a time" }))
      .toEqual({ enabled: false, tooltip: "Share one document at a time", reason: "Share one document at a time" });
    expect(selectModeActionState("move", "Move", { count: 1, can: false }).tooltip).toBe("Can’t move this selection");
    expect(selectModeActionState("copy", "Copy", { count: 3 })).toEqual({ enabled: true, tooltip: "Copy", reason: null });
  });

  it("keeps All on while there is anything to pick", () => {
    expect(selectAllState(0, false)).toEqual({ enabled: false, tooltip: "Nothing to select" });
    expect(selectAllState(3, false).tooltip).toBe("Select all");
    expect(selectAllState(3, true).tooltip).toBe("Select none");
  });
});

describe("toast words", () => {
  it("counts what moved, copied and half-worked", () => {
    expect(archivedMessage(1)).toBe("Moved to Archive");
    expect(archivedMessage(3)).toBe("Moved 3 documents to Archive");
    expect(archivedMessage(2, "project")).toBe("Moved 2 projects to Archive");
    expect(archivedMessage(1, "project")).toBe("Project moved to Archive");
    expect(projectChangeMessage("move", 1, "Roof")).toBe("Moved 1 document to Roof");
    expect(projectChangeMessage("copy", 2, " ")).toBe("Copied 2 documents to the project");
    expect(batchResultMessage(3, 0, { past: "restored", verb: "restore" })).toBe("3 documents restored");
    expect(batchResultMessage(2, 1, { past: "restored", verb: "restore" })).toBe("2 restored, 1 failed");
    expect(batchResultMessage(0, 2, { past: "restored", verb: "restore" })).toBe("Couldn’t restore 2 documents");
  });
});
