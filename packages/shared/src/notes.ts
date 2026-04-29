import type { EntityId } from "./types";

export type NoteSelection =
  | {
      kind: "text";
      startOffset: number;
      endOffset: number;
    }
  | {
      kind: "drawing";
      strokeIds: EntityId[];
    };

export type NoteLink = {
  id: EntityId;
  noteId: EntityId;
  nodeId: EntityId;
  targetKind: "node";
  selection: NoteSelection;
};

type LinkNoteSelectionInput = {
  noteId: EntityId;
  nodeId: EntityId;
  selection: NoteSelection;
  id?: EntityId;
};

export function linkNoteSelectionToNode(input: LinkNoteSelectionInput): NoteLink {
  validateSelection(input.selection);

  return {
    id: input.id ?? `${input.noteId}:${input.nodeId}:${selectionKey(input.selection)}`,
    noteId: input.noteId,
    nodeId: input.nodeId,
    targetKind: "node",
    selection: input.selection,
  };
}

function validateSelection(selection: NoteSelection) {
  if (selection.kind === "text") {
    if (selection.startOffset < 0 || selection.endOffset <= selection.startOffset) {
      throw new RangeError("Text selections require a positive selected range");
    }
    return;
  }

  if (selection.strokeIds.length === 0) {
    throw new RangeError("Drawing selections require at least one stroke");
  }
}

function selectionKey(selection: NoteSelection) {
  if (selection.kind === "text") {
    return `${selection.startOffset}-${selection.endOffset}`;
  }

  return selection.strokeIds.join(".");
}
