import { describe, expect, it } from "vitest";
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFStream,
  degrees,
} from "pdf-lib";
import { bakeAnnotationsIntoPdf } from "./bake-annotations";
import type { ConfirmedImportedPdfAnnotationEdit } from "./imported-edit-snapshot";
const name = PDFName.of;
const ink = (id: string) => ({
  type: "ink" as const,
  id,
  paths: [
    [
      { xPct: 0.1, yPct: 0.2 },
      { xPct: 0.3, yPct: 0.4 },
    ],
  ],
  color: "#000000",
  strokeWidthPx: 2,
  opacity: 1,
});
async function source() {
  const doc = await PDFDocument.create(),
    page = doc.addPage([300, 500]);
  doc.addPage([400, 600]).setRotation(degrees(90));
  const appearance = doc.context.register(
    doc.context.flateStream("0 0 1 rg 10 20 40 40 re f", {
      Type: "XObject",
      Subtype: "Form",
      BBox: [10, 20, 80, 80],
    }),
  );
  const native = doc.context.register(
    doc.context.obj({
      Type: "Annot",
      Subtype: "Ink",
      Rect: [10, 20, 80, 80],
      InkList: [[10, 20, 80, 80]],
      AP: { N: appearance },
      P: page.ref,
    }),
  );
  page.node.set(name("Annots"), doc.context.obj([native]));
  return {
    bytes: await doc.save({ useObjectStreams: false }),
    sourceId: `${native.objectNumber}R`,
  };
}
function numbers(dict: PDFDict, key: string) {
  return dict
    .lookup(name(key), PDFArray)
    .asArray()
    .map((number) => (number as PDFNumber).asNumber());
}
describe("Survey page layout PDF export", () => {
  it("copies original content, writes saved annotations onto independent copies, and makes blanks match the displayed reference", async () => {
    const input = await source();
    const bytes = (await bakeAnnotationsIntoPdf(
      input.bytes,
      {
        1: [ink("original")],
        1000002: [ink("copied")],
        1000003: [ink("blank")],
      },
      {
        pageLayout: [
          { pageIndex: 1000001, sourcePageIndex: 0, rotation: 90 },
          { pageIndex: 1 },
          { pageIndex: 1000002, sourcePageIndex: 1, blank: true },
          { pageIndex: 0 },
        ],
      },
    )) as Uint8Array;
    const doc = await PDFDocument.load(bytes);
    expect(
      doc
        .getPages()
        .map((page) => [
          page.getWidth(),
          page.getHeight(),
          page.getRotation().angle,
        ]),
    ).toEqual([
      [300, 500, 90],
      [400, 600, 90],
      [600, 400, 0],
      [300, 500, 0],
    ]);
    expect(
      doc.getPages().map((page) => page.node.Annots()?.size() ?? 0),
    ).toEqual([2, 0, 1, 2]);
    const copied = doc.getPage(0).node.Annots()!,
      original = doc.getPage(3).node.Annots()!;
    expect(copied.get(0).toString()).not.toBe(original.get(0).toString());
  });
  it("remaps copied native PDF annotation refs before applying their saved edits", async () => {
    const input = await source();
    const edit: ConfirmedImportedPdfAnnotationEdit = {
      walkthroughId: "w",
      floorId: "f",
      assetId: "a",
      sourceAssetId: "s",
      pageIndex: 1000001,
      sourceId: input.sourceId,
      box: { leftPct: 0.1, topPct: 0.1, widthPct: 0.2, heightPct: 0.2 },
      rotationDeg: 0,
      hidden: true,
      revision: 1,
      updatedAt: "2026-10-17T00:00:00Z",
    };
    const bytes = (await bakeAnnotationsIntoPdf(
      input.bytes,
      {},
      {
        pageLayout: [
          { pageIndex: 0 },
          { pageIndex: 1000001, sourcePageIndex: 0 },
          { pageIndex: 1 },
        ],
        importedEdits: [edit],
      },
    )) as Uint8Array;
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPage(0).node.Annots()?.size()).toBe(1);
    expect(doc.getPage(1).node.Annots()?.size()).toBe(0);
  });
  it("mirrors native annotation geometry and appearance without altering the original page", async () => {
    const input = await source();
    const bytes = (await bakeAnnotationsIntoPdf(
      input.bytes,
      {},
      {
        pageLayout: [
          { pageIndex: 0 },
          { pageIndex: 1000001, sourcePageIndex: 0, mirrorH: true },
          { pageIndex: 1 },
        ],
      },
    )) as Uint8Array;
    const doc = await PDFDocument.load(bytes),
      original = doc.context.lookup(
        doc.getPage(0).node.Annots()!.get(0),
        PDFDict,
      ),
      copied = doc.context.lookup(
        doc.getPage(1).node.Annots()!.get(0),
        PDFDict,
      );
    expect(numbers(original, "Rect")).toEqual([10, 20, 80, 80]);
    expect(numbers(copied, "Rect")).toEqual([220, 20, 290, 80]);
    const path = copied.lookup(name("InkList"), PDFArray).lookup(0, PDFArray);
    expect(
      path.asArray().map((value) => (value as PDFNumber).asNumber()),
    ).toEqual([290, 20, 220, 80]);
    const ap = copied.lookup(name("AP"), PDFDict).lookup(name("N"));
    expect(ap).toBeInstanceOf(PDFStream);
    expect(
      (ap as PDFStream).dict
        .lookup(name("Resources"), PDFDict)
        .lookup(name("XObject"), PDFDict)
        .has(name("Original")),
    ).toBe(true);
  });
  it("omits an undone copy's retained rows and restores them on redo", async () => {
    const input = await source(),
      annotations = { 1000002: [ink("copied")] };
    const undone = (await bakeAnnotationsIntoPdf(
      input.bytes,
      annotations,
      {},
    )) as Uint8Array;
    expect((await PDFDocument.load(undone)).getPageCount()).toBe(2);
    const redone = (await bakeAnnotationsIntoPdf(input.bytes, annotations, {
      pageLayout: [
        { pageIndex: 0 },
        { pageIndex: 1000001, sourcePageIndex: 0 },
        { pageIndex: 1 },
      ],
    })) as Uint8Array;
    expect(
      (await PDFDocument.load(redone)).getPage(1).node.Annots()?.size(),
    ).toBe(2);
  });
});
