import { describe, expect, it } from "vitest";
import { validImportedPdfAnnotationStyle } from "./imported-pdf-annotation-style";
import { isMarkNote, isMarkSubject, withMarkWords } from "./mark-words";
import { hatchLinesInside } from "./markup-geometry/hatch";

describe("a mark's Subject and Note", () => {
  it("cleans what is typed and hands back the same mark when nothing changes", () => {
    const mark = { color: "#000000", subject: "Door" };
    expect(withMarkWords(mark, { subject: " Door " })).toBe(mark);
    expect(withMarkWords(mark, { note: "Check" })).toEqual({ ...mark, note: "Check" });
    expect(withMarkWords(mark, { subject: "" })).toEqual({ color: "#000000" });
  });

  it("refuses what the database refuses", () => {
    expect([isMarkSubject(""), isMarkSubject("a\0"), isMarkSubject(3), isMarkNote("")]).toEqual([false, false, false, false]);
    expect(isMarkSubject("Fire door")).toBe(true);
    expect(isMarkNote("Two\nlines")).toBe(true);
    expect(validImportedPdfAnnotationStyle({ subject: "Fire door", note: "x", hatch: "grid" })).toBe(true);
    expect(validImportedPdfAnnotationStyle({ subject: "" })).toBe(false);
    expect(validImportedPdfAnnotationStyle({ hatch: "dots" })).toBe(false);
  });
});

describe("a fill pattern inside an outline in points", () => {
  const ring = [{ x: 0, y: 0 }, { x: 60, y: 0 }, { x: 60, y: 40 }, { x: 0, y: 40 }];
  it("stays inside it, and keeps its slant to the page when the mark is turned", () => {
    const flat = hatchLinesInside(ring, "horizontal");
    expect(flat.length).toBeGreaterThan(1);
    for (const [a, b] of flat) {
      expect(a.y).toBeCloseTo(b.y, 2);
      for (const { x, y } of [a, b]) expect(x > -0.01 && x < 60.01 && y > -0.01 && y < 40.01).toBe(true);
    }
    // Turned a quarter, level on the page is upright in the mark's own box.
    for (const [a, b] of hatchLinesInside(ring, "horizontal", 90)) expect(a.x).toBeCloseTo(b.x, 2);
    expect(hatchLinesInside(ring, "none")).toEqual([]);
  });
});
