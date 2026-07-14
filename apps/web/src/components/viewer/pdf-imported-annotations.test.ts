import { describe, expect, it } from "vitest";
import {
  annotationColor,
  annotationText,
  mapPdfAnnotation,
  type PdfAnnotationViewportSource,
  type RawPdfAnnotation,
} from "./pdf-imported-annotations";

function source(): PdfAnnotationViewportSource {
  return {
    getViewport: ({ scale }) => ({
      convertToViewportRectangle: ([x1, y1, x2, y2]) => [
        x1 * scale,
        y1 * scale,
        x2 * scale,
        y2 * scale,
      ],
      convertToViewportPoint: (x, y) => [x * scale, y * scale],
    }),
  };
}

describe("PDF imported annotation mapping", () => {
  it("uses annotation text fallbacks in priority order", () => {
    expect(annotationText({ contentsObj: { str: "Contents" }, subtype: "Text" })).toBe(
      "Contents",
    );
    expect(annotationText({ titleObj: { str: "Title" }, subtype: "Text" })).toBe(
      "Title",
    );
    expect(annotationText({ contents: "Raw contents", subtype: "Text" })).toBe(
      "Raw contents",
    );
    expect(annotationText({ subtype: "Stamp" })).toBe("Stamp");
    expect(annotationText({})).toBe("PDF annotation");
  });

  it("clamps annotation colors to valid RGB values", () => {
    expect(annotationColor({ color: [-20, 10.4, 300] })).toBe("rgb(0, 10, 255)");
    expect(annotationColor({ color: [1, 2] })).toBeUndefined();
  });

  it("returns null for missing or invalid rectangles", () => {
    expect(mapPdfAnnotation({}, 0, source(), "page-1", 2)).toBeNull();
    expect(
      mapPdfAnnotation({ rect: [1, 2, 3] }, 0, source(), "page-1", 2),
    ).toBeNull();
    expect(
      mapPdfAnnotation({ rect: [1, 1, 1, 4] }, 0, source(), "page-1", 2),
    ).toBeNull();
    expect(
      mapPdfAnnotation(
        { rect: [0, 0, Number.NaN, 4] },
        0,
        source(),
        "page-1",
        2,
      ),
    ).toBeNull();
    expect(
      mapPdfAnnotation(
        { rect: [0, 0, 4, 4] },
        0,
        {
          getViewport: () => ({
            convertToViewportRectangle: () => [0, 0, Infinity, 4],
          }),
        },
        "page-1",
        2,
      ),
    ).toBeNull();
  });

  it("maps viewport rectangles and metadata", () => {
    const annotation: RawPdfAnnotation = {
      rect: [30, 10, 10, 40],
      subtype: "FreeText",
      contentsObj: { str: "Panel note" },
      titleObj: { str: "Inspector" },
      color: [255, 128, 0],
      borderStyle: { width: 2 },
      annotationFlags: 4,
      hasAppearance: true,
      modificationDate: "D:20260529120000Z",
    };

    expect(mapPdfAnnotation(annotation, 3, source(), "floor-1:0", 2)).toEqual({
      id: "floor-1:0:pdf-annotation:3",
      subtype: "FreeText",
      label: "Panel note",
      contents: "Panel note",
      left: 20,
      top: 20,
      width: 40,
      height: 60,
      rotation: 0,
      sourceBox: { left: 20, top: 20, width: 40, height: 60 },
      editRevision: 0,
      inkPaths: undefined,
      geometryPaths: undefined,
      originalRect: [30, 10, 10, 40],
      metadata: {
        title: "Inspector",
        color: "rgb(255, 128, 0)",
        borderWidth: 2,
        annotationFlags: 4,
        hasAppearance: true,
        modificationDate: "D:20260529120000Z",
      },
    });
  });

  it("maps ink paths from object and tuple points", () => {
    const mapped = mapPdfAnnotation(
      {
        id: "ink-1",
        rect: [0, 0, 10, 10],
        subtype: "Ink",
        inkLists: [
          [{ x: 1, y: 2 }, [3, 4]],
          [[5, 6]],
        ],
      },
      0,
      source(),
      "floor-1:0",
      2,
    );

    expect(mapped?.inkPaths).toEqual([
      [
        { x: 2, y: 4 },
        { x: 6, y: 8 },
      ],
    ]);
    expect(mapped?.geometryPaths).toEqual(mapped?.inkPaths);
  });

  it("drops non-finite object ink points at the PDF boundary", () => {
    const mapped = mapPdfAnnotation(
      {
        id: "ink-finite",
        rect: [0, 0, 10, 10],
        subtype: "Ink",
        inkLists: [
          [
            { x: 1, y: 2 },
            { x: Number.NaN, y: 3 },
            [4, 5],
          ],
        ],
      },
      0,
      source(),
      "floor-1:0",
      2,
    );

    expect(mapped?.inkPaths).toEqual([
      [
        { x: 2, y: 4 },
        { x: 8, y: 10 },
      ],
    ]);
  });

  it("drops malformed viewport points before they enter annotation geometry", () => {
    const mapped = mapPdfAnnotation(
      {
        id: "ink-viewport-boundary",
        rect: [0, 0, 10, 10],
        subtype: "Ink",
        inkLists: [[{ x: 1, y: 2 }, { x: 4, y: 5 }]],
      },
      0,
      {
        getViewport: () => ({
          convertToViewportRectangle: (rect) => rect,
          convertToViewportPoint: (x, y) => (x === 1 ? [] : [x, y]),
        }),
      },
      "floor-1:0",
      1,
    );

    expect(mapped?.inkPaths).toBeUndefined();
  });

  it("maps ink paths from PDF.js numeric point lists", () => {
    const mapped = mapPdfAnnotation(
      {
        id: "ink-2",
        rect: [0, 0, 10, 10],
        subtype: "Ink",
        inkLists: [{ 0: 1, 1: 2, 2: 3, 3: 4 }],
      },
      0,
      source(),
      "floor-1:0",
      2,
    );

    expect(mapped?.inkPaths).toEqual([
      [
        { x: 2, y: 4 },
        { x: 6, y: 8 },
      ],
    ]);
    expect(mapped?.geometryPaths).toEqual(mapped?.inkPaths);
  });

  it("maps PDF polyline and polygon vertices as geometry paths", () => {
    const polyline = mapPdfAnnotation(
      {
        id: "line-1",
        rect: [0, 0, 10, 10],
        subtype: "PolyLine",
        vertices: { 0: 1, 1: 2, 2: 3, 3: 4 },
      },
      0,
      source(),
      "floor-1:0",
      2,
    );
    expect(polyline?.geometryPaths).toEqual([
      [
        { x: 2, y: 4 },
        { x: 6, y: 8 },
      ],
    ]);

    const polygon = mapPdfAnnotation(
      {
        id: "polygon-1",
        rect: [0, 0, 10, 10],
        subtype: "Polygon",
        vertices: [1, 1, 3, 1, 3, 3],
      },
      0,
      source(),
      "floor-1:0",
      2,
    );
    expect(polygon?.geometryPaths).toEqual([
      [
        { x: 2, y: 2 },
        { x: 6, y: 2 },
        { x: 6, y: 6 },
        { x: 2, y: 2 },
      ],
    ]);
  });
});
