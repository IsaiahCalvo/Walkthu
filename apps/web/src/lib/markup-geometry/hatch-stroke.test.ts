import { describe, expect, it } from "vitest";
import { PDFArray, PDFDict, PDFDocument, PDFName } from "pdf-lib";
import { bakeAnnotationsIntoPdf, type BakeResult } from "@/lib/pdf-export/bake-annotations";
import { normalizeAnnotationStroke } from "@/lib/annotation-mutation";
import { mapSourceAnnotation } from "@/lib/pdf-export/annotation-mapping";
import { restyledStroke, shapeDraftStroke } from "@/components/viewer/stroke-layer/shape-geometry";
import { strokeHatchSegments } from "@/components/viewer/stroke-layer/hatch-path";

const ring = [
  { xPct: 0.1, yPct: 0.1 },
  { xPct: 0.5, yPct: 0.1 },
  { xPct: 0.5, yPct: 0.5 },
  { xPct: 0.1, yPct: 0.5 },
  { xPct: 0.1, yPct: 0.1 },
];
const rect = {
  points: ring,
  geometry: { type: "centerline" as const, segments: [ring] },
  color: "#ff0000",
  opacity: 1,
  widthPx: 2,
  shape: { kind: "rect" as const, hatch: "diagonal" as const },
};

describe("hatch fill and groups on saved marks", () => {
  it("accepts a hatch on a rect, ellipse or polygon only", () => {
    expect(normalizeAnnotationStroke(rect)).toMatchObject({ ok: true, value: { shape: { hatch: "diagonal" } } });
    expect(normalizeAnnotationStroke({ ...rect, shape: { kind: "rect", hatch: "dots" } }).ok).toBe(false);
    const line = [ring[0]!, ring[1]!];
    expect(
      normalizeAnnotationStroke({
        ...rect,
        points: line,
        geometry: { type: "centerline", segments: [line] },
        shape: { kind: "line", hatch: "grid" },
      }).ok,
    ).toBe(false);
  });

  it("accepts a uuid group id and stores it lowercase", () => {
    const groupId = "0B7F3C1E-1234-4ABC-8DEF-0123456789AB";
    expect(normalizeAnnotationStroke({ ...rect, groupId })).toMatchObject({
      ok: true,
      value: { groupId: groupId.toLowerCase() },
    });
    expect(normalizeAnnotationStroke({ ...rect, groupId: "g1" }).ok).toBe(false);
  });

  it("draws a new rect with the tool's hatch, and changes or clears it later", () => {
    const drawn = shapeDraftStroke({
      tool: "shape-rect",
      start: { xPct: 0.1, yPct: 0.1 },
      end: { xPct: 0.4, yPct: 0.4 },
      constrain: false,
      pageWidth: 1000,
      pageHeight: 800,
      color: "#000000",
      widthPx: 2,
      hatch: "grid",
    })!;
    expect(drawn.shape?.hatch).toBe("grid");
    expect(restyledStroke(drawn, { hatch: "vertical" }).shape?.hatch).toBe("vertical");
    expect(restyledStroke(drawn, { hatch: "none" }).shape).toEqual({ kind: "rect" });
  });

  it("lays lines about 6 pt apart inside the shape", () => {
    const vertical = { ...rect, shape: { kind: "rect" as const, hatch: "vertical" as const } };
    // 0.4 of a 100 pt page is 40 pt, less a 1.5 pt border: seven even gaps, so six lines.
    const lines = strokeHatchSegments(vertical, 100, 100);
    expect(lines.length).toBe(6);
    for (const [a, b] of lines) {
      expect(a.xPct).toBeCloseTo(b.xPct, 6);
      expect(Math.min(a.yPct, b.yPct)).toBeGreaterThanOrEqual(0.1 - 1e-6);
      expect(Math.max(a.yPct, b.yPct)).toBeLessThanOrEqual(0.5 + 1e-6);
    }
  });

  it("turns the lines with a turned shape, on the page and in the PDF", () => {
    const turned = { ...rect, rotationDeg: 90, shape: { kind: "rect" as const, hatch: "vertical" as const } };
    for (const [a, b] of strokeHatchSegments(turned, 100, 100)) expect(a.yPct).toBeCloseTo(b.yPct, 5);
    const saved = normalizeAnnotationStroke({ ...turned, lineStyle: "cloud" });
    if (!saved.ok) throw new Error("invalid");
    expect(mapSourceAnnotation({ id: "m1", kind: "pen", stroke: saved.value }).at(-1)).toMatchObject({
      hatch: "vertical",
      hatchShape: { turnDeg: 90, borderPt: 1.5, cloud: { kind: "rect" } },
    });
  });

  it("exports the hatch as its own line mark over the shape", async () => {
    const stroke = normalizeAnnotationStroke(rect);
    if (!stroke.ok) throw new Error("invalid");
    const mapped = mapSourceAnnotation({ id: "m1", kind: "pen", stroke: stroke.value });
    expect(mapped.at(-1)).toMatchObject({ type: "ink", id: "m1:hatch", hatch: "diagonal" });

    const doc = await PDFDocument.create();
    doc.addPage([1000, 500]);
    const result = (await bakeAnnotationsIntoPdf(await doc.save(), { 1: mapped }, { returnAudit: true })) as BakeResult;
    expect(result.audit.written).toBe(2);
    const out = await PDFDocument.load(result.bytes);
    const annots = out.getPage(0).node.lookup(PDFName.of("Annots"), PDFArray);
    const hatch = out.context.lookup(annots.get(1)) as PDFDict;
    expect(hatch.lookup(PDFName.of("Subtype"))?.toString()).toBe("/Ink");
    // 400 x 200 pt square, diagonal lines 6 pt apart: dozens of lines.
    expect(hatch.lookup(PDFName.of("InkList"), PDFArray).size()).toBeGreaterThan(30);
  });
});
