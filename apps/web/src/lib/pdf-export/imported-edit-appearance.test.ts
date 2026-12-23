import { describe, expect, it } from "vitest";
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, PDFString, decodePDFRawStream } from "pdf-lib";
import { mapPdfAnnotation } from "@/components/viewer/pdf-imported-annotations";
import { readOriginalBoxPaint } from "@/components/viewer/pdf-imported-shape-source-paint";
import { readImportedShapeFrame } from "../imported-shape-frame";
import { applyImportedPdfAnnotationEdits } from "./imported-edit-bake";
import type { ConfirmedImportedPdfAnnotationEdit } from "./imported-edit-snapshot";

const key = PDFName.of;
const box = { leftPct: .1, topPct: .35, widthPct: .8, heightPct: .3 };
async function fixture(subtype: "Circle" | "Square") {
  const doc = await PDFDocument.create();
  const page = doc.addPage([200, 200]);
  const form = doc.context.register(doc.context.flateStream("0.3 g 13 5 60 20 re f", {
    Type: "XObject", Subtype: "Form", BBox: [10, 2, 80, 40], Resources: {},
  }));
  const target = doc.context.register(doc.context.obj({
    Type: "Annot", Subtype: subtype, Rect: [20, 70, 180, 130], Contents: PDFString.of("Existing comment"),
    F: 4, C: [0, 0, 1], AP: { N: form, R: form },
  }));
  const untouched = doc.context.register(doc.context.obj({
    Type: "Annot", Subtype: "Stamp", Rect: [2, 2, 16, 16], AP: { N: form },
  }));
  page.node.set(key("Annots"), doc.context.obj([target, untouched]));
  const edit: ConfirmedImportedPdfAnnotationEdit = {
    walkthroughId: "", assetId: "", floorId: "", sourceAssetId: "", sourceId: target.objectNumber + "R",
    box, hidden: false, rotationDeg: 0, pageIndex: 0, revision: 1, updatedAt: "2026-11-19T10:00:00Z",
  };
  return { doc, target, form, edit };
}

