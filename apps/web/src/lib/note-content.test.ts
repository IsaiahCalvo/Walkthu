import { describe, expect, it } from "vitest";
import { parseNoteContent } from "./note-content";

describe("parseNoteContent", () => {
  it("returns a stored TipTap document as is", () => {
    const doc = { type: "doc", content: [{ type: "paragraph" }] };
    expect(parseNoteContent(JSON.stringify(doc))).toEqual(doc);
  });

  it("shows plain text notes as paragraphs instead of throwing", () => {
    expect(parseNoteContent("Test note\nsecond line")).toEqual({
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Test note" }] },
        { type: "paragraph", content: [{ type: "text", text: "second line" }] },
      ],
    });
  });

  it("treats broken JSON as text", () => {
    expect(parseNoteContent("{ not json")).toEqual({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "{ not json" }] }],
    });
  });

  it("gives null for empty notes", () => {
    expect(parseNoteContent("")).toBeNull();
    expect(parseNoteContent("   ")).toBeNull();
    expect(parseNoteContent(null)).toBeNull();
  });
});
