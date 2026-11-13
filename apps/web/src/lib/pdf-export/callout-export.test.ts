import { describe, expect, it } from "vitest";
import { PDFArray, PDFDict, PDFDocument, PDFName } from "pdf-lib";
import { assembleFloorExportAnnotations, type FloorExportAnnotationRecord } from "./assemble-floor-export";
import { bakeAnnotationsIntoPdf, type BakeResult } from "./bake-annotations";
import { pctPointToPdfPoint } from "./coordinate-space";

const walkthroughId = "00000000-0000-4000-8000-000000000010";
const floorId = "00000000-0000-4000-8000-000000000020";
const ring = [
  { xPct: 0.5, yPct: 0.2 },
  { xPct: 0.7, yPct: 0.2 },
  { xPct: 0.7, yPct: 0.3 },
  { xPct: 0.5, yPct: 0.3 },
  { xPct: 0.5, yPct: 0.2 },
];
const leader = [
  { xPct: 0.2, yPct: 0.6 },
  { xPct: 0.486, yPct: 0.25 },
  { xPct: 0.5, yPct: 0.25 },
];

describe("callouts in exported PDFs", () => {
  it("writes the leader as the FreeText callout line, with the box inside the rect", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([1000, 500]);
    const record: FloorExportAnnotationRecord = {
      id: "00000000-0000-4000-8000-000000000001",
      walkthroughId,
      floorId,
      pageIndex: 0,
      kind: "pen",
      stroke: {
        points: ring,
        geometry: { type: "centerline", segments: [ring, leader] },
        color: "#e11d48",
        opacity: 1,
        widthPx: 1,
        text: { kind: "callout", value: "Panel here", fontSizePx: 14 },
      },
      revision: 1,
    };
    const result = (await bakeAnnotationsIntoPdf(
      await doc.save(),
      assembleFloorExportAnnotations([record], floorId),
      { returnAudit: true },
    )) as BakeResult;
    expect(result.audit.written).toBe(1);
    const out = await PDFDocument.load(result.bytes);
    const annots = out.getPage(0).node.lookup(PDFName.of("Annots"), PDFArray);
    const dict = out.context.lookup(annots.get(0)) as PDFDict;
    expect(dict.lookup(PDFName.of("IT"))?.toString()).toBe("/FreeTextCallout");
    expect(dict.lookup(PDFName.of("LE"))?.toString()).toBe("/ClosedArrow");
    const numbers = (key: string) =>
      (dict.lookup(PDFName.of(key), PDFArray).asArray()).map((n) => Number(n.toString()));
    const media = { widthPt: 1000, heightPt: 500 };
    const tip = pctPointToPdfPoint(leader[0]!, media, 0);
    expect(numbers("CL").slice(0, 2)).toEqual([tip.x, tip.y]);
    // Rect spans the tip (200, 200) to the box's far corner (700, 400).
    expect(numbers("Rect")).toEqual([200, 200, 700, 400]);
    // RD (left, top, right, bottom) leaves exactly the box: 500..700 x 350..400.
    expect(numbers("RD")).toEqual([300, 0, 0, 150]);
  });

  it("writes a text box's alignment and formatting", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([1000, 500]);
    const record: FloorExportAnnotationRecord = {
      id: "00000000-0000-4000-8000-000000000002",
      walkthroughId,
      floorId,
      pageIndex: 0,
      kind: "pen",
      stroke: {
        points: ring,
        geometry: { type: "centerline", segments: [ring] },
        color: "#ff0000",
        opacity: 1,
        widthPx: 1,
        text: {
          kind: "text",
          value: "Bold note",
          fontSizePx: 16,
          format: { bold: true, italic: true, underline: true, textAlign: "center" },
        },
      },
      revision: 1,
    };
    const result = (await bakeAnnotationsIntoPdf(
      await doc.save(),
      assembleFloorExportAnnotations([record], floorId),
      { returnAudit: true },
    )) as BakeResult;
    const out = await PDFDocument.load(result.bytes);
    const annots = out.getPage(0).node.lookup(PDFName.of("Annots"), PDFArray);
    const dict = out.context.lookup(annots.get(0)) as PDFDict;
    expect(dict.lookup(PDFName.of("Q"))?.toString()).toBe("1");
    const ds = dict.lookup(PDFName.of("DS"))?.toString() ?? "";
    expect(ds).toContain("font: italic bold 12pt Helvetica");
    expect(ds).toContain("text-align:center");
    expect(ds).toContain("color:#ff0000");
    expect(ds).toContain("text-decoration:underline");
  });
});
