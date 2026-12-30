import { describe, expect, it } from "vitest";
import { PDFDocument, degrees } from "pdf-lib";
import { assembleFloorExportAnnotations, type FloorExportAnnotationRecord } from "./assemble-floor-export";
import { bakeAnnotationsIntoPdf } from "./bake-annotations";
import type { PageRotation } from "./coordinate-space";
import { readAnnotationsFromBytes } from "./pdf-read-back.test-helper";

const floorId = "00000000-0000-4000-8000-000000000020";
const p = (xPct: number, yPct: number) => ({ xPct, yPct });
type Stroke = FloorExportAnnotationRecord["stroke"];

async function sent(shape: NonNullable<Stroke["shape"]>, points: Stroke["points"], more: Partial<Stroke> = {}, rotation: PageRotation = 0) {
  const doc = await PDFDocument.create();
  doc.addPage([1000, 500]).setRotation(degrees(rotation));
  const record: FloorExportAnnotationRecord = {
    id: "00000000-0000-4000-8000-000000000001", walkthroughId: "00000000-0000-4000-8000-000000000010",
    floorId, pageIndex: 0, kind: "pen", revision: 1,
    stroke: { points, geometry: { type: "centerline", segments: [points] }, color: "#ff0000", opacity: 1, widthPx: 2, shape, ...more },
  };
  const bytes = await bakeAnnotationsIntoPdf(await doc.save(), assembleFloorExportAnnotations([record], floorId));
  return (await readAnnotationsFromBytes(bytes as Uint8Array))[0]!;
}

const rect = [p(0.1, 0.2), p(0.5, 0.2), p(0.5, 0.6), p(0.1, 0.6), p(0.1, 0.2)];
const oval = (turn = 0) => Array.from({ length: 49 }, (_, i) => {
  const a = (i / 48) * Math.PI * 2;
  const x = 200 * Math.cos(a);
  const y = 80 * Math.sin(a);
  return p((500 + x * Math.cos(turn) - y * Math.sin(turn)) / 1000, (250 + x * Math.sin(turn) + y * Math.cos(turn)) / 500);
});

describe("a shape goes out as its own kind of PDF mark", () => {
  it("a rectangle is a Square whose inner box is the rectangle, on a turned page too", async () => {
    const mark = await sent({ kind: "rect" }, rect);
    expect(mark).toMatchObject({ subtype: "Square", hasNormalAppearance: true, inkList: null });
    const [left, top, right, bottom] = mark.rectDifferences!;
    const [x1, y1, x2, y2] = mark.rect!;
    [x1! + left!, y1! + bottom!, x2! - right!, y2! - top!].forEach((n, i) => expect(n).toBeCloseTo([100, 200, 500, 400][i]!, 3));
    expect((await sent({ kind: "rect" }, rect, {}, 90)).subtype).toBe("Square");
  });

  it("an oval is a Circle; a turned one has no PDF kind and stays ink", async () => {
    expect((await sent({ kind: "ellipse" }, oval())).subtype).toBe("Circle");
    expect((await sent({ kind: "ellipse" }, oval(0.5))).subtype).toBe("Ink");
  });

  it("an arrow, a polyline and a polygon keep their points", async () => {
    expect(await sent({ kind: "arrow", arrowheadStyle: "solidTriangle" }, [p(0.1, 0.5), p(0.6, 0.5)]))
      .toMatchObject({ subtype: "Line", line: [100, 250, 600, 250], lineEndings: ["None", "ClosedArrow"], interiorColor: [1, 0, 0] });
    expect(await sent({ kind: "polyline" }, [p(0.1, 0.5), p(0.3, 0.2), p(0.6, 0.5)]))
      .toMatchObject({ subtype: "PolyLine", vertices: [100, 250, 300, 400, 600, 250] });
    expect(await sent({ kind: "polygon" }, [p(0.1, 0.5), p(0.3, 0.2), p(0.6, 0.5), p(0.1, 0.5)]))
      .toMatchObject({ subtype: "Polygon", vertices: [100, 250, 300, 400, 600, 250] });
  });

  it("a shape with a piece rubbed out stays ink, or another app would close it", async () => {
    expect((await sent({ kind: "rect" }, rect.slice(0, 4))).subtype).toBe("Ink");
    const parts = [rect.slice(0, 2), rect.slice(2, 4)];
    expect((await sent({ kind: "rect" }, rect, { geometry: { type: "centerline", segments: parts } })).subtype).toBe("Ink");
  });
});
