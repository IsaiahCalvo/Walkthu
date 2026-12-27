import { PDFArray, PDFDict, PDFDocument, PDFName } from "pdf-lib";
import { expect, it } from "vitest";
import { bakeAnnotationsIntoPdf } from "./bake-annotations";
import { assembleFloorExportAnnotations } from "./assemble-floor-export";

/** A page with a highlight and a link of its own. */
async function markedPdf() {
  const doc = await PDFDocument.create();
  const page = doc.addPage([720, 720]);
  const mark = (Subtype: string) => doc.context.register(doc.context.obj({ Type: "Annot", Subtype, Rect: [72, 72, 144, 144] }));
  page.node.set(PDFName.of("Annots"), doc.context.obj([mark("Highlight"), mark("Link")]));
  return doc.save();
}

async function kinds(bytes: Uint8Array) {
  const doc = await PDFDocument.load(bytes);
  const annots = doc.getPage(0).node.lookupMaybe(PDFName.of("Annots"), PDFArray);
  return (annots?.asArray() ?? []).map((ref) => String((doc.context.lookup(ref) as PDFDict).get(PDFName.of("Subtype"))));
}

it("leaves the file's own marks out when the default layer is hidden, and keeps its links", async () => {
  const none = assembleFloorExportAnnotations([], "floor");
  const bake = async (noFileMarks: boolean) => {
    const out = await bakeAnnotationsIntoPdf(await markedPdf(), none, { pageLayout: { floorId: "floor", assetId: "asset", order: [], noFileMarks } });
    return kinds("bytes" in out ? out.bytes : out);
  };
  expect(await bake(false)).toEqual(["/Highlight", "/Link"]);
  expect(await bake(true)).toEqual(["/Link"]);
});
