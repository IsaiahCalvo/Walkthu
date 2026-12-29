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
    // The mark reaches 3 pt past its words at each end, as on the page.
    expect(numbers(plain!, "Rect").map(Math.round)).toEqual([69, 576, 363, 648]);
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
    // Lines are 1.2 pt whatever the size of the words, as Survey's: the
    // underline just off the box's foot, the strikeout through its middle.
    expect(content(annots[0]!)).toContain("1.2 w\n1 J\n1 j\n0.6 1.2 m\n288.6 1.2 l\nS");
    expect(content(annots[1]!)).toContain("0.6 36.6 m\n288.6 36.6 l\nS");
    expect(content(annots[0]!)).not.toContain(" f");
    // The squiggly is a wave along the foot of the box, in steps of about 2.5 pt.
    const wave = content(annots[2]!);
    expect(wave).toContain("0.6 2.4 m");
    expect(wave.match(/ l\n/g)).toHaveLength(116);
    expect(wave).toContain("3.082759 0.6 l\n5.565517 4.2 l");
    // Underline, strikeout, and squiggly are normal strokes, not multiply-blended.
    for (const dict of annots) {
      expect(extGStateBm(dict)).toBeUndefined();
    }
  });

  it("paints crossing Solid highlights once, so they are no darker where they cross", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([720, 720]);
    const record = (identity: number, left: number, color: string, solid = true): FloorExportAnnotationRecord => {
      const points = [
        { xPct: left, yPct: 0.1 },
        { xPct: left + 0.3, yPct: 0.1 },
        { xPct: left + 0.3, yPct: 0.2 },
        { xPct: left, yPct: 0.2 },
        { xPct: left, yPct: 0.1 },
      ];
      return {
        id: `00000000-0000-4000-8000-${String(identity).padStart(12, "0")}`,
        walkthroughId,
        floorId,
        pageIndex: 0,
        kind: "highlighter",
        stroke: {
          points,
          geometry: { type: "centerline", segments: [points] },
          color,
          opacity: 0.4,
          widthPx: 1,
          textMarkup: { kind: "highlight", text: "Room", quads: [quad(left, 0.1, left + 0.3, 0.2)], ...(solid ? { overlapMode: "uniform" as const } : {}) },
        },
        revision: 1,
      };
    };
    const marks = [record(1, 0.1, "#fde047"), record(2, 0.3, "#fde047"), record(3, 0.3, "#ff0000"), record(4, 0.3, "#fde047", false)];
    const result = (await bakeAnnotationsIntoPdf(await doc.save(), assembleFloorExportAnnotations(marks, floorId), { returnAudit: true })) as BakeResult;
    const out = await PDFDocument.load(result.bytes);
    const drawn = (out.getPage(0).node.lookup(PDFName.of("Annots")) as PDFArray).asArray().map((ref) => {
      const dict = out.context.lookup(ref) as PDFDict;
      return new TextDecoder().decode(decodePDFRawStream(dict.lookup(PDFName.of("AP"), PDFDict).lookup(PDFName.of("N")) as PDFRawStream).decode());
    });
    // Only the second one of the same paint leaves out what the first covers; a see-through one builds up.
    expect(drawn.map((content) => content.split("W* n").length - 1)).toEqual([0, 1, 0, 0]);
  });

  it("emits /BM /Multiply as a PDF Name on text highlights and freehand highlighters, but not on pen strokes", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([720, 720]);
    const boxPoints = [
      { xPct: 0.1, yPct: 0.1 },
      { xPct: 0.5, yPct: 0.1 },
      { xPct: 0.5, yPct: 0.2 },
      { xPct: 0.1, yPct: 0.2 },
      { xPct: 0.1, yPct: 0.1 },
    ];
    const strokePoints = [
      { xPct: 0.1, yPct: 0.4 },
      { xPct: 0.6, yPct: 0.4 },
    ];
    const outlineRing = [
      { xPct: 0.2, yPct: 0.6 },
      { xPct: 0.4, yPct: 0.6 },
      { xPct: 0.4, yPct: 0.65 },
      { xPct: 0.2, yPct: 0.65 },
      { xPct: 0.2, yPct: 0.6 },
    ];
    const records: FloorExportAnnotationRecord[] = [
      {
        id: "00000000-0000-4000-8000-000000000001",
        walkthroughId,
        floorId,
        pageIndex: 0,
        kind: "highlighter",
        stroke: {
          points: boxPoints,
          geometry: { type: "centerline", segments: [boxPoints] },
          color: "#fde047",
          opacity: 0.4,
          widthPx: 1,
          textMarkup: { kind: "highlight", text: "Multiply text", quads: [quad(0.1, 0.1, 0.5, 0.15)] },
        },
        revision: 1,
      },
      {
        id: "00000000-0000-4000-8000-000000000002",
        walkthroughId,
        floorId,
        pageIndex: 0,
        kind: "highlighter",
        stroke: {
          points: strokePoints,
          geometry: { type: "centerline", segments: [strokePoints] },
          color: "#fde047",
          opacity: 0.4,
          widthPx: 14,
        },
        revision: 1,
      },
      {
        id: "00000000-0000-4000-8000-000000000003",
        walkthroughId,
        floorId,
        pageIndex: 0,
        kind: "highlighter",
        stroke: {
          points: outlineRing,
          geometry: { type: "outline", polygons: [[outlineRing]] },
          color: "#fde047",
          opacity: 0.4,
          widthPx: 14,
        },
        revision: 1,
      },
      {
        id: "00000000-0000-4000-8000-000000000004",
        walkthroughId,
        floorId,
        pageIndex: 0,
        kind: "pen",
        stroke: {
          points: strokePoints,
          geometry: { type: "centerline", segments: [strokePoints] },
          color: "#1e293b",
          opacity: 1,
          widthPx: 2,
        },
        revision: 1,
      },
    ];

    const result = (await bakeAnnotationsIntoPdf(
      await doc.save(),
      assembleFloorExportAnnotations(records, floorId),
      { returnAudit: true },
    )) as BakeResult;
    expect(result.audit.written).toBe(4);

    // Verify raw PDF bytes serialize /BM /Multiply as a PDF Name (not a string "(Multiply)").
    const rawPdf = new TextDecoder("latin1").decode(result.bytes);
    expect(rawPdf).toContain("/BM /Multiply");
    expect(rawPdf).not.toContain("/BM (Multiply)");

    const out = await PDFDocument.load(result.bytes);
    const annots = (out.getPage(0).node.lookup(PDFName.of("Annots")) as PDFArray)
      .asArray()
      .map((ref) => out.context.lookup(ref) as PDFDict);

    const [textHighlight, freehandHighlighter, erasedHighlighter, penStroke] = annots;
    for (const dict of [textHighlight!, freehandHighlighter!, erasedHighlighter!]) {
      const bm = extGStateBm(dict);
      expect(bm).toBeInstanceOf(PDFName);
      expect(bm?.toString()).toBe("/Multiply");
    }
    expect(extGStateBm(penStroke!)).toBeUndefined();
  });

  it("emits /BM /Multiply on Smart-Ink-snapped highlighter lines (#490)", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([720, 720]);
    const linePoints = [
      { xPct: 0.1, yPct: 0.5 },
      { xPct: 0.7, yPct: 0.5 },
    ];
    const record: FloorExportAnnotationRecord = {
      id: "00000000-0000-4000-8000-000000000490",
      walkthroughId,
      floorId,
      pageIndex: 0,
      kind: "highlighter",
      stroke: {
        points: linePoints,
        geometry: { type: "centerline", segments: [linePoints] },
        color: "#fde047",
        opacity: 0.35,
        widthPx: 14,
        shape: { kind: "line" },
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
    const annots = (out.getPage(0).node.lookup(PDFName.of("Annots")) as PDFArray)
      .asArray()
      .map((ref) => out.context.lookup(ref) as PDFDict);
    const bm = extGStateBm(annots[0]!);
    expect(bm).toBeInstanceOf(PDFName);
    expect(bm?.toString()).toBe("/Multiply");
  });

  it("writes an underline on sideways words with its corners from the words' own top left (KAL-1030)", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([720, 720]);
    const points = [[0.1, 0.2], [0.12, 0.2], [0.12, 0.6], [0.1, 0.6], [0.1, 0.2]].map(([xPct, yPct]) => ({ xPct: xPct!, yPct: yPct! }));
    const bytes = await bakeAnnotationsIntoPdf(await doc.save(), assembleFloorExportAnnotations([{
      id: "00000000-0000-4000-8000-000000000001", walkthroughId, floorId, pageIndex: 0, kind: "highlighter", revision: 1,
      stroke: {
        points, geometry: { type: "centerline", segments: [points] }, color: "#0000ff", opacity: 1, widthPx: 1, rotationDeg: 270,
        textMarkup: { kind: "underline", text: "STAIR 2", quads: [quad(0.1, 0.2, 0.12, 0.6)] },
      },
    }], floorId), { returnAudit: true }) as BakeResult;
    const out = await PDFDocument.load(bytes.bytes);
    const mark = (out.getPage(0).node.lookup(PDFName.of("Annots")) as PDFArray).asArray().map((ref) => out.context.lookup(ref) as PDFDict)
      .find((dict) => dict.lookup(PDFName.of("Subtype"))?.toString() === "/Underline")!;
    const corners = (mark.lookup(PDFName.of("QuadPoints")) as PDFArray).asArray().map((one) => Math.round(Number(one.toString())));
    // Top left, top right, bottom left, bottom right of the words; y runs up the PDF page.
    expect(corners).toEqual([72, 288, 72, 576, 86, 288, 86, 576]);
  });
});

function extGStateBm(dict: PDFDict) {
  const ap = dict.lookup(PDFName.of("AP"), PDFDict).lookup(PDFName.of("N")) as PDFRawStream;
  const gs0 = ap.dict
    .lookup(PDFName.of("Resources"), PDFDict)
    .lookup(PDFName.of("ExtGState"), PDFDict)
    .lookup(PDFName.of("GS0"), PDFDict);
  return gs0.lookup(PDFName.of("BM"));
}
