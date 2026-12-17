import { describe, expect, it } from "vitest";
import { annotationOperationRanges } from "./pdf-imported-annotation-rendering";
import {
  mapPdfAnnotation,
  type RawPdfAnnotation,
} from "./pdf-imported-annotations";

function pdfStream(dictionary: string, contents: string) {
  return `<< ${dictionary} /Length ${contents.length} >>\nstream\n${contents}\nendstream`;
}

function buildPdf(objects: string[]) {
  const encoder = new TextEncoder();
  let body = "%PDF-1.7\n";
  const offsets = [0];
  for (let index = 0; index < objects.length; index += 1) {
    offsets.push(encoder.encode(body).length);
    body += `${index + 1} 0 obj\n${objects[index]}\nendobj\n`;
  }
  const xrefOffset = encoder.encode(body).length;
  body += `xref\n0 ${objects.length + 1}\n`;
  body += "0000000000 65535 f \n";
  for (const offset of offsets.slice(1)) {
    body += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\n`;
  body += `startxref\n${xrefOffset}\n%%EOF\n`;
  return encoder.encode(body);
}

describe("imported PDF annotation fixtures", () => {
  it("finds exact source ids for an appearance stream and synthesized Ink", async () => {
    const appearance = "q 1 0 0 rg 0 0 50 30 re f Q";
    const pdfBytes = buildPdf([
      "<< /Type /Catalog /Pages 2 0 R >>",
      "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /CropBox [0 0 200 180] /Rotate 90 /Contents 4 0 R /Annots [5 0 R 7 0 R] >>",
      pdfStream("", "q Q"),
      "<< /Type /Annot /Subtype /FreeText /Rect [10 10 60 40] /Contents (Appearance stream) /AP << /N 6 0 R >> >>",
      pdfStream("/Type /XObject /Subtype /Form /FormType 1 /BBox [0 0 50 30] /Resources << >>", appearance),
      "<< /Type /Annot /Subtype /Ink /Rect [80 80 140 140] /InkList [[85 85 100 120 135 90]] /C [0 0 1] /BS << /W 3 >> >>",
    ]);
    const { AnnotationMode, getDocument } = await import(
      "pdfjs-dist-v5/legacy/build/pdf.mjs"
    );
    const document = await getDocument({ data: pdfBytes }).promise;
    try {
      const page = await document.getPage(1);
      const annotations = await page.getAnnotations({ intent: "display" });
      const operatorList = await page.getOperatorList({
        intent: "display",
        annotationMode: AnnotationMode.ENABLE,
      });
      const ranges = annotationOperationRanges(
        operatorList.fnArray,
        operatorList.argsArray,
      );

      expect(annotations.map((annotation) => annotation.id)).toEqual([
        "5R",
        "7R",
      ]);
      expect(annotations.map((annotation) => annotation.hasAppearance)).toEqual([
        true,
        false,
      ]);
      expect(Array.from(ranges.keys())).toEqual(["5R", "7R"]);
      const viewport = page.getViewport({ scale: 96 / 72 });
      const mapped = mapPdfAnnotation(
        annotations[0] as RawPdfAnnotation,
        0,
        page,
        "floor-rotated:0",
        96 / 72,
      );
      expect(mapped).toMatchObject({ id: "5R" });
      expect(mapped!.left).toBeGreaterThanOrEqual(0);
      expect(mapped!.top).toBeGreaterThanOrEqual(0);
      expect(mapped!.left + mapped!.width).toBeLessThanOrEqual(viewport.width);
      expect(mapped!.top + mapped!.height).toBeLessThanOrEqual(viewport.height);
    } finally {
      await document.destroy();
    }
  });
});
