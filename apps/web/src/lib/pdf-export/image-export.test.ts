import { describe, expect, it } from "vitest";
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from "pdf-lib";
import { assembleFloorExportAnnotations, type FloorExportAnnotationRecord } from "./assemble-floor-export";
import { bakeAnnotationsIntoPdf, type BakeResult } from "./bake-annotations";
import { JPEG_SRC, PNG_SRC } from "@/lib/inserted-image.test-helper";

const walkthroughId = "00000000-0000-4000-8000-000000000010";
const floorId = "00000000-0000-4000-8000-000000000020";

function picture(identity: number, src: string, box: [number, number, number, number]): FloorExportAnnotationRecord {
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
    pageIndex: 0,
    kind: "pen",
    stroke: {
      points,
      geometry: { type: "centerline", segments: [points] },
      color: "#000000",
      opacity: 1,
      widthPx: 1,
      shape: { kind: "rect" },
      image: { src, width: src === PNG_SRC ? 2 : 4, height: 2 },
    },
    revision: 1,
  };
}

describe("images in exported PDFs", () => {
  it("writes each picture as a stamp that draws it across its box", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([720, 720]);
    const result = (await bakeAnnotationsIntoPdf(
      await doc.save(),
      assembleFloorExportAnnotations(
        [picture(1, PNG_SRC, [0.1, 0.1, 0.4, 0.2]), picture(2, JPEG_SRC, [0.5, 0.5, 0.7, 0.6])],
        floorId,
      ),
      { returnAudit: true },
    )) as BakeResult;
    expect(result.audit.written).toBe(2);
    expect(result.audit.bySubtype.Stamp).toBe(2);

    const out = await PDFDocument.load(result.bytes);
    const annots = out.getPage(0).node.lookup(PDFName.of("Annots")) as PDFArray;
    const stamps = annots
      .asArray()
      .map((ref) => out.context.lookup(ref))
      .filter((dict): dict is PDFDict => dict instanceof PDFDict);
    expect(stamps).toHaveLength(2);
    const [png, jpeg] = stamps.map((dict) => {
      const rect = (dict.lookup(PDFName.of("Rect")) as PDFArray).asArray().map((n) => Number(n.toString()));
      const ap = (dict.lookup(PDFName.of("AP")) as PDFDict).lookup(PDFName.of("N")) as PDFRawStream;
      const content = new TextDecoder().decode(decodePDFRawStream(ap).decode());
      const resources = ap.dict.lookup(PDFName.of("Resources")) as PDFDict;
      const image = (resources.lookup(PDFName.of("XObject")) as PDFDict).lookup(PDFName.of("Im0")) as PDFRawStream;
      return { subtype: dict.lookup(PDFName.of("Subtype"))?.toString(), rect, content, image };
    });
    expect(png!.subtype).toBe("/Stamp");
    // 0.3 x 0.1 of a 720 pt page, top-left at (72, 72) → PDF y 576..648.
    expect(png!.rect.map((n) => Math.round(n))).toEqual([72, 576, 288, 648]);
    expect(png!.content).toContain("216 0 0 72 0 0 cm\n/Im0 Do");
    expect(png!.image.dict.lookup(PDFName.of("Width"))?.toString()).toBe("2");
    // The PNG keeps its see-through parts as a soft mask.
    expect(png!.image.dict.has(PDFName.of("SMask"))).toBe(true);
    expect(jpeg!.image.dict.lookup(PDFName.of("Filter"))?.toString()).toBe("/DCTDecode");
    expect(jpeg!.image.dict.lookup(PDFName.of("Width"))?.toString()).toBe("4");
  });

  it("refuses a picture it cannot read", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([720, 720]);
    const broken = picture(3, "data:image/png;base64,AAAA", [0.1, 0.1, 0.4, 0.2]);
    await expect(
      bakeAnnotationsIntoPdf(await doc.save(), assembleFloorExportAnnotations([broken], floorId)),
    ).rejects.toThrow(/image annotation could not be read/);
  });
});
