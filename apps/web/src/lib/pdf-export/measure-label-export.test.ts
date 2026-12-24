import { describe, expect, it } from "vitest";
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, decodePDFRawStream, degrees } from "pdf-lib";
import { scaleFromPreset } from "@/lib/measure/measure-scale";
import { assembleFloorExportAnnotations, type FloorExportAnnotationRecord } from "./assemble-floor-export";
import { bakeAnnotationsIntoPdf, type BakeResult } from "./bake-annotations";
import { pctPointToPdfPoint } from "./coordinate-space";

const walkthroughId = "00000000-0000-4000-8000-000000000010";
const floorId = "00000000-0000-4000-8000-000000000020";
const p = (xPct: number, yPct: number) => ({ xPct, yPct });
const quarter = scaleFromPreset("1/4")!;

function record(identity: number, pageIndex: number, stroke: FloorExportAnnotationRecord["stroke"]): FloorExportAnnotationRecord {
  return {
    id: `00000000-0000-4000-8000-${String(identity).padStart(12, "0")}`,
    walkthroughId,
    floorId,
    pageIndex,
    kind: "pen",
    stroke,
    revision: 1,
  };
}

async function annotationsOf(bytes: Uint8Array, pageIndex: number, subtype: "FreeText" | "Line" = "FreeText") {
  const doc = await PDFDocument.load(bytes);
  const annots = doc.getPage(pageIndex).node.lookup(PDFName.of("Annots"));
  if (!(annots instanceof PDFArray)) return [];
  return annots
    .asArray()
    .map((ref) => doc.context.lookup(ref))
    .filter((dict): dict is PDFDict => dict instanceof PDFDict)
    .filter((dict) => dict.lookup(PDFName.of("Subtype"))?.toString() === `/${subtype}`)
    .map((dict) => {
      const rect = (dict.lookup(PDFName.of("Rect")) as PDFArray).asArray().map((n) => Number(n.toString()));
      const ap = (dict.lookup(PDFName.of("AP")) as PDFDict).lookup(PDFName.of("N")) as PDFRawStream;
      const content = new TextDecoder().decode(decodePDFRawStream(ap).decode());
      const contents = (dict.lookup(PDFName.of("Contents")) as unknown as { decodeText(): string }).decodeText();
      return { rect, content, contents };
    });
}

describe("measurement readings in exported PDFs", () => {
  it("writes each measurement's reading beside it, as the viewer shows it", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([720, 720]);
    const rotated = doc.addPage([720, 360]);
    rotated.setRotation(degrees(90));

    // 0.4 of 720 pt = 288 pt = 4 in = 16 ft at 1/4" = 1'.
    const run = [p(0.1, 0.1), p(0.5, 0.1)];
    // Shown page is 360 x 720: a 0.5 x 0.25 box is 180 pt square = 10 ft a side.
    const square = [p(0.25, 0.25), p(0.75, 0.25), p(0.75, 0.5), p(0.25, 0.5), p(0.25, 0.25)];
    const records = [
      record(1, 0, {
        points: run,
        geometry: { type: "centerline", segments: [run] },
        color: "#e11d48",
        opacity: 1,
        widthPx: 2,
        shape: { kind: "line" },
        measure: { kind: "length", scale: quarter },
      }),
      record(2, 1, {
        points: square,
        geometry: { type: "centerline", segments: [square] },
        color: "#2563eb",
        opacity: 1,
        widthPx: 2,
        shape: { kind: "polygon" },
        measure: { kind: "area", scale: quarter },
      }),
      record(3, 1, {
        points: square,
        geometry: { type: "centerline", segments: [square] },
        color: "#2563eb",
        opacity: 1,
        widthPx: 2,
        shape: { kind: "polygon" },
        measure: { kind: "perimeter", scale: quarter },
      }),
    ];
    const annotations = assembleFloorExportAnnotations(records, floorId);
    const result = (await bakeAnnotationsIntoPdf(await doc.save(), annotations, { returnAudit: true })) as BakeResult;
    // A straight Length is one mark: its words sit on its own line.
    expect(result.audit.written).toBe(5);

    expect(await annotationsOf(result.bytes, 0)).toHaveLength(0);
    const [length] = await annotationsOf(result.bytes, 0, "Line");
    expect(length!.contents).toBe(`16' 0"`);
    expect(length!.content).toContain("<313627203022> Tj");
    // The words are in the line's own colour, with no white box behind them.
    expect(length!.content).not.toContain("1 1 1 rg");
    // Two extension lines, the line in two parts round its words, two arrows.
    expect(length!.content.match(/^S$/gm)).toHaveLength(6);
    // The measured run is at 0.1 of the page; the dimension line sits off it.
    const from = pctPointToPdfPoint(p(0.1, 0.1), { widthPt: 720, heightPt: 720 }, 0);
    const to = pctPointToPdfPoint(p(0.5, 0.1), { widthPt: 720, heightPt: 720 }, 0);
    expect(length!.rect[0]!).toBeLessThanOrEqual(from.x);
    expect(length!.rect[2]!).toBeGreaterThanOrEqual(to.x);

    const [area, perimeter] = await annotationsOf(result.bytes, 1);
    expect(perimeter!.contents).toBe(`40' 0"`);
    expect(area!.contents).toBe("100.00 sq ft");
    const centre = pctPointToPdfPoint(p(0.5, 0.375), { widthPt: 720, heightPt: 360 }, 90);
    expect((area!.rect[0]! + area!.rect[2]!) / 2).toBeCloseTo(centre.x, 3);
    expect((area!.rect[1]! + area!.rect[3]!) / 2).toBeCloseTo(centre.y, 3);
    // On a page turned 90°, the text runs up the paper so it reads level on screen.
    expect(area!.content).toMatch(/^q\n[\s\S]*1 1 1 rg[\s\S]*\n0 1 -1 0 [\d.]+ [\d.]+ Tm/);
  });

  it("writes a run's side lengths with its total", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([720, 720]);
    const run = [p(0.1, 0.1), p(0.5, 0.1), p(0.5, 0.3)];
    const annotations = assembleFloorExportAnnotations([
      record(1, 0, {
        points: run,
        geometry: { type: "centerline", segments: [run] },
        color: "#e11d48",
        opacity: 1,
        widthPx: 2,
        shape: { kind: "polyline" },
        measure: { kind: "length", scale: quarter },
      }),
    ], floorId);
    const result = (await bakeAnnotationsIntoPdf(await doc.save(), annotations, { returnAudit: true })) as BakeResult;
    const [total] = await annotationsOf(result.bytes, 0);
    expect(total!.contents).toBe(`24' 0"`);
    // The total once, then each side twice: white round the letters, then the ink.
    expect(total!.content.match(/ Tj$/gm)).toHaveLength(5);
    expect(total!.content).toContain("<313627203022> Tj");
    expect(total!.content).toContain("<3827203022> Tj");
  });
});
