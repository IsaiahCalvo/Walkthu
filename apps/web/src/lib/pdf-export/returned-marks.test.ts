import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, degrees } from "pdf-lib";
import { describe, expect, it } from "vitest";
import type { CanonicalAnnotationStroke } from "@/lib/annotation-mutation";
import { assembleFloorExportAnnotations } from "./assemble-floor-export";
import { bakeAnnotationsIntoPdf } from "./bake-annotations";
import { markMade } from "./mark-made";
import type { ExportPageLayout } from "./page-layout-export";
import { takeReturnedMarks, type OwnMark } from "./returned-marks";

const FLOOR = "11111111-1111-4111-8111-111111111111";
const RECT = "aaaaaaaa-0000-4000-8000-000000000001";
const TEXT = "aaaaaaaa-0000-4000-8000-000000000002";
const PEN = "aaaaaaaa-0000-4000-8000-000000000003";
const box = (x: number, y: number, w = 0.2, h = 0.1) => [
  { xPct: x, yPct: y },
  { xPct: x + w, yPct: y },
  { xPct: x + w, yPct: y + h },
  { xPct: x, yPct: y + h },
  { xPct: x, yPct: y },
];
const stroke = (points: { xPct: number; yPct: number }[], more: Partial<CanonicalAnnotationStroke> = {}): CanonicalAnnotationStroke => ({
  points,
  geometry: { type: "centerline", segments: [points] },
  color: "#ff0000",
  opacity: 1,
  widthPx: 2,
  ...more,
});
const MARKS: OwnMark[] = [
  { id: RECT, revision: 3, stroke: stroke(box(0.1, 0.1), { shape: { kind: "rect" } }) },
  { id: TEXT, revision: 1, stroke: stroke(box(0.5, 0.5), { text: { kind: "text", value: "Camera here", fontSizePx: 14 } }) },
  { id: PEN, revision: 2, stroke: stroke([{ xPct: 0.2, yPct: 0.8 }, { xPct: 0.3, yPct: 0.7 }, { xPct: 0.4, yPct: 0.85 }]) },
];

async function sentOut({ pages = 1, turn = 0, layout, marks = MARKS, on = 0 }: { pages?: number; turn?: number; layout?: Partial<ExportPageLayout>; marks?: OwnMark[]; on?: number } = {}) {
  const doc = await PDFDocument.create();
  for (let index = 0; index < pages; index += 1) doc.addPage([600 + index, 800]).setRotation(degrees(turn));
  const records = marks.map((mark) => ({ ...mark, walkthroughId: FLOOR, floorId: FLOOR, pageIndex: on, kind: "pen" as const }));
  const byPage = assembleFloorExportAnnotations(records, FLOOR, undefined, (record) => markMade("Mark", record));
  const bytes = (await bakeAnnotationsIntoPdf(await doc.save(), byPage, { pageLayout: { floorId: FLOOR, assetId: "a", order: [], ...layout } })) as Uint8Array;
  return PDFDocument.load(bytes, { updateMetadata: false });
}
const annots = (doc: PDFDocument, page = 0) => doc.getPage(page).node.lookup(PDFName.of("Annots"), PDFArray);
const nameOf = (dict: PDFDict) => (dict.lookup(PDFName.of("NM")) as PDFHexString).decodeText();
const find = (doc: PDFDocument, id: string, page = 0) => {
  const list = annots(doc, page);
  const at = list.asArray().findIndex((_, index) => nameOf(list.lookup(index, PDFDict)) === id);
  return { at, dict: list.lookup(at, PDFDict) };
};
const names = async (bytes: Uint8Array | null) => {
  const doc = await PDFDocument.load(bytes!);
  return doc.getPages().flatMap((page) => {
    const list = page.node.lookup(PDFName.of("Annots"));
    return list instanceof PDFArray ? list.asArray().map((_, index) => nameOf(list.lookup(index, PDFDict))) : [];
  });
};
const slide = (dict: PDFDict, dx: number, dy: number) => {
  const rect = dict.lookup(PDFName.of("Rect"), PDFArray).asRectangle();
  dict.set(PDFName.of("Rect"), dict.context.obj([rect.x + dx, rect.y + dy, rect.x + rect.width + dx, rect.y + rect.height + dy]));
};

