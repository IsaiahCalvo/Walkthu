import { PDFDocument, PDFName, PDFString } from "pdf-lib";
import { expect, it } from "vitest";
import { bakeAnnotationsIntoPdf, type BakeResult } from "./bake-annotations";
import { joinPlanPdfs } from "./join-plans";
import { readPageNames, writePageNames } from "./page-names";

/** Pages told apart by their width, with the file's own page names. */
async function named(widths: number[], nums: unknown[]) {
  const doc = await PDFDocument.create();
  widths.forEach((width) => doc.addPage([width, 100]));
  doc.catalog.set(PDFName.of("PageLabels"), doc.context.obj({ Nums: nums as never[] }));
  return doc;
}
const sheets = (...names: string[]) => names.flatMap((name, index) => [index, { P: PDFString.of(name) }]);
const read = async (bytes: Uint8Array) => {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((page, index) => [page.getWidth(), readPageNames(doc)?.[index] ?? null]);
};
const own = (pageIndex: number, extra = {}) => ({ floorId: "f", assetId: "a", pageIndex, ...extra });

it("reads names by number, letter, prefix and start, and none in a file that only counts", async () => {
  const doc = await named([1, 2, 3, 4, 5, 6, 7], [0, { S: "r", St: 3 }, 2, { S: "D", P: PDFString.of("A-"), St: 101 }, 4, { S: "A", St: 27 }, 5, { P: PDFString.of("Key") }, 6, { S: "D", St: 7 }]);
  expect(readPageNames(doc)).toEqual(["iii", "iv", "A-101", "A-102", "AA", "Key", null]);
  expect(readPageNames(await named([1, 2], [0, { S: "D" }]))).toBeNull();
  expect(readPageNames(await PDFDocument.create())).toBeNull();
});

it("a page without a name goes by its number, not by the name before it", async () => {
  const doc = await named([1, 2, 3, 4], []);
  writePageNames(doc, ["A-101", null]);
  expect(readPageNames(doc)).toEqual(["A-101", null, null, null]);
  writePageNames(doc, null);
  expect(doc.catalog.has(PDFName.of("PageLabels"))).toBe(false);
});

it("each sheet keeps its name when pages move, go, are copied or are added", async () => {
  const source = await (await named([100, 200, 300], sheets("A-101", "A-102", "M-201"))).save();
  const bake = async (order: object[]) => read(((await bakeAnnotationsIntoPdf(source, {}, {
    returnAudit: true,
    pageLayout: { floorId: "f", assetId: "a", order: order as never },
  })) as BakeResult).bytes);
  expect(await bake([own(2), own(0), own(1)])).toEqual([[300, "M-201"], [100, "A-101"], [200, "A-102"]]);
  expect(await bake([own(0, { hidden: true }), own(1), own(2)])).toEqual([[200, "A-102"], [300, "M-201"]]);
  // A copy has its sheet's name; an empty page goes by its number.
  expect(await bake([own(0), own(1000001, { sourcePageIndex: 2 }), own(1000002, { sourcePageIndex: 2, blank: true }), own(1), own(2)]))
    .toEqual([[100, "A-101"], [300, "M-201"], [300, null], [200, "A-102"], [300, "M-201"]]);
});

it("one file of several plans has every plan's names", async () => {
  const a = await (await named([101, 102], sheets("A-101", "A-102"))).save();
  const plain = await PDFDocument.create();
  plain.addPage([201, 100]);
  const joined = await joinPlanPdfs([
    { bytes: a, name: "A", positions: [0, 2] },
    { bytes: await plain.save(), name: "B", positions: [1] },
  ]);
  expect(await read(joined)).toEqual([[101, "A-101"], [201, null], [102, "A-102"]]);
});
