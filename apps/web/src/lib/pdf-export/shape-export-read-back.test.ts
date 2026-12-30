import { describe, expect, it } from "vitest";
import { PDFDocument, degrees } from "pdf-lib";
import { assembleFloorExportAnnotations, type FloorExportAnnotationRecord } from "./assemble-floor-export";
import { bakeAnnotationsIntoPdf, type BakeResult } from "./bake-annotations";
import { pctPointToPdfPoint, type PageRotation } from "./coordinate-space";
import { readAnnotationsFromBytes } from "./pdf-read-back.test-helper";

const walkthroughId = "00000000-0000-4000-8000-000000000010";
const floorId = "00000000-0000-4000-8000-000000000020";
const p = (xPct: number, yPct: number) => ({ xPct, yPct });

function record(index: number, kind: FloorExportAnnotationRecord["kind"], stroke: FloorExportAnnotationRecord["stroke"], identity = index + 1): FloorExportAnnotationRecord {
  return { id: `00000000-0000-4000-8000-${String(identity).padStart(12, "0")}`, walkthroughId, floorId, pageIndex: index, kind, stroke, revision: 1 };
}

describe("mixed-size and rotated shape export read-back", () => {
  it("preserves pen, highlighter, line, arrow, rotated rect, and rotated ellipse geometry", async () => {
    const rotations: PageRotation[] = [0, 90, 180, 270];
    const sizes = [[200, 400], [320, 180], [260, 410], [500, 240]] as const;
    const doc = await PDFDocument.create();
    sizes.forEach(([width, height], index) => {
      const page = doc.addPage([width, height]);
      page.setRotation(degrees(rotations[index]!));
    });

    const arrowShaft = [p(0.1, 0.2), p(0.8, 0.7)];
    const arrowHead = [p(0.68, 0.62), p(0.8, 0.7), p(0.7, 0.82)];
    const rect = [p(0.2, 0.2), p(0.75, 0.35), p(0.65, 0.8), p(0.1, 0.65), p(0.2, 0.2)];
    const ellipse = [p(0.15, 0.5), p(0.3, 0.2), p(0.7, 0.18), p(0.85, 0.5), p(0.7, 0.82), p(0.3, 0.8), p(0.15, 0.5)];
    const line = [p(0.15, 0.8), p(0.85, 0.15)];
    const highlighter = [p(0.05, 0.5), p(0.95, 0.5)];
    const records = [
      record(0, "pen", { points: arrowShaft, geometry: { type: "centerline", segments: [arrowShaft, arrowHead] }, color: "#111111", opacity: 1, widthPx: 4, shape: { kind: "arrow" } }),
      record(1, "pen", { points: rect, geometry: { type: "centerline", segments: [rect] }, color: "#222222", opacity: 1, widthPx: 6, shape: { kind: "rect" } }),
      record(2, "pen", { points: ellipse, geometry: { type: "centerline", segments: [ellipse] }, color: "#333333", opacity: 1, widthPx: 8, shape: { kind: "ellipse" } }),
      record(3, "pen", { points: line, geometry: { type: "centerline", segments: [line] }, color: "#444444", opacity: 1, widthPx: 10, shape: { kind: "line" } }),
      record(0, "highlighter", { points: highlighter, geometry: { type: "centerline", segments: [highlighter] }, color: "#fde047", opacity: 0.4, widthPx: 12 }, 5),
    ];
    const annotations = assembleFloorExportAnnotations(records, floorId);
    const result = await bakeAnnotationsIntoPdf(await doc.save(), annotations, { returnAudit: true }) as BakeResult;
    expect(result.audit.written).toBe(5);

    for (let pageIndex = 0; pageIndex < 4; pageIndex += 1) {
      const reads = await readAnnotationsFromBytes(result.bytes, pageIndex);
      expect(reads.length).toBe(pageIndex === 0 ? 2 : 1);
      expect(reads.every((read) => read.nm !== null)).toBe(true);
    }
    expect((await readAnnotationsFromBytes(result.bytes, 0))[0]).toMatchObject({ subtype: "Ink", border: [0, 0, 3] });
    expect((await readAnnotationsFromBytes(result.bytes, 1))[0]).toMatchObject({ subtype: "Polygon", border: [0, 0, 4.5] });
    expect((await readAnnotationsFromBytes(result.bytes, 2))[0]).toMatchObject({ subtype: "Ink", border: [0, 0, 6] });
    expect((await readAnnotationsFromBytes(result.bytes, 3))[0]).toMatchObject({ subtype: "Line", border: [0, 0, 7.5] });

    const rectRead = (await readAnnotationsFromBytes(result.bytes, 1))[0]!;
    const [width, height] = sizes[1];
    // The ring's last point is its first again, and a polygon closes itself.
    const expected = rect.slice(0, -1).flatMap((point) => {
      const pdf = pctPointToPdfPoint(point, { widthPt: width, heightPt: height }, 90);
      return [pdf.x, pdf.y];
    });
    expect(rectRead.vertices).toHaveLength(expected.length);
    rectRead.vertices?.forEach((value, index) => expect(value).toBeCloseTo(expected[index]!, 3));
  });
});