describe("a PDF this walk sent out, brought back as a new version", () => {
  it("takes out the copies of marks nobody touched", async () => {
    const back = await takeReturnedMarks(await (await sentOut()).save(), FLOOR, MARKS);
    expect(await names(back.bytes)).toEqual([]);
    expect(back).toMatchObject({ updates: [], deletes: [] });
  });

  it("puts a move, new words and a new colour on the walk's own marks", async () => {
    const doc = await sentOut();
    slide(find(doc, RECT).dict, 60, -80);
    find(doc, TEXT).dict.set(PDFName.of("Contents"), PDFHexString.fromText("Camera moved"));
    find(doc, PEN).dict.set(PDFName.of("C"), doc.context.obj([0, 0, 1]));
    const back = await takeReturnedMarks(await doc.save(), FLOOR, MARKS);
    expect(await names(back.bytes)).toEqual([]);
    expect(back.deletes).toEqual([]);
    const by = new Map(back.updates.map((update) => [update.id, update]));
    expect(by.get(RECT)).toMatchObject({ revision: 3 });
    expect(by.get(RECT)!.stroke.points[0]!.xPct).toBeCloseTo(0.2, 4);
    expect(by.get(RECT)!.stroke.points[0]!.yPct).toBeCloseTo(0.2, 4);
    expect(by.get(TEXT)!.stroke.text).toEqual({ kind: "text", value: "Camera moved", fontSizePx: 14 });
    expect(by.get(PEN)!.stroke.color).toBe("#0000ff");
  });

  it("moves a mark the right way on a turned page", async () => {
    const doc = await sentOut({ turn: 90 });
    slide(find(doc, RECT).dict, 60, 0);
    const back = await takeReturnedMarks(await doc.save(), FLOOR, MARKS);
    // On a page turned 90 degrees, right in the file is down on screen.
    expect(back.updates[0]!.stroke.points[0]!.xPct).toBeCloseTo(0.1, 4);
    expect(back.updates[0]!.stroke.points[0]!.yPct).toBeCloseTo(0.2, 4);
  });

  it("lets the file's mark stand when it was changed another way", async () => {
    const doc = await sentOut();
    const { dict } = find(doc, RECT);
    dict.set(PDFName.of("Rect"), doc.context.obj([10, 10, 400, 500]));
    const back = await takeReturnedMarks(await doc.save(), FLOOR, MARKS);
    expect(await names(back.bytes)).toEqual([RECT]);
    expect(back).toMatchObject({ updates: [], deletes: [{ id: RECT, revision: 3 }] });
  });

  it("deletes a mark that was deleted there, but not when they are all gone", async () => {
    const doc = await sentOut();
    annots(doc).remove(find(doc, PEN).at);
    expect((await takeReturnedMarks(await doc.save(), FLOOR, MARKS)).deletes).toEqual([{ id: PEN, revision: 2 }]);
    doc.getPage(0).node.delete(PDFName.of("Annots"));
    expect((await takeReturnedMarks(await doc.save(), FLOOR, MARKS)).deletes).toEqual([]);
  });

  it("keeps the walk's version of a mark that changed on both sides, and of a locked one", async () => {
    const doc = await sentOut();
    slide(find(doc, RECT).dict, 60, 0);
    annots(doc).remove(find(doc, PEN).at);
    const now = MARKS.map((mark) => (mark.id === TEXT ? mark : { ...mark, revision: mark.revision + 1 }));
    expect(await takeReturnedMarks(await doc.save(), FLOOR, now)).toMatchObject({ updates: [], deletes: [] });
    const locked = MARKS.map((mark) => ({ ...mark, stroke: { ...mark.stroke, locked: true } }));
    expect(await takeReturnedMarks(await doc.save(), FLOOR, locked)).toMatchObject({ updates: [], deletes: [] });
  });

  it("does not bring back a mark deleted in the walk since", async () => {
    const back = await takeReturnedMarks(await (await sentOut()).save(), FLOOR, MARKS.slice(1));
    expect(await names(back.bytes)).toEqual([]);
  });

  it("leaves another drawing's export alone", async () => {
    const back = await takeReturnedMarks(await (await sentOut()).save(), "22222222-2222-4222-8222-222222222222", []);
    expect(back).toEqual({ bytes: null, updates: [], deletes: [] });
  });

  it("puts reordered and turned pages back in the plan's own order", async () => {
    const order = [2, 0, 1].map((pageIndex) => ({ floorId: FLOOR, assetId: "a", pageIndex, ...(pageIndex === 2 ? { rotation: 90 as const } : {}) }));
    const doc = await sentOut({ pages: 3, layout: { order }, on: 2 });
    expect(doc.getPages().map((page) => page.getWidth())).toEqual([602, 600, 601]);
    expect(doc.getPage(0).getRotation().angle).toBe(90);
    slide(find(doc, RECT).dict, 60.2, 0);
    const back = await takeReturnedMarks(await doc.save(), FLOOR, MARKS);
    expect(back.updates[0]!.stroke.points[0]!.xPct).toBeCloseTo(0.2, 4);
    const pages = (await PDFDocument.load(back.bytes!)).getPages();
    expect(pages.map((page) => page.getWidth())).toEqual([600, 601, 602]);
    expect(pages.map((page) => page.getRotation().angle)).toEqual([0, 0, 0]);
  });
});
