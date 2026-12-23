import { describe, expect, it } from "vitest";
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from "pdf-lib";
import { assembleFloorExportAnnotations, type FloorExportAnnotationRecord } from "./assemble-floor-export";
import { bakeAnnotationsIntoPdf, type BakeResult } from "./bake-annotations";

const walkthroughId = "00000000-0000-4000-8000-000000000010";
const floorId = "00000000-0000-4000-8000-000000000020";
type Stroke = FloorExportAnnotationRecord["stroke"];
const at = (points: Array<[number, number]>) => points.map(([xPct, yPct]) => ({ xPct, yPct }));
const box = at([[0.1, 0.1], [0.3, 0.1], [0.3, 0.3], [0.1, 0.3], [0.1, 0.1]]);
const open = at([[0.5, 0.1], [0.7, 0.2], [0.6, 0.3]]);

async function bake(widthPt: number, stroke: Partial<Stroke>, segments = [box]) {
  const doc = await PDFDocument.create();
  doc.addPage([600, 400]);
  const record: FloorExportAnnotationRecord = {
    id: "00000000-0000-4000-8000-000000000001", walkthroughId, floorId, pageIndex: 0, kind: "pen", revision: 1,
    stroke: {
      points: segments[0]!, geometry: { type: "centerline", segments }, color: "#e11d48", opacity: 1,
      widthPx: (widthPt * 4) / 3, lineStyle: "dashed", ...stroke,
    },
  };
  const result = (await bakeAnnotationsIntoPdf(
    await doc.save(), assembleFloorExportAnnotations([record], floorId), { returnAudit: true },
  )) as BakeResult;
  expect(result.audit.written).toBe(1);
  const out = await PDFDocument.load(result.bytes);
  const dict = out.context.lookup(out.getPage(0).node.lookup(PDFName.of("Annots"), PDFArray).get(0)) as PDFDict;
  const stream = dict.lookup(PDFName.of("AP"), PDFDict).lookup(PDFName.of("N")) as PDFRawStream;
  return new TextDecoder().decode(decodePDFRawStream(stream).decode());
}

describe("dashes in exported PDFs (KAL-995)", () => {
  const shape = (kind: string, more = {}) => ({ shape: { kind, ...more } }) as Partial<Stroke>;

  it.each(["rect", "ellipse", "polygon"])("draws a %s with Survey's dashes and flat ends", async (kind) => {
    for (const more of [{}, { fillColor: "#ffff00" }]) {
      const thin = await bake(2, shape(kind, more));
      expect(thin).toContain("[6 4] 0 d");
      const thick = await bake(8, shape(kind, more));
      expect(thick).toContain("[24 16] 0 d");
      expect(thick).toContain("0 J");
      expect(thick).not.toContain("1 J");
    }
  });

  it.each([
    ["line", at([[0.5, 0.1], [0.7, 0.2]])],
    ["polyline", open],
  ])("draws a %s with Survey's dashes and round ends", async (kind, points) => {
    const thick = await bake(8, shape(kind), [points]);
    expect(thick).toContain("[24 16] 0 d");
    expect(thick).toContain("1 J");
    expect(thick).not.toContain("0 J");
  });

  it("draws a turned text box's border the same way", async () => {
    const text = { kind: "text", value: "Note", fontSizePx: 14, format: { borderColor: "#0000ff", borderWidth: 32 / 3, lineStyle: "dashDot" } };
    for (const rotationDeg of [0, 30]) {
      const stream = await bake(8, { text: text as Stroke["text"], rotationDeg, lineStyle: undefined });
      expect(stream).toMatch(/\[44(\.\d+)? 16(\.\d+)? 8(\.\d+)? 16(\.\d+)?\] 0 d/);
      expect(stream).toContain("0 J");
      // A turned box has its own writer, which draws it from 0 0.
      expect(/\n0 0 [\d.]+ [\d.]+ re S/.test(stream)).toBe(rotationDeg !== 0);
    }
  });

  it("keeps a solid line's round ends", async () => {
    expect(await bake(8, { ...shape("rect"), lineStyle: undefined })).toContain("1 J");
  });
});
