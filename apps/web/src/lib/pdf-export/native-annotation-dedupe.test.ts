import { describe, expect, it } from "vitest";
import { PDFDocument, PDFName, PDFString } from "pdf-lib";
import { removeNativePdfAnnotationByExactName } from "./native-annotation-dedupe";

describe("removeNativePdfAnnotationByExactName", () => {
  it("removes every exact /NM match and preserves similar/object-number names", async () => {
    const document = await PDFDocument.create();
    const page = document.addPage([100, 100]);
    const names = ["annotation-12", "annotation-12", "annotation-123", "12R0"];
    const refs = names.map((name) => document.context.register(document.context.obj({ Type: "Annot", Subtype: "Text", Rect: [0, 0, 1, 1], NM: PDFString.of(name) })));
    const annots = document.context.obj(refs);
    page.node.set(PDFName.of("Annots"), annots);

    expect(removeNativePdfAnnotationByExactName(document, annots, "annotation-12")).toBe(2);
    expect(annots.size()).toBe(2);
    expect(removeNativePdfAnnotationByExactName(document, annots, "12")).toBe(0);
    expect(annots.size()).toBe(2);
  });
});
