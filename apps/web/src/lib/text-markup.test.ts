import { describe, expect, it } from "vitest";
import { TEXT_MARKUP_MAX_QUADS, mergeLineRects, normalizeTextMarkup, quadFromRect, solidHighlightGroups, textMarkupDrawing } from "./text-markup";

describe("text markup", () => {
  it("accepts a highlight the database accepts and copies it", () => {
    const value = { kind: "highlight", text: "Room 201", quads: [quadFromRect({ left: 0.1, top: 0.1, right: 0.3, bottom: 0.12 })] };
    const result = normalizeTextMarkup(value);
    expect(result).toEqual(value);
    expect(result!.quads[0]).not.toBe(value.quads[0]);
  });

  it("accepts underlines and strikeouts", () => {
    const quad = quadFromRect({ left: 0.1, top: 0.1, right: 0.3, bottom: 0.12 });
    expect(normalizeTextMarkup({ kind: "underline", text: "A", quads: [quad] })?.kind).toBe("underline");
    expect(normalizeTextMarkup({ kind: "strikeout", text: "A", quads: [quad] })?.kind).toBe("strikeout");
    expect(normalizeTextMarkup({ kind: "squiggly", text: "A", quads: [quad] })?.kind).toBe("squiggly");
  });

  it("draws each mark by Survey's rules, whatever the size of the words", () => {
    const box = { left: 0, top: 20, width: 100, height: 40 };
    // `unit` is one point in the boxes' units: the line stays 1.2 pt wide.
    for (const kind of ["underline", "strikeout", "squiggly"] as const) {
      const drawn = textMarkupDrawing(kind, [box], 2);
      expect(drawn.lineWidth).toBeCloseTo(2.4);
      expect(drawn.closed).toBe(false);
      expect(drawn.runs).toHaveLength(1);
      expect(drawn.runs[0]!.at(-1)!.x).toBeCloseTo(100);
    }
    const middle = textMarkupDrawing("strikeout", [box], 2).runs[0]![0]!.y;
    expect(middle).toBeGreaterThan(20);
    expect(middle).toBeLessThan(textMarkupDrawing("underline", [box], 2).runs[0]![0]!.y);
    expect(textMarkupDrawing("highlight", [box, { ...box, top: 80 }], 2)).toMatchObject({ lineWidth: null, closed: true });
  });

  it("lays the Solid highlights of one paint together, and leaves the others alone", () => {
    const quad = (left: number) => quadFromRect({ left, top: 0.1, right: left + 0.1, bottom: 0.12 });
    const mark = (color: string, left: number, overlapMode?: "uniform") => ({
      color,
      opacity: 0.4,
      textMarkup: { kind: "highlight" as const, text: "a", quads: [quad(left)], ...(overlapMode ? { overlapMode } : {}) },
    });
    const groups = solidHighlightGroups([mark("#F5C229", 0.1, "uniform"), mark("#f5c229", 0.15, "uniform"), mark("#f5c229", 0.3), mark("#3d63dc", 0.1, "uniform")]);
    expect(groups.map(({ quads }) => quads.length)).toEqual([2, 1]);
  });

  it("keeps Solid on a highlight only", () => {
    const quads = [quadFromRect({ left: 0.1, top: 0.1, right: 0.3, bottom: 0.12 })];
    expect(normalizeTextMarkup({ kind: "highlight", text: "a", quads, overlapMode: "uniform" })).toMatchObject({ overlapMode: "uniform" });
    expect(normalizeTextMarkup({ kind: "underline", text: "a", quads, overlapMode: "uniform" })).toBeNull();
    expect(normalizeTextMarkup({ kind: "highlight", text: "a", quads, overlapMode: "layered" })).toBeNull();
  });

  it("refuses shapes the database refuses", () => {
    const quad = quadFromRect({ left: 0.1, top: 0.1, right: 0.3, bottom: 0.12 });
    expect(normalizeTextMarkup({ kind: "redact", text: "", quads: [quad] })).toMatchObject({ kind: "redact" });
    expect(normalizeTextMarkup({ kind: "link", text: "", quads: [quad] })).toBeNull();
    expect(normalizeTextMarkup({ kind: "highlight", text: "", quads: [] })).toBeNull();
    expect(normalizeTextMarkup({ kind: "highlight", text: "", quads: [[quad[1], quad[0], quad[3], quad[2]]] })).toBeNull();
    expect(normalizeTextMarkup({ kind: "highlight", text: "", quads: [quad], extra: 1 })).toBeNull();
    expect(normalizeTextMarkup({ kind: "highlight", text: "", quads: [quadFromRect({ left: 0.1, top: 0.1, right: 1.2, bottom: 0.2 })] })).toBeNull();
  });

  it("joins boxes on one line and keeps separate lines apart", () => {
    const lines = mergeLineRects([
      { left: 0.1, top: 0.1, right: 0.2, bottom: 0.12 },
      { left: 0.21, top: 0.1005, right: 0.3, bottom: 0.1205 },
      { left: 0.1, top: 0.13, right: 0.25, bottom: 0.15 },
    ]);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatchObject({ left: 0.1, right: 0.3 });
  });

  it("never goes over the quad limit", () => {
    const rects = Array.from({ length: 50 }, (_, i) => ({ left: 0.1, top: i * 0.019, right: 0.5, bottom: i * 0.019 + 0.01 }));
    expect(mergeLineRects(rects).length).toBe(TEXT_MARKUP_MAX_QUADS);
  });
});
