import { PDFDict, PDFDocument, PDFHexString, PDFName } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { assembleFloorExportAnnotations, type FloorExportAnnotationRecord } from "./assemble-floor-export";
import { bakeAnnotationsIntoPdf } from "./bake-annotations";
import { markMade, pdfDate } from "./mark-made";
import { mapFloorNodesToExportAnnotations, mergeExportAnnotationsByPage } from "./node-snapshot";

const FLOOR = "11111111-1111-4111-8111-111111111111";
const names = new Map([["sam", "Sam Lee"]]);
const line = (id: string, more: object): FloorExportAnnotationRecord => ({
  id, walkthroughId: "w", floorId: FLOOR, pageIndex: 0, kind: "pen", revision: 1,
  stroke: { color: "#ff0000", widthPx: 2, opacity: 1, geometry: { type: "centerline", segments: [[{ xPct: 0.1, yPct: 0.1 }, { xPct: 0.4, yPct: 0.4 }]] }, points: [{ xPct: 0.1, yPct: 0.1 }, { xPct: 0.4, yPct: 0.4 }], ...more },
  ownerId: "sam", createdAt: "2026-11-30T09:08:07.123+00:00",
});

describe("the maker, date and kind of an exported mark", () => {
  it("are what other apps list a mark by, a mark's own Subject first", async () => {
    const source = await PDFDocument.create();
    source.addPage([600, 400]);
    const marks = assembleFloorExportAnnotations(
      [line("a", {}), line("b", { subject: "Fire door" }), { ...line("c", {}), ownerId: "left" }],
      FLOOR, undefined, (record) => markMade("Pen", record, names),
    );
    const nodes = mapFloorNodesToExportAnnotations([{
      id: "n", walkthroughId: "w", floorId: FLOOR, pageIndex: 0, title: "C-1", xPct: 0.7, yPct: 0.5, categoryName: "Camera",
      color: "#ff0000", building: null, wing: null, floorLabel: null, location: null, ownerId: "sam", createdAt: "2026-12-01T00:00:00Z",
    }], FLOOR, names);
    const bytes = await bakeAnnotationsIntoPdf(await source.save(), mergeExportAnnotationsByPage(marks, nodes));
    const file = await PDFDocument.load(bytes as Uint8Array);
    const said = file.getPage(0).node.Annots()!.asArray().map((ref) => {
      const dict = file.context.lookup(ref, PDFDict);
      return ["Subj", "T", "CreationDate"].map((key) => (dict.lookup(PDFName.of(key)) as PDFHexString | undefined)?.decodeText());
    });
    expect(said).toEqual([
      ["Pen", "Sam Lee", "D:20261130090807Z"],
      ["Fire door", "Sam Lee", "D:20261130090807Z"],
      ["Pen", undefined, "D:20261130090807Z"],
      ["Node", "Sam Lee", "D:20261201000000Z"],
      ["Node", "Sam Lee", "D:20261201000000Z"],
    ]);
    expect(file.context.lookup(file.getPage(0).node.Annots()!.get(0), PDFDict).has(PDFName.of("M"))).toBe(true);
  });

  it("leaves out a date it can't read", () => {
    expect(pdfDate("soon")).toBeNull();
  });
});
