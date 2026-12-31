import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { MAX_SOURCE_PAGE_INDEX } from "@/lib/page-order";
import { assembleFloorExportAnnotations } from "./assemble-floor-export";
import { bakeAnnotationsIntoPdf } from "./bake-annotations";
import { shownPageBox, uprightPageBoxes } from "./upright-boxes";

const floorId = "00000000-0000-4000-8000-000000000020";
const corners = [[0.2, 0.25], [0.5, 0.25], [0.5, 0.5], [0.2, 0.5], [0.2, 0.25]].map(([xPct, yPct]) => ({ xPct: xPct!, yPct: yPct! }));

async function onePage(boxes: Record<string, number[]>) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([612, 792]);
  for (const [name, box] of Object.entries(boxes)) page.node.set(PDFName.of(name), doc.context.obj(box));
  return doc.save();
}

async function markRect(bytes: Uint8Array) {
  const out = await PDFDocument.load(await bakeAnnotationsIntoPdf(bytes, assembleFloorExportAnnotations([{
    id: "00000000-0000-4000-8000-000000000001", walkthroughId: floorId, floorId, pageIndex: 0, kind: "pen", revision: 1,
    stroke: { points: corners, geometry: { type: "centerline", segments: [corners] }, color: "#ff0000", opacity: 1, widthPx: 2, shape: { kind: "rect" } },
  }], floorId)) as Uint8Array);
  const mark = out.context.lookup(out.getPage(0).node.lookup(PDFName.of("Annots"), PDFArray).get(0)) as PDFDict;
  return mark.lookup(PDFName.of("Rect"), PDFArray).asArray().map((n) => (n as PDFNumber).asNumber());
}

describe("a page box with its corners back to front", () => {
  it("exports marks where a usual page has them", async () => {
    const usual = await markRect(await onePage({}));
    expect(await markRect(await onePage({ MediaBox: [612, 792, 0, 0] }))).toEqual(usual);
    expect(await markRect(await onePage({ MediaBox: [0, 792, 612, 0] }))).toEqual(usual);
    expect(await markRect(await onePage({ MediaBox: [1000, 1000, -50, -50], CropBox: [612, 792, 0, 0] }))).toEqual(usual);
  });

  it("exports marks on a page with no usable size as on the letter page the screen shows", async () => {
    const usual = await markRect(await onePage({}));
    const missing = await PDFDocument.create();
    missing.addPage([612, 792]).node.delete(PDFName.of("MediaBox"));
    expect(await markRect(await missing.save())).toEqual(usual);
    expect(await markRect(await onePage({ MediaBox: [0, 0, 0, 0] }))).toEqual(usual);
    expect(await markRect(await onePage({ MediaBox: [0, 0, 612] }))).toEqual(usual);
    expect(await markRect(await onePage({ CropBox: [5, 5, 5, 5] }))).toEqual(usual);
    const turned = await PDFDocument.create();
    turned.addPage([612, 792]).node.set(PDFName.of("Rotate"), turned.context.obj(45));
    expect(uprightPageBoxes(turned).getPage(0).getRotation().angle).toBe(0);
  });

  it("leaves other boxes as they are", async () => {
    const doc = await PDFDocument.load(await onePage({ MediaBox: [-50, -40, 600, 700], CropBox: [0, 0, 300, 400] }));
    uprightPageBoxes(doc);
    expect(doc.getPage(0).node.get(PDFName.of("CropBox"))?.toString()).toBe("[ 0 0 300 400 ]");
    expect(shownPageBox(doc.getPage(0))).toEqual({ xPt: 0, yPt: 0, widthPt: 300, heightPt: 400 });
  });
});

it("gives a blank page the size its neighbour shows, not the size before it was cut", async () => {
  const bytes = await bakeAnnotationsIntoPdf(await onePage({ MediaBox: [0, 0, 1000, 1000], CropBox: [200, 150, 812, 942] }), {}, {
    pageLayout: { floorId, assetId: "a", order: [{ floorId, assetId: "a", pageIndex: 0 }, { floorId, assetId: "a", pageIndex: MAX_SOURCE_PAGE_INDEX + 1, sourcePageIndex: 0, blank: true }] },
  } as never) as Uint8Array;
  const doc = await PDFDocument.load(bytes);
  expect(doc.getPages().map((page) => { const { widthPt, heightPt } = shownPageBox(page); return [widthPt, heightPt]; })).toEqual([[612, 792], [612, 792]]);
});
