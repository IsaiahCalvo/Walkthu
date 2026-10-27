import { describe, expect, it } from "vitest";
import {
  MAX_NOTES_DOCUMENT_CHARS, MAX_NOTES_SUMMARY_CHARS, MAX_NOTES_UPDATE_CHARS,
  NOTES_DOCUMENT_TYPE, NOTES_ENGINE_VERSION, NOTES_NATIVE_BOX_TYPE, isCanonicalNotesUpdate,
  isNotesDocumentEmpty, notesBlockSnapshotSummary, notesDocumentPlainText,
  parseNotesDocument, serializeNotesDocument, notesSurfaceElementsSnapshot, type NotesDocumentV1,
} from "./notes-document";

const envelope = (overrides: Partial<NotesDocumentV1> = {}): NotesDocumentV1 => ({
  type: NOTES_DOCUMENT_TYPE, version: 1, engine: "blocksuite", engineVersion: NOTES_ENGINE_VERSION,
  update: "AAA=", summary: { text: "A note", blockCount: 4, shapeCount: 1 }, ...overrides,
});
const tiptap = (content: unknown[]) => JSON.stringify({ type: "doc", content });

describe("versioned Notes persistence", () => {
  it("round trips the snapshot and original content without normalizing it", () => {
    const original = ' { "type": "doc", "content": [] }\n';
    const value = envelope({ legacyContent: original });
    expect(parseNotesDocument(serializeNotesDocument(value))).toEqual({ kind: "canvas", document: value });
    expect(JSON.parse(serializeNotesDocument(value)).legacyContent).toBe(original);
  });
  it.each([null, undefined, "", " \n\t"])("recognizes truly empty input %j", (value) => {
    expect(parseNotesDocument(value)).toEqual({ kind: "empty" });
    expect(isNotesDocumentEmpty(value)).toBe(true);
  });
  it("keeps plain text and valid TipTap separate from canvas", () => {
    expect(parseNotesDocument("hello")).toEqual({ kind: "legacy", format: "plain-text", content: "hello" });
    expect(parseNotesDocument("42")).toMatchObject({ kind: "legacy", format: "plain-text" });
    expect(parseNotesDocument(tiptap([]))).toMatchObject({ kind: "legacy", format: "tiptap" });
  });
  it.each([{ version: 2 }, { engine: "other" }, { engineVersion: "0.23.0" }])("preserves unavailable versions %j", (override) => {
    const raw = JSON.stringify({ ...envelope(), ...override });
    expect(parseNotesDocument(raw).kind).toBe("unsupported");
    expect(isNotesDocumentEmpty(raw)).toBe(false);
    expect(notesDocumentPlainText(raw)).toBe("");
  });
  it.each(["{}", "[]", '{"type":"doc"}', '{"type":"walkthru-notes",'])
    ("never treats an unknown or malformed structured note as empty: %s", (raw) => {
      expect(isNotesDocumentEmpty(raw)).toBe(false);
      expect(notesDocumentPlainText(raw)).toBe("");
    });
  it("rejects extra properties, false counts, nested envelopes and oversized inputs", () => {
    expect(parseNotesDocument(JSON.stringify({ ...envelope(), source: "hidden" })).kind).toBe("invalid");
    expect(parseNotesDocument(JSON.stringify(envelope({ summary: { text: "", blockCount: -1, shapeCount: 0 } }))).kind).toBe("invalid");
    expect(parseNotesDocument(JSON.stringify(envelope({ legacyContent: JSON.stringify(envelope()) }))).kind).toBe("invalid");
    expect(parseNotesDocument("x".repeat(MAX_NOTES_DOCUMENT_CHARS + 1)).kind).toBe("invalid");
    expect(() => serializeNotesDocument(envelope({ summary: { text: "x".repeat(MAX_NOTES_SUMMARY_CHARS + 1), blockCount: 0, shapeCount: 0 } }))).toThrow();
  });
  it.each(["", "A", "AAA", "AAAA\n", "AAAA=", "A===", "AA-_", "AB==", "AAB="])
    ("rejects invalid/noncanonical base64 fixture %s", (update) => {
      expect(isCanonicalNotesUpdate(update)).toBe(false);
    });
  it("rejects updates over the binary budget", () => {
    expect(isCanonicalNotesUpdate("A".repeat(MAX_NOTES_UPDATE_CHARS + 4))).toBe(false);
  });
  it.each(["AA==", "AAA=", "AAAA"])("accepts canonical base64 %s", (update) => {
    expect(isCanonicalNotesUpdate(update)).toBe(true);
  });
});

