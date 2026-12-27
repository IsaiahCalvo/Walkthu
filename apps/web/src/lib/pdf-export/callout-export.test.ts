import { describe, expect, it } from "vitest";
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from "pdf-lib";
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

function appearanceContent(dict: PDFDict): string {
  const ap = dict.lookup(PDFName.of("AP"), PDFDict).lookup(PDFName.of("N")) as PDFRawStream;
  return new TextDecoder().decode(decodePDFRawStream(ap).decode());
}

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
    // Rect spans the tip (200, 200), with room for its arrowhead, to the box's far corner (700, 400).
    const [left, bottom, right, top] = numbers("Rect") as [number, number, number, number];
    expect([right, top]).toEqual([700, 400]);
    expect(left).toBeCloseTo(bottom);
    expect(200 - left).toBeGreaterThan(5);
    expect(200 - left).toBeLessThan(12);
    // RD (left, top, right, bottom) leaves exactly the box: 500..700 x 350..400.
    const [rdLeft, rdTop, rdRight, rdBottom] = numbers("RD") as [number, number, number, number];
    expect(left + rdLeft).toBeCloseTo(500);
    expect(bottom + rdBottom).toBeCloseTo(350);
    expect([rdTop, rdRight]).toEqual([0, 0]);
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

  async function bakeOne(text: NonNullable<FloorExportAnnotationRecord["stroke"]["text"]>, segments = [ring]) {
    const doc = await PDFDocument.create();
    doc.addPage([1000, 500]);
    const record: FloorExportAnnotationRecord = {
      id: "00000000-0000-4000-8000-000000000003",
      walkthroughId,
      floorId,
      pageIndex: 0,
      kind: "pen",
      stroke: {
        points: ring,
        geometry: { type: "centerline", segments },
        color: "#ff0000",
        opacity: 1,
        widthPx: 1,
        text,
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
    return out.context.lookup(annots.get(0)) as PDFDict;
  }
  const numbers = (dict: PDFDict, key: string) =>
    dict.lookup(PDFName.of(key), PDFArray).asArray().map((n) => Number(n.toString()));

  it("writes a box's font, fill and border", async () => {
    const dict = await bakeOne({
      kind: "text",
      value: "Typed",
      fontSizePx: 16,
      format: { fontFamily: "Courier", fillColor: "#ffff00", borderColor: "#0000ff", borderWidth: 2 },
    });
    const da = dict.lookup(PDFName.of("DA"))?.toString() ?? "";
    expect(da).toContain("/Cour 12 Tf");
    expect(da).toContain("0 0 1 RG");
    expect(dict.lookup(PDFName.of("DS"))?.toString()).toContain("12pt Courier");
    expect(numbers(dict, "C")).toEqual([1, 1, 0]);
    expect(numbers(dict, "Border")[2]).toBe(1.5);
  });

  it("leaves a plain box clear and gives a callout its white box", async () => {
    const plain = await bakeOne({ kind: "text", value: "Plain", fontSizePx: 16 });
    expect(plain.lookup(PDFName.of("C"))).toBeUndefined();
    expect(numbers(plain, "Border")[2]).toBe(0);
    expect(plain.lookup(PDFName.of("DA"))?.toString()).toContain("/Helv");
    const callout = await bakeOne({ kind: "callout", value: "Panel", fontSizePx: 16 }, [ring, leader]);
    expect(numbers(callout, "C")).toEqual([1, 1, 1]);
    expect(numbers(callout, "Border")[2]).toBeGreaterThan(0);
    const bare = await bakeOne(
      { kind: "callout", value: "Panel", fontSizePx: 16, format: { fillColor: "transparent", borderOpacity: 0 } },
      [ring, leader],
    );
    expect(bare.lookup(PDFName.of("C"))).toBeUndefined();
    expect(numbers(bare, "Border")[2]).toBe(0);
  });

  it("honors callout arrowheadStyle including none, openTriangle, and rOpenArrow", async () => {
    const solid = await bakeOne({ kind: "callout", value: "Solid", fontSizePx: 14 }, [ring, leader]);
    expect(solid.lookup(PDFName.of("LE"))?.toString()).toBe("/ClosedArrow");
    expect(appearanceContent(solid)).toContain("\nh\nf\n");

    const none = await bakeOne(
      { kind: "callout", value: "No head", fontSizePx: 14, format: { arrowheadStyle: "none" } },
      [ring, leader],
    );
    expect(none.lookup(PDFName.of("LE"))?.toString()).toBe("/None");
    const noneStream = appearanceContent(none);
    expect(noneStream).not.toContain("\nh\nf\n");
    // Only the leader line stroke (no extra arrowhead stroke before /Fill gs).
    const beforeFill = noneStream.slice(0, noneStream.indexOf("/Fill gs"));
    expect(beforeFill.match(/\nS\n/g)).toHaveLength(1);

    const openTri = await bakeOne(
      { kind: "callout", value: "Hollow", fontSizePx: 14, format: { arrowheadStyle: "openTriangle" } },
      [ring, leader],
    );
    expect(openTri.lookup(PDFName.of("LE"))?.toString()).toBe("/ClosedArrow");
    const openTriStream = appearanceContent(openTri);
    expect(openTriStream).not.toContain("\nh\nf\n");
    expect(openTriStream).toContain("\nh\nS\n");

    const rOpen = await bakeOne(
      { kind: "callout", value: "Reverse", fontSizePx: 14, format: { arrowheadStyle: "rOpenArrow" } },
      [ring, leader],
    );
    expect(rOpen.lookup(PDFName.of("LE"))?.toString()).toBe("/ROpenArrow");
    const rOpenStream = appearanceContent(rOpen);
    expect(rOpenStream).not.toContain("\nh\nf\n");
    const rOpenBeforeFill = rOpenStream.slice(0, rOpenStream.indexOf("/Fill gs"));
    // Leader stroke + reverse open arrow stroke.
    expect(rOpenBeforeFill.match(/\nS\n/g)).toHaveLength(2);
  });

  it("emits PDF dash arrays on dashed and dashDot callout and text box borders", async () => {
    type FormatWithLineStyle = NonNullable<
      NonNullable<FloorExportAnnotationRecord["stroke"]["text"]>["format"]
    > & { lineStyle?: string; cloudIntensity?: number };

    const dashedCallout = await bakeOne(
      {
        kind: "callout",
        value: "Dashed",
        fontSizePx: 14,
        format: { borderWidth: 2, lineStyle: "dashed" } as FormatWithLineStyle,
      },
      [ring, leader],
    );
    const dashedStream = appearanceContent(dashedCallout);
    // A callout draws its line at 0.7 of the width: 1.05 pt, so Survey's own 6 and 4 (KAL-995).
    expect(dashedStream).toContain("[6 4] 0 d");
    const bsDashed = dashedCallout.lookup(PDFName.of("BS"), PDFDict);
    expect(bsDashed.lookup(PDFName.of("S"))?.toString()).toBe("/D");
    const dash = bsDashed.lookup(PDFName.of("D"), PDFArray).asArray().map((n) => Number(n.toString()));
    expect(dash[0]).toBeCloseTo(6);
    expect(dash[1]).toBeCloseTo(4);

    const dashDotBox = await bakeOne({
      kind: "text",
      value: "DashDot",
      fontSizePx: 14,
      format: {
        borderColor: "#0000ff",
        borderWidth: 2,
        lineStyle: "dashDot",
      } as FormatWithLineStyle,
    });
    const dashDotStream = appearanceContent(dashDotBox);
    // borderWidth 1.5 pt: Survey's dashDot as it is, with flat ends.
    expect(dashDotStream).toContain("[11 4 2 4] 0 d");
    expect(dashDotStream).toContain("0 J");
  });

  it("renders a cloud box border on callouts and text boxes while keeping the callout leader solid", async () => {
    type FormatWithLineStyle = NonNullable<
      NonNullable<FloorExportAnnotationRecord["stroke"]["text"]>["format"]
    > & { lineStyle?: string; cloudIntensity?: number };

    const cloudCallout = await bakeOne(
      {
        kind: "callout",
        value: "Rev cloud",
        fontSizePx: 14,
        format: { borderWidth: 2, lineStyle: "cloud", cloudIntensity: 3 } as FormatWithLineStyle,
      },
      [ring, leader],
    );
    const be = cloudCallout.lookup(PDFName.of("BE"), PDFDict);
    expect(be.lookup(PDFName.of("S"))?.toString()).toBe("/C");
    expect(Number(be.lookup(PDFName.of("I"))?.toString())).toBe(3);

    const cloudStream = appearanceContent(cloudCallout);
    // Cloud box border draws cubic curves (`c`), and the leader before `/Fill gs` stays solid (`[] 0 d`).
    expect((cloudStream.match(/ c\n/g) ?? []).length).toBeGreaterThan(10);
    const leaderSection = cloudStream.slice(0, cloudStream.indexOf("/Fill gs"));
    expect(leaderSection).toContain("[] 0 d");
    expect(leaderSection).not.toMatch(/\[\d[^\]]*\] 0 d/);
    // Cloud crowns bulge beyond the plain box edge (x=700, y=400).
    const cloudRect = numbers(cloudCallout, "Rect");
    expect(cloudRect[2]!).toBeGreaterThan(700);
    expect(cloudRect[3]!).toBeGreaterThan(400);

    const cloudTextBox = await bakeOne({
      kind: "text",
      value: "Cloud box",
      fontSizePx: 14,
      format: {
        borderColor: "#e11d48",
        fillColor: "#ffffff",
        lineStyle: "cloud",
      } as FormatWithLineStyle,
    });
    expect(cloudTextBox.lookup(PDFName.of("BE"), PDFDict).lookup(PDFName.of("S"))?.toString()).toBe("/C");
    expect((appearanceContent(cloudTextBox).match(/ c\n/g) ?? []).length).toBeGreaterThan(10);
  });

  it("expands FreeText Rect and bakes all 3 wrapped lines inside /AP BBox without clipping (#507)", async () => {
    const doc = await PDFDocument.create();
    // Landscape 11x8.5 page (792 x 612 pt), matching the #507 repro sheet.
    doc.addPage([792, 612]);
    // Intentionally supply the old short heightPct (0.07 -> 42.84 pt) to verify
    // PDF export grows /Rect and renders all 3 lines inside BBox even for tight boxes.
    const shortRing = [
      { xPct: 0.25, yPct: 0.3 },
      { xPct: 0.47, yPct: 0.3 },
      { xPct: 0.47, yPct: 0.37 },
      { xPct: 0.25, yPct: 0.37 },
      { xPct: 0.25, yPct: 0.3 },
    ];
    const phrase = "Pass342 made up phrase hello pencil eraser";
    const record: FloorExportAnnotationRecord = {
      id: "00000000-0000-4000-8000-000000000507",
      walkthroughId,
      floorId,
      pageIndex: 0,
      kind: "pen",
      stroke: {
        points: shortRing,
        geometry: { type: "centerline", segments: [shortRing] },
        color: "#000000",
        opacity: 1,
        widthPx: 1,
        text: { kind: "text", value: phrase, fontSizePx: 21.333 },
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

    const rect = numbers(dict, "Rect");
    const rectHeightPt = rect[3]! - rect[1]!;
    // Must grow beyond the 42.84 pt short height so all 3 lines fit at 16 pt.
    expect(rectHeightPt).toBeGreaterThan(60);

    const stream = appearanceContent(dict);
    const tmMatches = [...stream.matchAll(/1 0 0 1 ([-\d.]+) ([-\d.]+) Tm/g)];
    expect(tmMatches).toHaveLength(3);
    for (const match of tmMatches) {
      const baselineY = Number(match[2]);
      expect(baselineY).toBeGreaterThan(3);
      expect(baselineY).toBeLessThan(rectHeightPt);
    }
    // Verify the final word "eraser" is hex-encoded inside the 3rd Tj line.
    const eraserHex = Buffer.from("eraser", "latin1").toString("hex").toUpperCase();
    expect(stream.toUpperCase()).toContain(eraserHex);
  });

  it("fits all 3 wrapped lines inside a callout FreeText without clipping (#507)", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([792, 612]);
    const shortRing = [
      { xPct: 0.4, yPct: 0.3 },
      { xPct: 0.62, yPct: 0.3 },
      { xPct: 0.62, yPct: 0.37 },
      { xPct: 0.4, yPct: 0.37 },
      { xPct: 0.4, yPct: 0.3 },
    ];
    const calloutLeader = [
      { xPct: 0.2, yPct: 0.45 },
      { xPct: 0.38, yPct: 0.335 },
      { xPct: 0.4, yPct: 0.335 },
    ];
    const phrase = "Pass342 made up phrase hello pencil eraser";
    const record: FloorExportAnnotationRecord = {
      id: "00000000-0000-4000-8000-000000000508",
      walkthroughId,
      floorId,
      pageIndex: 0,
      kind: "pen",
      stroke: {
        points: shortRing,
        geometry: { type: "centerline", segments: [shortRing, calloutLeader] },
        color: "#000000",
        opacity: 1,
        widthPx: 1,
        text: { kind: "callout", value: phrase, fontSizePx: 21.333 },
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

    const stream = appearanceContent(dict);
    const tmMatches = [...stream.matchAll(/1 0 0 1 ([-\d.]+) ([-\d.]+) Tm/g)];
    expect(tmMatches.length).toBeGreaterThanOrEqual(3);
    for (const match of tmMatches) {
      expect(Number(match[2])).toBeGreaterThan(4);
    }
    const eraserHex = Buffer.from("eraser", "latin1").toString("hex").toUpperCase();
    expect(stream.toUpperCase()).toContain(eraserHex);
  });
});
