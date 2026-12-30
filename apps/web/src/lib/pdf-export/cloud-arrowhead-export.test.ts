import { describe, expect, it } from "vitest";
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from "pdf-lib";
import { assembleFloorExportAnnotations, type FloorExportAnnotationRecord } from "./assemble-floor-export";
import { cloudCommands, sampleCloudCommands } from "@/lib/markup-geometry/cloud";
import { bakeAnnotationsIntoPdf, type BakeResult } from "./bake-annotations";

const walkthroughId = "00000000-0000-4000-8000-000000000010";
const floorId = "00000000-0000-4000-8000-000000000020";

async function exportOne(stroke: FloorExportAnnotationRecord["stroke"]) {
  const doc = await PDFDocument.create();
  doc.addPage([1000, 500]);
  const record: FloorExportAnnotationRecord = {
    id: "00000000-0000-4000-8000-000000000001",
    walkthroughId,
    floorId,
    pageIndex: 0,
    kind: "pen",
    stroke,
    revision: 1,
    updatedAt: "2026-11-13T00:00:00.000Z",
  } as FloorExportAnnotationRecord;
  const result = (await bakeAnnotationsIntoPdf(
    await doc.save(),
    assembleFloorExportAnnotations([record], floorId),
    { returnAudit: true },
  )) as BakeResult;
  expect(result.audit.written).toBe(1);
  const out = await PDFDocument.load(result.bytes);
  const annots = out.getPage(0).node.lookup(PDFName.of("Annots"), PDFArray);
  const dict = out.context.lookup(annots.get(0)) as PDFDict;
  const ap = dict.lookup(PDFName.of("AP"), PDFDict).lookup(PDFName.of("N")) as PDFRawStream;
  const content = new TextDecoder().decode(decodePDFRawStream(ap).decode());
  return { dict, content };
}

