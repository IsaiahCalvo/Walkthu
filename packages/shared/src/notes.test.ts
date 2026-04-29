import { describe, expect, it } from "vitest";
import { linkNoteSelectionToNode } from "./notes";

describe("note linking", () => {
  it("creates a stable link from a selected note range to a node", () => {
    expect(
      linkNoteSelectionToNode({
        noteId: "note-1",
        nodeId: "node-7",
        selection: { kind: "text", startOffset: 8, endOffset: 24 },
      }),
    ).toMatchObject({
      noteId: "note-1",
      nodeId: "node-7",
      targetKind: "node",
      selection: { kind: "text", startOffset: 8, endOffset: 24 },
    });
  });
});
