import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, decodePDFRawStream, degrees } from "pdf-lib";
import { assembleFloorExportAnnotations, type FloorExportAnnotationRecord } from "./assemble-floor-export";
import { withStampFormat } from "@/lib/stamp-layout";
import { bakeAnnotationsIntoPdf, type BakeResult } from "./bake-annotations";

const walkthroughId = "00000000-0000-4000-8000-000000000010";
const floorId = "00000000-0000-4000-8000-000000000020";

function stamp(identity: number, pageIndex: number, value: string, box: [number, number, number, number]): FloorExportAnnotationRecord {
  const [left, top, right, bottom] = box;
  const points = [
    { xPct: left, yPct: top },
    { xPct: right, yPct: top },
    { xPct: right, yPct: bottom },
    { xPct: left, yPct: bottom },
    { xPct: left, yPct: top },
  ];
  return {
    id: `00000000-0000-4000-8000-${String(identity).padStart(12, "0")}`,
    walkthroughId,
    floorId,
    pageIndex,
    kind: "pen",
    stroke: {
      points,
      geometry: { type: "centerline", segments: [points] },
      color: "#e5484d",
      opacity: 1,
      widthPx: 2,
      text: { kind: "stamp", value, fontSizePx: 15 },
    },
    revision: 1,
  };
}

async function freeTexts(bytes: Uint8Array, pageIndex: number) {
  const doc = await PDFDocument.load(bytes);
  const annots = doc.getPage(pageIndex).node.lookup(PDFName.of("Annots"));
  if (!(annots instanceof PDFArray)) return [];
  return annots
    .asArray()
    .map((ref) => doc.context.lookup(ref))
    .filter((dict): dict is PDFDict => dict instanceof PDFDict)
    .filter((dict) => dict.lookup(PDFName.of("Subtype"))?.toString() === "/FreeText")
    .map((dict) => {
      const rect = (dict.lookup(PDFName.of("Rect")) as PDFArray).asArray().map((n) => Number(n.toString()));
      const ap = (dict.lookup(PDFName.of("AP")) as PDFDict).lookup(PDFName.of("N")) as PDFRawStream;
      const content = new TextDecoder().decode(decodePDFRawStream(ap).decode());
      const contents = (dict.lookup(PDFName.of("Contents")) as unknown as { decodeText(): string }).decodeText();
      return { rect, content, contents };
    });
}

describe("stamps in exported PDFs", () => {
  it("prints a turned stamp with its words along its own top edge", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([720, 720]);
    const record = stamp(9, 0, "APPROVED", [0.1, 0.1, 0.4, 0.2]);
    // A quarter turn about the top-left corner: it now runs down the page.
    const points = [
      { xPct: 0.5, yPct: 0.1 },
      { xPct: 0.5, yPct: 0.4 },
      { xPct: 0.4, yPct: 0.4 },
      { xPct: 0.4, yPct: 0.1 },
      { xPct: 0.5, yPct: 0.1 },
    ];
    record.stroke = { ...record.stroke, rotationDeg: 90, points, geometry: { type: "centerline", segments: [points] } };
    const result = (await bakeAnnotationsIntoPdf(
      await doc.save(),
      assembleFloorExportAnnotations([record], floorId),
      { returnAudit: true },
    )) as BakeResult;
    const [turned] = await freeTexts(result.bytes, 0);
    expect(turned!.rect.map((n) => Math.round(n))).toEqual([288, 432, 360, 648]);
    expect(turned!.content).toMatch(/\n0 -1 1 0 [\d.]+ [\d.]+ Tm/);
  });

  it("writes each stamp as a boxed, centred word that fills its box, upright on turned pages", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([720, 720]);
    const turned = doc.addPage([720, 360]);
    turned.setRotation(degrees(90));

    const records = [
      stamp(1, 0, "APPROVED", [0.1, 0.1, 0.4, 0.2]),
      stamp(2, 1, "REMOVE", [0.2, 0.3, 0.8, 0.4]),
    ];
    const result = (await bakeAnnotationsIntoPdf(
      await doc.save(),
      assembleFloorExportAnnotations(records, floorId),
      { returnAudit: true },
    )) as BakeResult;
    expect(result.audit.written).toBe(2);
    if (process.env.STAMP_EXPORT_OUT) writeFileSync(process.env.STAMP_EXPORT_OUT, result.bytes);

    const [plain] = await freeTexts(result.bytes, 0);
    expect(plain!.contents).toBe("APPROVED");
    // 0.3 x 0.1 of a 720 pt page, top-left at (72, 72) → PDF y 576..648.
    expect(plain!.rect.map((n) => Math.round(n))).toEqual([72, 576, 288, 648]);
    expect(plain!.content).toContain("/HeBo");
    expect(plain!.content).toContain("<415050524f564544> Tj");
    expect(plain!.content).toMatch(/1 0 0 1 [\d.]+ [\d.]+ Tm/);
    expect(plain!.content).toContain("S\nBT");

    // Shown page is 360 x 720 and turned 90°, so the text runs up the sheet.
    const [onTurned] = await freeTexts(result.bytes, 1);
    expect(onTurned!.contents).toBe("REMOVE");
    expect(onTurned!.content).toMatch(/0 1 -1 0 [\d.]+ [\d.]+ Tm/);
  });

  it("prints a stamp with a look of its own: its lines 18 pt apart in the middle of the box, its fill and its dashes", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([720, 720]);
    // 120 x 60 pt, the size a stamp is placed at.
    const record = stamp(9, 0, "REVISE AND RESUBMIT", [0.1, 0.1, 0.1 + 120 / 720, 0.1 + 60 / 720]);
    const placed = withStampFormat({ ...record.stroke, widthPx: 8 / 3, text: { ...record.stroke.text!, fontSizePx: 44 / 3 } });
    expect(placed.text!.value).toBe("REVISE\nAND RESUBMIT");
    record.stroke = { ...placed, text: { ...placed.text!, format: { ...placed.text!.format, fillColor: "#ffff00", lineStyle: "dashed" } } };
    const result = (await bakeAnnotationsIntoPdf(
      await doc.save(),
      assembleFloorExportAnnotations([record], floorId),
      { returnAudit: true },
    )) as BakeResult;
    const [printed] = await freeTexts(result.bytes, 0);
    expect(printed!.contents.replace(/\r/g, "\n")).toBe("REVISE\nAND RESUBMIT");
    expect(printed!.content).toMatch(/1 1 0 rg/);
    expect(printed!.content).toMatch(/\[[\d. ]+\] 0 d/);
    const baselines = [...printed!.content.matchAll(/([\d.]+) Tm <[^>]+> Tj/g)].map((match) => Number(match[1]));
    expect(baselines).toHaveLength(2);
    expect(baselines[0]! - baselines[1]!).toBeCloseTo(18, 2);
    // Capitals 0.72 em tall: the middle of the two lines is the middle of the box.
    expect((baselines[0]! + baselines[1]!) / 2 + 11 * 0.36).toBeCloseTo(30, 1);
  });
});
