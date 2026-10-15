import { describe, expect, it } from "vitest";
import { NOTES_ENGINE_VERSION, serializeNotesDocument } from "@walkthrough/shared";
import { hasAnyContent, isNotesEmpty } from "./smart-delete-behavior";

describe("note-aware pin deletion", () => {
  it("retains drawings even when the display summary is empty", () => {
    const content = serializeNotesDocument({
      type: "walkthru-notes", version: 1, engine: "blocksuite", engineVersion: NOTES_ENGINE_VERSION,
      update: "AAA=", summary: { text: "", blockCount: 0, shapeCount: 0 },
    });
    expect(hasAnyContent({ mediaCount: 0, audioCount: 0, hasNotes: !isNotesEmpty(content) })).toBe(true);
  });
  it.each(["image", "drawing", "table"])("retains a TipTap %s-only note", (type) => {
    expect(isNotesEmpty(JSON.stringify({ type: "doc", content: [{ type }] }))).toBe(false);
  });
  it("retains unavailable and damaged documents", () => {
    expect(isNotesEmpty('{"type":"walkthru-notes","version":99}')).toBe(false);
    expect(isNotesEmpty('{"type":"walkthru-notes",')).toBe(false);
    expect(isNotesEmpty('{"unknown":true}')).toBe(false);
  });
  it("still permits deletion of blank ordinary notes", () => {
    expect(isNotesEmpty(" \n")).toBe(true);
    expect(isNotesEmpty('{"type":"doc","content":[{"type":"paragraph"}]}')).toBe(true);
  });
});
