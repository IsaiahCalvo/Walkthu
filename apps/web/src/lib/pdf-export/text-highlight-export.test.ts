import { describe, expect, it } from "vitest";
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, decodePDFRawStream, degrees } from "pdf-lib";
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

  it("writes underlines and strikeouts as their own PDF kinds with a drawn line", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([720, 720]);
    const points = [
      { xPct: 0.1, yPct: 0.1 },
      { xPct: 0.5, yPct: 0.1 },
      { xPct: 0.5, yPct: 0.2 },
      { xPct: 0.1, yPct: 0.2 },
      { xPct: 0.1, yPct: 0.1 },
    ];
    const record = (identity: number, kind: "underline" | "strikeout" | "squiggly"): FloorExportAnnotationRecord => ({
      id: `00000000-0000-4000-8000-${String(identity).padStart(12, "0")}`,
      walkthroughId,
      floorId,
      pageIndex: 0,
      kind: "highlighter",
      stroke: {
        points,
        geometry: { type: "centerline", segments: [points] },
        color: "#ff0000",
        opacity: 1,
        widthPx: 1,
        textMarkup: { kind, text: "Room 201", quads: [quad(0.1, 0.1, 0.5, 0.2)] },
      },
      revision: 1,
    });
    const result = (await bakeAnnotationsIntoPdf(
      await doc.save(),
      assembleFloorExportAnnotations([record(1, "underline"), record(2, "strikeout"), record(3, "squiggly")], floorId),
      { returnAudit: true },
    )) as BakeResult;
    expect(result.audit.written).toBe(3);
    const out = await PDFDocument.load(result.bytes);
    const annots = (out.getPage(0).node.lookup(PDFName.of("Annots")) as PDFArray)
      .asArray()
      .map((ref) => out.context.lookup(ref) as PDFDict);
    const subtypes = annots.map((dict) => dict.lookup(PDFName.of("Subtype"))?.toString());
    expect(subtypes).toEqual(["/Underline", "/StrikeOut", "/Squiggly"]);
    const content = (dict: PDFDict) => {
      const ap = dict.lookup(PDFName.of("AP"), PDFDict).lookup(PDFName.of("N")) as PDFRawStream;
      return new TextDecoder().decode(decodePDFRawStream(ap).decode());
    };
    // Band is 72 pt tall: the underline sits 86% down (y 10.08 from the
    // bottom of the box), the strikeout 55% down (y 32.4), both 5.04 pt wide.
    expect(content(annots[0]!)).toContain("5.04 w\n0 10.08 m\n288 10.08 l\nS");
    expect(content(annots[1]!)).toContain("0 32.4 m\n288 32.4 l\nS");
    expect(content(annots[0]!)).not.toContain(" f");
    // The squiggly is a wave about the underline's spot: 22 steps of about
    // 13 pt, alternating 4.32 pt above and below it.
    const wave = content(annots[2]!);
    expect(wave).toContain("0 14.4 m");
    expect(wave.match(/ l\n/g)).toHaveLength(22);
    expect(wave).toMatch(/13\.09\d* 5\.76 l/);
  });
});
