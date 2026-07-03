import { describe, expect, it } from "vitest";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { mapSourceAnnotation, mapSourceAnnotations } from "./annotation-mapping";

function stroke(partial: Partial<AnnotationStroke>): AnnotationStroke {
  return {
    points: [
      { xPct: 0, yPct: 0 },
      { xPct: 1, yPct: 1 },
    ],
    color: "#000000",
    opacity: 1,
    widthPx: 2,
    ...partial,
  };
}

describe("mapSourceAnnotation", () => {
  it("maps a freehand pen stroke to ink", () => {
    const mapped = mapSourceAnnotation({
      id: "a",
      kind: "pen",
      stroke: stroke({}),
    });
    expect(mapped?.type).toBe("ink");
    if (mapped?.type === "ink") {
      expect(mapped.paths).toHaveLength(1);
      expect(mapped.paths[0]).toHaveLength(2);
    }
  });

  it("maps a highlighter stroke to ink (translucent), preserving opacity", () => {
    const mapped = mapSourceAnnotation({
      id: "h",
      kind: "highlighter",
      stroke: stroke({ opacity: 0.4, color: "#fde047" }),
    });
    expect(mapped?.type).toBe("ink");
    if (mapped?.type === "ink") expect(mapped.opacity).toBe(0.4);
  });

  it("maps a rect shape marker to a square bounding its anchors", () => {
    const mapped = mapSourceAnnotation({
      id: "r",
      kind: "pen",
      stroke: stroke({
        points: [
          { xPct: 0.2, yPct: 0.3 },
          { xPct: 0.6, yPct: 0.3 },
          { xPct: 0.6, yPct: 0.7 },
          { xPct: 0.2, yPct: 0.7 },
        ],
        shape: { kind: "rect" },
      }),
    });
    expect(mapped?.type).toBe("square");
    if (mapped?.type === "square") {
      expect(mapped.leftPct).toBeCloseTo(0.2);
      expect(mapped.widthPct).toBeCloseTo(0.4);
      expect(mapped.heightPct).toBeCloseTo(0.4);
    }
  });

  it("maps an ellipse shape marker to a circle", () => {
    const mapped = mapSourceAnnotation({
      id: "e",
      kind: "pen",
      stroke: stroke({
        points: [
          { xPct: 0.1, yPct: 0.1 },
          { xPct: 0.5, yPct: 0.1 },
          { xPct: 0.5, yPct: 0.4 },
          { xPct: 0.1, yPct: 0.4 },
        ],
        shape: { kind: "ellipse" },
      }),
    });
    expect(mapped?.type).toBe("circle");
  });

  it("maps a line shape marker to a non-arrow line", () => {
    const mapped = mapSourceAnnotation({
      id: "l",
      kind: "pen",
      stroke: stroke({
        points: [
          { xPct: 0.1, yPct: 0.1 },
          { xPct: 0.9, yPct: 0.9 },
        ],
        shape: { kind: "line" },
      }),
    });
    expect(mapped?.type).toBe("line");
    if (mapped?.type === "line") expect(mapped.arrow).toBe(false);
  });

  it("maps an arrow shape marker to an arrow line", () => {
    const mapped = mapSourceAnnotation({
      id: "ar",
      kind: "pen",
      stroke: stroke({
        points: [
          { xPct: 0.1, yPct: 0.1 },
          { xPct: 0.9, yPct: 0.9 },
        ],
        shape: { kind: "arrow" },
      }),
    });
    expect(mapped?.type).toBe("line");
    if (mapped?.type === "line") expect(mapped.arrow).toBe(true);
  });

  it("maps a post-erase outline to a filled polygon (outer ring)", () => {
    const mapped = mapSourceAnnotation({
      id: "o",
      kind: "pen",
      stroke: stroke({
        outline: {
          rings: [
            [
              { xPct: 0, yPct: 0 },
              { xPct: 0.5, yPct: 0 },
              { xPct: 0.5, yPct: 0.5 },
            ],
          ],
        },
      }),
    });
    expect(mapped?.type).toBe("polygon");
    if (mapped?.type === "polygon") {
      expect(mapped.fill).toBe("#000000");
      expect(mapped.rings[0]).toHaveLength(3);
    }
  });

  it("drops a single-point freehand stroke (no line to draw)", () => {
    const mapped = mapSourceAnnotation({
      id: "p",
      kind: "pen",
      stroke: stroke({ points: [{ xPct: 0.5, yPct: 0.5 }] }),
    });
    expect(mapped).toBeNull();
  });

  it("filters out unmappable entries in a batch", () => {
    const mapped = mapSourceAnnotations([
      { id: "ok", kind: "pen", stroke: stroke({}) },
      { id: "bad", kind: "pen", stroke: stroke({ points: [] }) },
    ]);
    expect(mapped).toHaveLength(1);
    expect(mapped[0].id).toBe("ok");
  });
});
