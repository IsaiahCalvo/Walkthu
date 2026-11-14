import { describe, expect, it } from "vitest";
import { TEXT_MARKUP_MAX_QUADS, mergeLineRects, normalizeTextMarkup, quadFromRect, squigglyPoints } from "./text-markup";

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

  it("draws a squiggly wave along the line", () => {
    const points = squigglyPoints({ x: 0, y: 10 }, { x: 10, y: 10 }, { x: 0, y: 2 }, 2.5);
    expect(points).toHaveLength(5);
    expect(points[0]).toEqual({ x: 0, y: 9 });
    expect(points[1]).toEqual({ x: 2.5, y: 11 });
    expect(points.at(-1)!.x).toBe(10);
  });

  it("refuses shapes the database refuses", () => {
    const quad = quadFromRect({ left: 0.1, top: 0.1, right: 0.3, bottom: 0.12 });
    expect(normalizeTextMarkup({ kind: "redact", text: "", quads: [quad] })).toBeNull();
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
