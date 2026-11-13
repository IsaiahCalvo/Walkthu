import { describe, expect, it } from "vitest";
import { PDFArray, PDFDict, PDFDocument, PDFName, degrees } from "pdf-lib";
import { assembleFloorExportAnnotations, type FloorExportAnnotationRecord } from "./assemble-floor-export";
import { bakeAnnotationsIntoPdf, type BakeResult } from "./bake-annotations";

const walkthroughId = "00000000-0000-4000-8000-000000000010";
const floorId = "00000000-0000-4000-8000-000000000020";

const quad = (left: number, top: number, right: number, bottom: number) =>
  [
    { xPct: left, yPct: top },
    { xPct: right, yPct: top },
    { xPct: left, yPct: bottom },
    { xPct: right, yPct: bottom },
  ] as [{ xPct: number; yPct: number }, { xPct: number; yPct: number }, { xPct: number; yPct: number }, { xPct: number; yPct: number }];

describe("text highlights in exported PDFs", () => {
  it("writes one Highlight with a quad per line and the words as its contents", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([720, 720]);
    const turned = doc.addPage([720, 360]);
    turned.setRotation(degrees(90));
    const points = [
      { xPct: 0.1, yPct: 0.1 },
      { xPct: 0.5, yPct: 0.1 },
      { xPct: 0.5, yPct: 0.2 },
      { xPct: 0.1, yPct: 0.2 },
      { xPct: 0.1, yPct: 0.1 },
    ];
    const record = (identity: number, pageIndex: number): FloorExportAnnotationRecord => ({
      id: `00000000-0000-4000-8000-${String(identity).padStart(12, "0")}`,
      walkthroughId,
      floorId,
      pageIndex,
      kind: "highlighter",
      stroke: {
        points,
        geometry: { type: "centerline", segments: [points] },
        color: "#fde047",
        opacity: 0.4,
        widthPx: 1,
        textMarkup: { kind: "highlight", text: "Room 201 Lobby", quads: [quad(0.1, 0.1, 0.5, 0.12), quad(0.1, 0.13, 0.3, 0.2)] },
      },
      revision: 1,
    });
    const result = (await bakeAnnotationsIntoPdf(
      await doc.save(),
      assembleFloorExportAnnotations([record(1, 0), record(2, 1)], floorId),
      { returnAudit: true },
    )) as BakeResult;
    expect(result.audit.written).toBe(2);

    const out = await PDFDocument.load(result.bytes);
    const highlights = [0, 1].map((pageIndex) => {
      const annots = out.getPage(pageIndex).node.lookup(PDFName.of("Annots")) as PDFArray;
      return annots
        .asArray()
        .map((ref) => out.context.lookup(ref) as PDFDict)
        .find((dict) => dict.lookup(PDFName.of("Subtype"))?.toString() === "/Highlight")!;
    });
    const [plain, onTurned] = highlights;
    const numbers = (dict: PDFDict, key: string) =>
      (dict.lookup(PDFName.of(key)) as PDFArray).asArray().map((n) => Number(n.toString()));
    const contents = (plain!.lookup(PDFName.of("Contents")) as unknown as { decodeText(): string }).decodeText();
    expect(contents).toBe("Room 201 Lobby");
    const q = numbers(plain!, "QuadPoints");
    expect(q).toHaveLength(16);
    // First band: 0.1..0.5 across, 0.1..0.12 down a 720 pt page → y 633.6..648.
    expect(q.slice(0, 8).map((n) => Math.round(n * 10) / 10)).toEqual([72, 648, 360, 648, 72, 633.6, 360, 633.6]);
    expect(numbers(plain!, "Rect").map(Math.round)).toEqual([72, 576, 360, 648]);
    expect(numbers(onTurned!, "QuadPoints")).toHaveLength(16);
  });
});
