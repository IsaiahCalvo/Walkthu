import { describe, expect, it } from "vitest";
import type { PdfImportedAnnotation } from "../pdf-imported-annotations";
import { editedImportedMark, importedMarkFacts, pdfDateToIso } from "./imported-mark-facts";

const page = { width: 600, height: 400 };
const square = (extra: Partial<PdfImportedAnnotation> = {}): PdfImportedAnnotation => ({
  id: "8R", subtype: "Square", label: "Rectangle", contents: "", left: 60, top: 100, width: 120, height: 40, rotation: 0,
  originalRect: [0, 0, 0, 0], metadata: { title: "Dana", creationDate: "D:20261224093000-05'00'" }, ...extra,
}) as unknown as PdfImportedAnnotation;
const paint = { color: "#ff0000", widthPx: 0 };
const facts = (mark: PdfImportedAnnotation) => importedMarkFacts(mark, paint, page, true);

describe("one of the PDF's own marks in the Properties panel", () => {
  it("reads a PDF's date with its time zone", () => {
    expect(pdfDateToIso("D:20261224093000-05'00'")).toBe("2026-12-24T14:30:00.000Z");
    expect(pdfDateToIso("D:2026")).toBe("2026-01-01T00:00:00.000Z");
    expect(pdfDateToIso("yesterday")).toBeNull();
    expect(pdfDateToIso(undefined)).toBeNull();
  });

  it("reads who made it, when, its place and what can be typed", () => {
    expect(facts(square())).toMatchObject({
      kind: "Rectangle", author: "Dana", created: "2026-12-24T14:30:00.000Z", turn: 0, sizable: true, turnable: true,
    });
    expect(facts(square({ style: { locked: true } }))).toMatchObject({ locked: true, movable: false, sizable: false });
  });

  it("keeps its corner when its size is typed, and stays as it is when that runs off the page", () => {
    const wide = editedImportedMark(square(), { kind: "size", field: "w", value: 0.4 }, paint, page);
    expect(facts(wide).width).toBeCloseTo(0.4);
    expect(facts(wide).box.left).toBeCloseTo(facts(square()).box.left);
    const mark = square();
    expect(editedImportedMark(mark, { kind: "size", field: "w", value: 0.95 }, paint, page)).toBe(mark);
  });

  it("keeps its words on its saved style and drops blank ones", () => {
    const named = editedImportedMark(square(), { kind: "words", words: { subject: " Fire  door ", note: "Two\nlines" } }, paint, page);
    expect(named.style).toEqual({ subject: "Fire door", note: "Two\nlines" });
    expect(editedImportedMark(named, { kind: "words", words: { subject: "", note: "" } }, paint, page).style).toEqual({});
    const plain = square();
    expect(editedImportedMark(plain, { kind: "words", words: { subject: "" } }, paint, page)).toBe(plain);
  });
});
