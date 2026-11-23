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
