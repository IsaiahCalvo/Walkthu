import { describe, expect, it } from "vitest";
import { TEXT_MARKUP_MAX_QUADS, boxTurnOf, mergeLineRects, normalizeTextMarkup, quadFromRect, solidHighlightGroups, textHighlightStroke, textMarkupDrawing, turnRect, turnToward } from "./text-markup";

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

  it("keeps two lines that run up the page apart, and joins the words of each (KAL-1030)", () => {
    const words = [
      { left: 0.1, top: 0.5, right: 0.12, bottom: 0.7 },
      { left: 0.1, top: 0.28, right: 0.12, bottom: 0.49 },
      { left: 0.13, top: 0.3, right: 0.15, bottom: 0.7 },
    ];
    const lines = mergeLineRects(words, 270);
    expect(lines).toHaveLength(2);
    expect(lines[0]!.top).toBeCloseTo(0.28);
    expect(lines[0]!.bottom).toBeCloseTo(0.7);
    expect(lines[1]!.left).toBeCloseTo(0.13);
  });

  it("draws the line under the words, whichever way they read (KAL-1030)", () => {
    const box = [{ left: 100, top: 200, width: 20, height: 300 }];
    const line = (turn: 0 | 90 | 180 | 270) => textMarkupDrawing("underline", box, 1, turn).runs[0]!;
    // Level: along the bottom. Up the page (270), under the words is the right side; down it (90), the left.
    expect(line(0).every(({ y }) => y > 495)).toBe(true);
    expect(line(270).every(({ x }) => x > 115 && x <= 120)).toBe(true);
    expect(Math.abs(line(270)[0]!.y - line(270)[1]!.y)).toBeCloseTo(300);
    expect(line(90).every(({ x }) => x >= 100 && x < 105)).toBe(true);
    expect(line(180).every(({ y }) => y >= 200 && y < 205)).toBe(true);
    // The line through the words runs along their middle.
    expect(textMarkupDrawing("strikeout", box, 1, 270).runs[0]!.every(({ x }) => Math.abs(x - 110) < 1e-6)).toBe(true);
  });

  it("saves which way sideways words read, and leaves their box upright (KAL-1030)", () => {
    const rect = { left: 0.1, top: 0.2, right: 0.12, bottom: 0.6 };
    const mark = textHighlightStroke({ text: "STAIR 2", rects: [rect], turn: 270 }, "#0000ff", "underline");
    expect(mark.rotationDeg).toBe(270);
    expect(mark.textMarkup.quads).toEqual([quadFromRect(rect)]);
    expect(boxTurnOf(mark)).toBe(0);
    expect(boxTurnOf({ rotationDeg: 270 })).toBe(270);
    expect(textHighlightStroke({ text: "A", rects: [rect] }, "#0000ff", "underline")).not.toHaveProperty("rotationDeg");
    expect([turnToward(5, 1), turnToward(1, 5), turnToward(-5, 1), turnToward(1, -5)]).toEqual([0, 90, 180, 270]);
    const back = turnRect(turnRect(rect, 90), 270);
    expect(back.left).toBeCloseTo(rect.left, 9);
    expect(back.bottom).toBeCloseTo(rect.bottom, 9);
  });

  it("never goes over the quad limit", () => {
    const rects = Array.from({ length: 50 }, (_, i) => ({ left: 0.1, top: i * 0.019, right: 0.5, bottom: i * 0.019 + 0.01 }));
    expect(mergeLineRects(rects).length).toBe(TEXT_MARKUP_MAX_QUADS);
  });
});
