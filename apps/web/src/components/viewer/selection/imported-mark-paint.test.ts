import { describe, expect, it } from "vitest";
import { mapPdfAnnotation } from "../pdf-imported-annotations";
import { readOriginalBoxPaint } from "../pdf-imported-shape-source-paint";
import {
  hasImportedPaint,
  importedPaintPaths,
  importedQuickBarMark,
  patchImportedPaint,
  resolveImportedPaint,
} from "./imported-mark-paint";

const source = mapPdfAnnotation(
  {
    id: "8R",
    subtype: "Square",
    rect: [0, 0, 100, 80],
    color: [0, 0, 255],
    borderStyle: { width: 2 },
  },
  0,
  {
    getViewport: () => ({
      convertToViewportRectangle: (rect: number[]) => rect,
    }),
  },
  "page",
  1,
)!;

describe("paint on imported squares and circles", () => {
  it("keeps the PDF's original fill and separate opacities through a border edit", () => {
    const paint = readOriginalBoxPaint(
      {
        fnArray: [80, 58, 9, 81],
        argsArray: [
          [],
          ["#ee0000"],
          [
            [
              ["CA", 0.2],
              ["ca", 0.6],
            ],
          ],
          [],
        ],
      },
      0,
      3,
      [0, 255, 0, 153],
    );
    expect(importedQuickBarMark(source, paint)).toMatchObject({
      fillable: true,
      fillColor: "#00ff00",
      fillOpacity: 0.6,
      color: "#ee0000",
      opacity: 0.2,
    });
    expect(patchImportedPaint(source, paint, { color: "#ee0000" })).toBe(
      source,
    );
    const styled = patchImportedPaint(source, paint, { widthPx: 8 });
    expect(styled.style).toMatchObject({ ...paint, widthPx: 8 });
    expect(
      importedPaintPaths(styled, resolveImportedPaint(styled)).outline,
    ).toBe("M 3,3 H 97 V 77 H 3 Z");
    expect(
      patchImportedPaint(styled, paint, { fillColor: "none" }).style,
    ).toMatchObject({ fillColor: "none", fillOpacity: 0.6 });
    expect(hasImportedPaint({ locked: true })).toBe(false);
    expect(hasImportedPaint({})).toBe(false);
  });
  it("reads an exported cloud through PDF.js marked content and keeps its curved hit outline", () => {
    const paint = readOriginalBoxPaint(
      {
        fnArray: [80, 69, 6, 81],
        argsArray: [[], [{ name: "WalkthruCloud" }], [[], 0], []],
      },
      0,
      3,
      [0, 0, 0, 0],
    );
    const circle = {
      ...source,
      subtype: "Circle",
      style: { ...paint, fillColor: "#ff8" },
    };
    expect(paint).toEqual({ lineStyle: "cloud", fillColor: "none" });
    const paths = importedPaintPaths(circle, resolveImportedPaint(circle));
    expect(paths.outline).toContain("C");
    expect(paths.hitPaths.flat().length).toBeGreaterThan(48);
  });
});

describe("paint on marks over words", () => {
  const words = (subtype: string, opacity?: number) => ({
    ...source,
    subtype,
    metadata: { ...source.metadata, ...(opacity === undefined ? {} : { opacity }) },
    drawn: { parts: [], widthPt: 1, lineStyle: "solid" as const, ends: { start: "none" as const, end: "none" as const } },
  });

  it("takes a colour and nothing else, from the same discs as every mark", () => {
    const mark = importedQuickBarMark(words("Underline"), { color: "#ff0000", opacity: 1 });
    expect(mark).toMatchObject({ colourOnly: true, tool: "pen", fillable: false, lineStyles: [] });
    const underline = words("Underline");
    expect(patchImportedPaint(underline, { color: "#ff0000" }, { widthPx: 9, lineStyle: "dashed" })).toBe(underline);
  });

  it("gives a highlight the strength its file states when the picture is solid", () => {
    expect(resolveImportedPaint(words("Highlight", 0.5), { opacity: 1 }).opacity).toBe(0.5);
    expect(resolveImportedPaint(words("Highlight", 0.5), { opacity: 0.3 }).opacity).toBe(0.3);
    expect(resolveImportedPaint(words("Underline", 0.5), { opacity: 1 }).opacity).toBe(1);
  });
});
