import { AnnotationMode, OPS, getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { describe, expect, it } from "vitest";

function embeddedInkPdf(): Uint8Array {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R /Annots [6 0 R] >>",
    stream(
      "q 0.75 0.85 1 rg 0 0 300 200 re f Q\nBT /F1 12 Tf 40 100 Td (UNDER ANNOTATION) Tj ET",
    ),
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Type /Annot /Subtype /Ink /Rect [35 85 180 120] /InkList [[40 100 170 100]] /C [1 0 0] /BS << /W 4 >> /CA 1 /Contents (Ink without AP) >>",
  ];
  let pdf = "%PDF-1.7\n";
  const offsets = [0];
  for (let index = 0; index < objects.length; index += 1) {
    offsets.push(new TextEncoder().encode(pdf).length);
    pdf += `${index + 1} 0 obj\n${objects[index]}\nendobj\n`;
  }
  const xrefOffset = new TextEncoder().encode(pdf).length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (const offset of offsets.slice(1)) {
    pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}

function stream(contents: string): string {
  return `<< /Length ${new TextEncoder().encode(contents).length} >>\nstream\n${contents}\nendstream`;
}

describe("PDF.js imported annotation render contract", () => {
  it("renders a fallback Ink appearance even when hasAppearance is false", async () => {
    const document = await getDocument({ data: embeddedInkPdf() }).promise;
    const page = await document.getPage(1);
    const annotations = await page.getAnnotations({ intent: "display" });
    expect(annotations).toHaveLength(1);
    expect(annotations[0]).toMatchObject({ subtype: "Ink", hasAppearance: false });

    const enabled = await page.getOperatorList({
      intent: "display",
      annotationMode: AnnotationMode.ENABLE,
    });
    const disabled = await page.getOperatorList({
      intent: "display",
      annotationMode: AnnotationMode.DISABLE,
    });

    expect(enabled.fnArray).toContain(OPS.beginAnnotation);
    expect(disabled.fnArray).not.toContain(OPS.beginAnnotation);
    await document.destroy();
  });
});
