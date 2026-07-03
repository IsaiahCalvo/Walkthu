import { describe, expect, it } from "vitest";
import { PDFDocument, PDFName, PDFString } from "pdf-lib";
import type { PDFArray } from "pdf-lib";
import {
  parsePdfAnnotationObjectNumber,
  removeMatchingNativePdfAnnotation,
} from "./native-annotation-dedupe";

describe("parsePdfAnnotationObjectNumber", () => {
  it("extracts the leading numeric part", () => {
    expect(parsePdfAnnotationObjectNumber("12R3")).toBe(12);
    expect(parsePdfAnnotationObjectNumber("obj42")).toBe(42);
    expect(parsePdfAnnotationObjectNumber("7")).toBe(7);
  });
  it("returns null when no number is present", () => {
    expect(parsePdfAnnotationObjectNumber("square")).toBeNull();
    expect(parsePdfAnnotationObjectNumber(null)).toBeNull();
    expect(parsePdfAnnotationObjectNumber(undefined)).toBeNull();
  });
});

async function seedDocWithNames(names: string[]): Promise<{
  doc: PDFDocument;
  annots: PDFArray;
}> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([100, 100]);
  const ctx = doc.context;
  const annots = ctx.obj([]);
  for (const name of names) {
    const ref = ctx.register(
      ctx.obj({
        Type: "Annot",
        Subtype: "Square",
        Rect: [0, 0, 10, 10],
        NM: PDFString.of(name),
      }),
    );
    (annots as unknown as { push: (r: unknown) => void }).push(ref);
  }
  page.node.set(PDFName.of("Annots"), annots);
  return { doc, annots: annots as PDFArray };
}

describe("removeMatchingNativePdfAnnotation", () => {
  it("removes an annotation matched by NM", async () => {
    const { doc, annots } = await seedDocWithNames(["a", "b", "c"]);
    const removed = removeMatchingNativePdfAnnotation(doc, annots, "b");
    expect(removed).toBe(1);
    expect(annots.asArray()).toHaveLength(2);
  });

  it("removes duplicates sharing the same NM", async () => {
    const { doc, annots } = await seedDocWithNames(["dup", "dup", "keep"]);
    const removed = removeMatchingNativePdfAnnotation(doc, annots, "dup");
    expect(removed).toBe(2);
    expect(annots.asArray()).toHaveLength(1);
  });

  it("no-ops when nothing matches", async () => {
    const { doc, annots } = await seedDocWithNames(["a", "b"]);
    expect(removeMatchingNativePdfAnnotation(doc, annots, "z")).toBe(0);
    expect(annots.asArray()).toHaveLength(2);
  });

  it("no-ops on missing inputs", async () => {
    const { doc, annots } = await seedDocWithNames(["a"]);
    expect(removeMatchingNativePdfAnnotation(doc, annots, null)).toBe(0);
    expect(removeMatchingNativePdfAnnotation(doc, null, "a")).toBe(0);
  });
});
