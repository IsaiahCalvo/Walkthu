import { describe, expect, it } from "vitest";
import type { PaintedPath, XY } from "./appearance-paths";
import { importedMarkShape, importedPathKind, keepsDrawing, NO_ENDS, readImportedMark, stretchedMark } from "./imported-mark-shape";

const at = (...values: number[]): XY[] =>
  Array.from({ length: values.length / 2 }, (_, i) => ({ x: values[i * 2]!, y: values[i * 2 + 1]! }));
const stroke = (points: XY[], more: Partial<PaintedPath> = {}): PaintedPath => ({
  runs: [{ points, closed: false, curves: 0 }], stroke: true, fill: false, width: 2, strokeColor: "#ff0000",
  fillColor: "#000000", strokeOpacity: 1, fillOpacity: 1, dash: [], ...more,
});

describe("reading a PDF's own pen marks and lines", () => {
  it("knows which marks have a path", () => {
    expect(["Ink", "Line", "PolyLine", "Polygon", "Highlight", "Underline", "StrikeOut", "Squiggly"].map(importedPathKind))
      .toEqual(["ink", "line", "polyline", "polygon", "markup", "markup", "markup", "markup"]);
    expect(["Square", "FreeText", "Stamp", "Text"].map(importedPathKind)).toEqual([null, null, null, null]);
  });

  it.each([
    [[0, 0, 100, 50]], [[100, 50, 0, 0]], [[0, 50, 100, 0]], [[100, 0, 0, 50]],
  ])("finds which way a line runs from its picture: %j", (ends) => {
    // PDF.js gives only the box's corners, in one fixed order.
    const reading = readImportedMark("line", [stroke(at(...ends))], { corners: [{ x: 0, y: 0 }, { x: 100, y: 50 }] });
    expect(reading?.paths).toEqual([at(...ends)]);
  });

  it("turns the line round when the head sits at its other end", () => {
    const drawnBackwards = [stroke(at(0, 0, 100, 50)), stroke(at(10, 0, 0, 0, 4, 9))];
    const reading = readImportedMark("line", drawnBackwards, {
      corners: [{ x: 0, y: 0 }, { x: 100, y: 50 }], endings: ["None", "OpenArrow"],
    });
    expect(reading?.paths).toEqual([at(100, 50, 0, 0)]);
    expect(reading?.ends).toEqual({ start: "none", end: "vShape" });
  });

  it("reads a pen that presses harder as a filled shape in one colour", () => {
    const reading = readImportedMark("ink", [stroke(at(0, 0, 10, 0, 5, 8), { stroke: false, fill: true, fillColor: "#0000ff" })], {});
    expect(reading).toMatchObject({ color: "#0000ff", drawn: { parts: [{ fill: true, stroke: false }] } });
    expect(reading?.paths).toBeUndefined();
  });

  it("keeps the maker's picture through a colour, and draws afresh for a new width or end", () => {
    const { drawn } = readImportedMark("polyline", [stroke(at(0, 0, 50, 0)), stroke(at(45, -4, 50, 0, 45, 4))], {
      endings: ["None", "OpenArrow"],
    })!;
    const ends = { start: "none", end: "vShape" } as const;
    expect(keepsDrawing(drawn, { widthPt: 2, lineStyle: "solid", ends })).toBe(true);
    expect(keepsDrawing(drawn, { widthPt: 3, lineStyle: "solid", ends })).toBe(false);
    expect(keepsDrawing(drawn, { widthPt: 2, lineStyle: "dashed", ends })).toBe(false);
    expect(keepsDrawing(drawn, { widthPt: 2, lineStyle: "solid", ends: NO_ENDS })).toBe(false);
  });

  it("stretches the path, and never the heads", () => {
    const geometryPaths = [at(0, 0, 50, 10)];
    const drawn = { parts: [], widthPt: 2, lineStyle: "solid" as const, ends: NO_ENDS };
    const size = { width: 100, height: 10, sourceBox: { width: 50, height: 10 }, geometryPaths, drawn };
    expect(stretchedMark({ subtype: "Line", ...size })).toEqual({ kind: "line", paths: [at(0, 0, 100, 10)], drawn: undefined });
    expect(stretchedMark({ subtype: "Ink", ...size }).drawn).toBeDefined();
  });

  it("draws open heads as lines and filled heads as fills", () => {
    const shape = (end: "vShape" | "solidTriangle") => importedMarkShape({
      kind: "line", paths: [at(0, 0, 100, 0)], width: 2, lineStyle: "solid", ends: { start: "none", end }, unitScale: 1,
    });
    expect(shape("vShape")).toMatchObject({ solid: [], heads: expect.arrayContaining([["M", expect.any(Number), expect.any(Number)]]) });
    expect(shape("solidTriangle").heads).toEqual([]);
    expect(shape("solidTriangle").solid.length).toBeGreaterThan(2);
  });
});