describe("imported shape paint", () => {
  it.each(["Square", "Circle"] as const)("paints the %s with the saved color, width, dash, and separate stroke and fill alpha", async subtype => {
    const { doc, target, form, edit } = await fixture(subtype);
    applyImportedPdfAnnotationEdits(doc, [{ ...edit, style: {
      color: "#ff0000", fillColor: "#0000ff", widthPx: 8, lineStyle: "dashed", opacity: .5, fillOpacity: .25,
    } }]);
    const bytes = await doc.save();
    const reopened = await PDFDocument.load(bytes);
    const shape = reopened.context.lookup(target, PDFDict);
    expect(shape.lookup(key("Contents"))).toEqual(PDFString.of("Existing comment"));
    expect(shape.lookup(key("C"))?.toString()).toBe("[ 1 0 0 ]");
    expect(shape.lookup(key("IC"))?.toString()).toBe("[ 0 0 1 ]");
    expect(shape.lookup(key("CA"))?.toString()).toBe("0.5");
    const border = shape.lookup(key("BS"), PDFDict);
    expect(border.lookup(key("W"))?.toString()).toBe("6");
    expect(border.lookup(key("D"))?.toString()).toBe("[ 18 12 ]");
    const ap = shape.lookup(key("AP"), PDFDict);
    expect(ap.get(key("R"))).toEqual(ap.get(key("N")));
    const annots = reopened.getPage(0).node.lookup(key("Annots"), PDFArray);
    const stamp = annots.lookup(1, PDFDict);
    expect(stamp.lookup(key("AP"), PDFDict).get(key("N"))).toEqual(form);
    expect(Buffer.from(decodePDFRawStream(reopened.context.lookup(form) as PDFRawStream).decode()).toString())
      .toBe("0.3 g 13 5 60 20 re f");

    const pdfjs = await import("pdfjs-dist-v5/legacy/build/pdf.mjs");
    const rendered = await pdfjs.getDocument({ data: bytes }).promise;
    try {
      const page = await rendered.getPage(1);
      const viewport = page.getViewport({ scale: 2 });
      const factory = rendered.canvasFactory as {
        create(w: number, h: number): { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D };
      };
      const { canvas, context } = factory.create(viewport.width, viewport.height);
      await page.render({ canvas, viewport }).promise;
      const pixel = (x: number, y: number) => Array.from(context.getImageData(x * 2, y * 2, 1, 1).data).slice(0, 3);
      expect(pixel(100, 100)).toEqual([192, 192, 255]);
      expect(pixel(100, 63)).toEqual([255, 255, 255]);
      if (subtype === "Square") {
        const top = Array.from({ length: 140 }, (_, i) => pixel(30 + i, 71));
        const borderPixels = top.filter(([r, g, b]) => r! > 250 && g! >= 125 && g! <= 129 && b === g);
        const gapPixels = top.filter(([r, g, b]) => r === 255 && g === 255 && b === 255);
        expect(borderPixels.length).toBeGreaterThan(60);
        expect(gapPixels.length).toBeGreaterThan(20);
        expect(pixel(24, 82)[2]).toBeLessThan(250);
        expect(pixel(27, 82)).toEqual([192, 192, 255]);
      } else {
        expect(pixel(22, 72)).toEqual([255, 255, 255]);
      }
    } finally { await rendered.destroy(); }
  });

  it.each([
    // A 6 pt line: Survey's runs three times over (KAL-995).
    ["Square", "longDash", [39, 18]],
    ["Circle", "longDash", [39, 18]],
    ["Square", "dashDot", [33, 12, 6, 12]],
    ["Circle", "dashDot", [33, 12, 6, 12]],
  ] as const)("keeps the Survey pattern on a turned %s with %s after export and reimport", async (subtype, lineStyle, runs) => {
    const { doc, edit, target } = await fixture(subtype);
    // PDF.js synthesizes an appearance for an otherwise valid ellipse without /AP.
    if (subtype === "Circle") doc.context.lookup(target, PDFDict).delete(key("AP"));
    const pdfjs = await import("pdfjs-dist-v5/legacy/build/pdf.mjs");
    applyImportedPdfAnnotationEdits(doc, [{ ...edit, rotationDeg: 37, style: { lineStyle, widthPx: 8 } }]);
    const parsed = await pdfjs.getDocument({ data: await doc.save() }).promise;
    try {
      const page = await parsed.getPage(1);
      const [annotation] = await page.getAnnotations();
      const mapped = mapPdfAnnotation(annotation, 0, page, "page", 2);
      expect(annotation.borderStyle.dashArray).toEqual(runs);
      expect(mapped?.metadata.lineStyle).toBe(lineStyle);
      const ops = await page.getOperatorList();
      const begin = ops.fnArray.indexOf(pdfjs.OPS.beginAnnotation);
      const end = ops.fnArray.indexOf(pdfjs.OPS.endAnnotation, begin);
      expect(ops.argsArray.slice(begin, end)).toContainEqual([runs, 0]);
      expect(readOriginalBoxPaint(ops, begin, end).lineStyle).toBe(lineStyle);
    } finally { await parsed.destroy(); }
  });

  it("restyles a turned circle twice and preserves its editable frame and center on reopen", async () => {
    const { doc, edit } = await fixture("Circle");
    let bytes: Uint8Array = await doc.save();
    const pdfjs = await import("pdfjs-dist-v5/legacy/build/pdf.mjs");
    for (const rotationDeg of [37, 81]) {
      const reopened = await PDFDocument.load(bytes);
      applyImportedPdfAnnotationEdits(reopened, [{ ...edit, rotationDeg, style: {
        color: "#3f3", fillColor: "none", lineStyle: "cloud", widthPx: 2,
      } }]);
      bytes = await reopened.save();
      const parsed = await pdfjs.getDocument({ data: bytes.slice() }).promise;
      try {
        const page = await parsed.getPage(1);
        const [annotation] = await page.getAnnotations();
        const viewport = page.getViewport({ scale: 1 });
        const [x1, y1, x2, y2] = viewport.convertToViewportRectangle(annotation.rect);
        const ops = await page.getOperatorList();
        const frame = readImportedShapeFrame(ops, ops.fnArray.indexOf(pdfjs.OPS.beginAnnotation), {
          left: Math.min(x1!, x2!), top: Math.min(y1!, y2!), width: Math.abs(x2! - x1!), height: Math.abs(y2! - y1!),
        }, 0);
        expect(frame).toEqual({ left: expect.closeTo(20), top: expect.closeTo(70), width: expect.closeTo(160),
          height: expect.closeTo(60), rotation: expect.closeTo(rotationDeg) });
        expect(ops.argsArray).toContainEqual([{ name: "WalkthruCloud" }]);
      } finally { await parsed.destroy(); }
    }
  });
});
