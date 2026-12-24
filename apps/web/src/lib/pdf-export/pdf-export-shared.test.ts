import { PDFDocument, PDFName, PDFString, type PDFDict, type PDFHexString } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { annotationName, cssPixelsToPdfPoints, writeMarkWords } from "./pdf-export-shared";

describe("PDF export shared units and identity", () => {
  it("converts CSS px at 96dpi to PDF points at 72dpi", () => {
    expect(cssPixelsToPdfPoints(1)).toBe(0.75);
    expect(cssPixelsToPdfPoints(8)).toBe(6);
    expect(cssPixelsToPdfPoints(500)).toBe(150);
  });

  it("requires deterministic annotation names", () => {
    expect(annotationName("saved-id")).toBe("saved-id");
    expect(() => annotationName("")).toThrow(/required/i);
  });

  it("writes a mark's Subject and Note, and leaves a mark that already says something", async () => {
    const pdf = await PDFDocument.create();
    const read = (contents?: string) => {
      const mark = pdf.context.obj({}) as PDFDict;
      if (contents) mark.set(PDFName.of("Contents"), PDFString.of(contents));
      writeMarkWords(mark, { subject: "Fire door", note: "Check the hinge" });
      return ["Subj", "Contents"].map((key) => (mark.lookup(PDFName.of(key)) as PDFHexString | PDFString).decodeText());
    };
    expect(read()).toEqual(["Fire door", "Check the hinge"]);
    expect(read("12 ft")).toEqual(["Fire door", "12 ft"]);
  });
});
