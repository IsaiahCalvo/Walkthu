import { PDFDocument, PDFName, PDFRawStream, PDFString, decodePDFRawStream } from "pdf-lib";
import { expect, it } from "vitest";
import { bakeAnnotationsIntoPdf } from "./bake-annotations";

const name = (value: string) => PDFName.of(value);

it("shows a place another app marked for redaction as an outline, never as a box over words still in the file", async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([200, 200]);
  const { context } = doc;
  const blackBox = context.register(context.stream("0 g 0 0 100 20 re f", { Type: "XObject", Subtype: "Form", BBox: [0, 0, 100, 20] }));
  page.node.addAnnot(context.register(context.obj({
    Type: "Annot", Subtype: "Redact", Rect: [10, 10, 110, 30], IC: [0, 0, 0],
    Contents: PDFString.of("the secret"), OverlayText: PDFString.of("GONE"), AP: { N: blackBox },
  })));
  page.node.addAnnot(context.register(context.obj({ Type: "Annot", Subtype: "Redact", Rect: [10, 50, 110, 70] })));

  const out = await PDFDocument.load(await bakeAnnotationsIntoPdf(await doc.save(), {}) as Uint8Array);
  const marks = out.getPage(0).node.Annots()!.asArray().map((ref) => out.context.lookup(ref) as unknown as { lookup: (key: PDFName) => never; get: (key: PDFName) => unknown });
  expect(marks).toHaveLength(2);
  for (const mark of marks) {
    for (const key of ["Contents", "OverlayText", "IC"]) expect(mark.get(name(key))).toBeUndefined();
    const look = (mark.lookup(name("AP")) as { lookup: (key: PDFName) => unknown }).lookup(name("N")) as PDFRawStream;
    const drawn = new TextDecoder().decode(decodePDFRawStream(look).decode());
    expect(drawn).toMatch(/ RG\n1 w\n.* re S/);
    expect(drawn).not.toMatch(/\bf\b/);
  }
});
