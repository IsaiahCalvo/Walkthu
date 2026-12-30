import { describe, expect, it } from "vitest";
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFString } from "pdf-lib";
import { appendAddedExportPages } from "../pdf-export/page-layout-export";
import { copyPageAlone } from "./copy-page-alone";

/** Two plans whose Furniture layer the architect switched off. */
async function plans() {
  const doc = await PDFDocument.create();
  const layer = (name: string) => doc.context.register(doc.context.obj({ Type: "OCG", Name: PDFString.of(name) }));
  const [furniture, data] = [layer("Furniture"), layer("Data")];
  for (const words of ["One", "Two"]) {
    const page = doc.addPage([400, 300]);
    page.drawText(words, { x: 20, y: 20 });
    page.node.Resources()!.set(PDFName.of("Properties"), doc.context.obj({ MC0: furniture, MC1: data }));
  }
  doc.catalog.set(PDFName.of("OCProperties"), doc.context.obj({ OCGs: [furniture, data], D: { OFF: [furniture] } }));
  return PDFDocument.load(await doc.save());
}

/** For each page, the names of the layers a reader starts hidden. */
function hiddenOn(doc: PDFDocument): string[][] {
  const view = doc.catalog.lookupMaybe(PDFName.of("OCProperties"), PDFDict)?.lookupMaybe(PDFName.of("D"), PDFDict);
  const off = (view?.lookupMaybe(PDFName.of("OFF"), PDFArray)?.asArray() ?? []).map(String);
  return doc.getPages().map((page) =>
    page.node.Resources()!.lookup(PDFName.of("Properties"), PDFDict).values().filter((ref) => off.includes(String(ref)))
      .map((ref) => doc.context.lookup(ref, PDFDict).lookup(PDFName.of("Name"), PDFString).decodeText()),
  );
}

describe("a plan's hidden layers (KAL-1055)", () => {
  it("stay hidden in a page sent on its own", async () => {
    const from = await plans();
    for (const index of [0, 1]) {
      const to = await PDFDocument.create();
      await copyPageAlone(from, to, index);
      expect(hiddenOn(await PDFDocument.load(await to.save()))).toEqual([["Furniture"]]);
    }
  });

  it("stay hidden on a copied page in an exported PDF", async () => {
    const doc = await plans();
    const at = { floorId: "f", assetId: "a" };
    const order = [{ ...at, pageIndex: 0 }, { ...at, pageIndex: 1_000_001, sourcePageIndex: 0 }, { ...at, pageIndex: 1 }];
    const placed = await appendAddedExportPages(doc, { ...at, order }, order.map((page) => page.pageIndex));
    expect(placed.size).toBe(1);
    expect(hiddenOn(await PDFDocument.load(await doc.save()))).toEqual([["Furniture"], ["Furniture"], ["Furniture"]]);
  });
});