describe("clouds and line endings in exported PDFs", () => {
  it("draws a cloud rectangle with curved crowns", async () => {
    const ring = [
      { xPct: 0.1, yPct: 0.2 },
      { xPct: 0.5, yPct: 0.2 },
      { xPct: 0.5, yPct: 0.6 },
      { xPct: 0.1, yPct: 0.6 },
      { xPct: 0.1, yPct: 0.2 },
    ];
    const { dict, content } = await exportOne({
      points: ring,
      geometry: { type: "centerline", segments: [ring] },
      color: "#c42747",
      opacity: 1,
      widthPx: 2,
      lineStyle: "cloud",
      shape: { kind: "rect" },
    });
    expect(dict.lookup(PDFName.of("Subtype"))?.toString()).toBe("/Square");
    expect(dict.lookup(PDFName.of("BE"), PDFDict).lookup(PDFName.of("S"))?.toString()).toBe("/C");
    expect((content.match(/ c\n/g) ?? []).length).toBeGreaterThan(20);
    // Crowns bulge past the corners, so the box is wider than the 400 pt shape.
    const rect = dict.lookup(PDFName.of("Rect"), PDFArray).asArray().map((n) => Number(n.toString()));
    expect(rect[2]! - rect[0]!).toBeGreaterThan(400);
  });

  it("bulges an open cloud line to the side it shows on screen", async () => {
    const line = [{ xPct: 0.1, yPct: 0.5 }, { xPct: 0.35, yPct: 0.5 }, { xPct: 0.6, yPct: 0.5 }];
    const crowns = cloudCommands("polyline", line.map((p) => ({ x: p.xPct * 1000, y: p.yPct * 500 })), 2, 2, 1)!;
    const shown = sampleCloudCommands(crowns).flat().map((p) => p.y - 250);
    const above = Math.max(...shown.map((y) => -y)) > Math.max(...shown);
    const { dict } = await exportOne({
      points: line,
      geometry: { type: "centerline", segments: [line] },
      color: "#c42747",
      opacity: 1,
      widthPx: 2,
      lineStyle: "cloud",
      shape: { kind: "polyline" },
    });
    const rect = dict.lookup(PDFName.of("Rect"), PDFArray).asArray().map((n) => Number(n.toString()));
    // PDF y runs up: above on screen is above 250 here.
    expect(rect[3]! - 250 > 250 - rect[1]!).toBe(above);
  });

  it("draws a line's endings and names them for other PDF apps", async () => {
    const line = [
      { xPct: 0.1, yPct: 0.5 },
      { xPct: 0.6, yPct: 0.5 },
    ];
    const { dict, content } = await exportOne({
      points: line,
      geometry: { type: "centerline", segments: [line] },
      color: "#000000",
      opacity: 1,
      widthPx: 2,
      shape: { kind: "line", arrowheadStyle: "solidTriangle", startArrowheadStyle: "openCircle" },
    });
    expect(dict.lookup(PDFName.of("Subtype"))?.toString()).toBe("/Line");
    expect(dict.lookup(PDFName.of("LE"), PDFArray).asArray().map(String)).toEqual(["/Circle", "/ClosedArrow"]);
    expect(dict.lookup(PDFName.of("L"), PDFArray).asArray().map((n) => Number(n.toString()))).toEqual([100, 250, 600, 250]);
    expect(content).toContain("h\nf");
  });

  it("keeps a plain line as a PDF line", async () => {
    const line = [
      { xPct: 0.1, yPct: 0.5 },
      { xPct: 0.6, yPct: 0.5 },
    ];
    const { dict } = await exportOne({
      points: line,
      geometry: { type: "centerline", segments: [line] },
      color: "#000000",
      opacity: 1,
      widthPx: 2,
      shape: { kind: "line" },
    });
    expect(dict.lookup(PDFName.of("Subtype"))?.toString()).toBe("/Line");
  });

  it("exports a filled rectangle as a rectangle with its own fill opacity", async () => {
    const ring = [
      { xPct: 0.1, yPct: 0.2 },
      { xPct: 0.5, yPct: 0.2 },
      { xPct: 0.5, yPct: 0.6 },
      { xPct: 0.1, yPct: 0.6 },
      { xPct: 0.1, yPct: 0.2 },
    ];
    const { dict, content } = await exportOne({
      points: ring,
      geometry: { type: "centerline", segments: [ring] },
      color: "#000000",
      opacity: 1,
      widthPx: 2,
      shape: { kind: "rect", fillColor: "#ff0000", fillOpacity: 0.3 },
    });
    expect(dict.lookup(PDFName.of("Subtype"))?.toString()).toBe("/Square");
    expect(dict.lookup(PDFName.of("IC"), PDFArray).asArray().map((n) => Number(n.toString()))).toEqual([1, 0, 0]);
    expect(content).toMatch(/\bB\n|\bb\n|\nB$|\nb$|\nB\n/);
    const gs = await extGState(dict);
    expect(gs.ca).toBeCloseTo(0.3);
    expect(gs.CA).toBeCloseTo(1);
  });

  it("gives a rectangle square corners, filled or not, and other shapes round ones", async () => {
    const ring = [
      { xPct: 0.1, yPct: 0.2 },
      { xPct: 0.5, yPct: 0.2 },
      { xPct: 0.5, yPct: 0.6 },
      { xPct: 0.1, yPct: 0.6 },
      { xPct: 0.1, yPct: 0.2 },
    ];
    const draw = async (shape: NonNullable<FloorExportAnnotationRecord["stroke"]["shape"]>) =>
      (await exportOne({
        points: ring,
        geometry: { type: "centerline", segments: [ring] },
        color: "#c42747",
        opacity: 1,
        widthPx: 8,
        shape,
      })).content;
    const plain = await draw({ kind: "rect" });
    expect(plain).toContain("\n0 j");
    expect(plain).toMatch(/ l\ns(\n|$)/);
    expect(await draw({ kind: "rect", fillColor: "#ffffff" })).toContain("\n0 j");
    expect(await draw({ kind: "polygon" })).toContain("\n1 j");
  });

  it("fills the inside of a cloud before drawing its crowns", async () => {
    const ring = [
      { xPct: 0.1, yPct: 0.2 },
      { xPct: 0.5, yPct: 0.2 },
      { xPct: 0.5, yPct: 0.6 },
      { xPct: 0.1, yPct: 0.6 },
      { xPct: 0.1, yPct: 0.2 },
    ];
    const { dict, content } = await exportOne({
      points: ring,
      geometry: { type: "centerline", segments: [ring] },
      color: "#000000",
      opacity: 1,
      widthPx: 2,
      lineStyle: "cloud",
      shape: { kind: "rect", fillColor: "#00ff00", fillOpacity: 0.6 },
    });
    expect(dict.lookup(PDFName.of("Subtype"))?.toString()).toBe("/Square");
    expect(dict.lookup(PDFName.of("IC"), PDFArray).asArray().map((n) => Number(n.toString()))).toEqual([0, 1, 0]);
    const fillAt = content.indexOf("0 1 0 rg");
    expect(fillAt).toBeGreaterThan(-1);
    expect(content.indexOf("\nf\n")).toBeGreaterThan(fillAt);
    expect(content.lastIndexOf("\nS")).toBeGreaterThan(content.indexOf("\nf\n"));
    const gs = await extGState(dict);
    expect(gs.ca).toBeCloseTo(0.6);
  });
});

async function extGState(dict: PDFDict) {
  const ap = dict.lookup(PDFName.of("AP"), PDFDict).lookup(PDFName.of("N")) as PDFRawStream;
  const gs0 = ap.dict
    .lookup(PDFName.of("Resources"), PDFDict)
    .lookup(PDFName.of("ExtGState"), PDFDict)
    .lookup(PDFName.of("GS0"), PDFDict);
  return {
    CA: Number(gs0.lookup(PDFName.of("CA"))?.toString()),
    ca: Number(gs0.lookup(PDFName.of("ca"))?.toString()),
  };
}