describe("conservative content detection and semantic projection", () => {
  it("never trusts zero canvas summary counts to authorize deletion", () => {
    expect(isNotesDocumentEmpty(serializeNotesDocument(envelope({ summary: { text: "", blockCount: 0, shapeCount: 0 } })))).toBe(false);
  });
  it("recognizes blank ordinary text blocks", () => {
    expect(isNotesDocumentEmpty(tiptap([{ type: "paragraph", content: [{ type: "text", text: " " }, { type: "hardBreak" }] }]))).toBe(true);
    expect(isNotesDocumentEmpty(tiptap([{ type: "heading" }]))).toBe(true);
    expect(isNotesDocumentEmpty(tiptap([{ type: "taskItem", attrs: { checked: true } }]))).toBe(false);
  });
  it.each(["image", "drawing", "table", "youtube", "unknown"])("retains a %s-only note", (type) => {
    expect(isNotesDocumentEmpty(tiptap([{ type, attrs: { src: "/api/media/1" } }]))).toBe(false);
  });
  it("projects semantic text and table cells while withholding attrs and raw update bytes", () => {
    const raw = tiptap([
      { type: "paragraph", attrs: { secret: "hidden" }, content: [{ type: "text", text: "Title" }] },
      { type: "image", attrs: { src: "/api/private?token=secret" } },
      { type: "table", content: [{ type: "tableRow", content: [{ type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "Cell" }] }] }] }] },
    ]);
    expect(notesDocumentPlainText(raw)).toBe("Title\nCell");
    expect(notesDocumentPlainText(serializeNotesDocument(envelope()))).toBe("A note");
  });
  it("derives deterministic summaries including native flat table cell text", () => {
    const blocks = {
      z: { "prop:elements": { type: NOTES_NATIVE_BOX_TYPE, value: { e: { type: "shape", text: "Shape label" } } } },
      a: { "prop:title": "Page", "prop:cells.r:c.text": "Cell", "prop:cells.r:d.text": "", "prop:rows.r.order": "ignored" },
      b: { "prop:text": "Body", "prop:src": "not text" },
    };
    expect(notesBlockSnapshotSummary(blocks)).toEqual({ text: "Page\nCell\nBody\nShape label", blockCount: 3, shapeCount: 1 });
    expect(notesBlockSnapshotSummary(Object.fromEntries(Object.entries(blocks).reverse()))).toEqual(notesBlockSnapshotSummary(blocks));
  });
  it("unwraps only the exact native surface Boxed container and does not count its marker keys", () => {
    const container = { type: NOTES_NATIVE_BOX_TYPE, value: {} };
    expect(notesSurfaceElementsSnapshot(container)).toEqual({});
    expect(notesBlockSnapshotSummary({ surface: { "prop:elements": container } }).shapeCount).toBe(0);
    for (const value of [{}, { type: "other", value: {} }, { ...container, extra: true }, { type: NOTES_NATIVE_BOX_TYPE, value: [] }]) {
      expect(() => notesSurfaceElementsSnapshot(value)).toThrow();
    }
  });
  it("follows page/child order and native table order rather than randomized IDs", () => {
    expect(notesBlockSnapshotSummary({
      a: { "prop:text": "Second" },
      b: { "prop:text": "First" },
      n: { "sys:children": ["b", "a", "t"] },
      t: {
        "prop:cells.a:a.text": "Row two", "prop:cells.z:z.text": "First cell", "prop:cells.z:a.text": "Second cell",
        "prop:rows.z.order": "a0", "prop:rows.a.order": "a1", "prop:columns.z.order": "a0", "prop:columns.a.order": "a1",
      },
      z: { "sys:flavour": "affine:page", "sys:children": ["n"], "prop:title": "Title" },
    })).toEqual({ text: "Title\nFirst\nSecond\nFirst cell\nSecond cell\nRow two", blockCount: 5, shapeCount: 0 });
  });
  it("bounds projections without discarding the persisted original", () => {
    const raw = "x".repeat(MAX_NOTES_SUMMARY_CHARS + 1);
    expect(parseNotesDocument(raw)).toMatchObject({ kind: "legacy", content: raw });
    expect(notesDocumentPlainText(raw)).toHaveLength(MAX_NOTES_SUMMARY_CHARS);
    expect(notesBlockSnapshotSummary({ a: { "prop:text": raw }, b: { "prop:text": "second" } }).text).toHaveLength(MAX_NOTES_SUMMARY_CHARS);
  });
  it("handles wide malformed legacy trees without spread-argument overflow", () => {
    const raw = tiptap([{ type: "paragraph", content: Array.from({ length: 100_001 }, () => ({})) }]);
    expect(isNotesDocumentEmpty(raw)).toBe(false);
    expect(notesDocumentPlainText(raw)).toBe("");
  });
});
