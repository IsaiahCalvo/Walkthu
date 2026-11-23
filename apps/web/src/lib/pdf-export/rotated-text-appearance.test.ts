import { describe, it, expect } from "vitest";
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRawStream,
  PDFHexString,
  decodePDFRawStream,
} from "pdf-lib";
import { transformStroke } from "@/components/viewer/selection/stroke-selection-model";
import { mapSourceAnnotation } from "./annotation-mapping";
import { bakeAnnotationsIntoPdf } from "./bake-annotations";
import type { CanonicalAnnotationStroke } from "@/lib/annotation-mutation";

describe("rotated text export", () => {
  it("reopens with its contents and the same 37-degree text appearance", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([600, 800]);
    const ring = [
      [0.2, 0.3],
      [0.5, 0.3],
      [0.5, 0.4],
      [0.2, 0.4],
      [0.2, 0.3],
    ].map(([xPct, yPct]) => ({ xPct: xPct!, yPct: yPct! }));
    const original: CanonicalAnnotationStroke = {
      points: ring,
      geometry: { type: "centerline", segments: [ring] },
      color: "#123456",
      opacity: 0.75,
      widthPx: 2,
      text: {
        kind: "text",
        value: "Rotation QA",
        fontSizePx: 16,
        format: { bold: true, underline: true },
      },
    };
    const stroke = transformStroke(
      original,
      { kind: "rotate", angleDeg: 37, cx: 210, cy: 280 },
      600,
      800,
    ) as CanonicalAnnotationStroke;
    const annotation = mapSourceAnnotation({ id: "text", kind: "pen", stroke });
    const bytes = await bakeAnnotationsIntoPdf(await doc.save(), {
      1: annotation,
    });
    if (!(bytes instanceof Uint8Array)) throw new Error("Expected PDF bytes");
    const output = await PDFDocument.load(bytes);
    const items = output.getPage(0).node.lookup(PDFName.of("Annots"), PDFArray);
    const mark = items.lookup(0, PDFDict);
    expect(mark.lookup(PDFName.of("Subtype"), PDFName).toString()).toBe("/FreeText");
    expect(mark.lookup(PDFName.of("Contents"), PDFHexString).decodeText()).toBe(
      "Rotation QA",
    );
    const ap = mark
      .lookup(PDFName.of("AP"), PDFDict)
      .lookup(PDFName.of("N"));
    if (!(ap instanceof PDFRawStream)) throw new Error("Expected a Form appearance");
    const commands = new TextDecoder().decode(decodePDFRawStream(ap).decode());
    const matrix = commands.split(" cm")[0]!.split(" ").slice(1).map(Number);
    expect((Math.atan2(-matrix[1]!, matrix[0]!) * 180) / Math.PI).toBeCloseTo(
      37,
      2,
    );
    expect(commands).toContain(" Tj ET");
    expect(commands).toContain(" l S");
  });
});
