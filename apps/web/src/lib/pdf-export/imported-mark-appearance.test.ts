import { describe, expect, it } from "vitest";
import {
  decodePDFRawStream, degrees, PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, type PDFPage, type PDFRef,
} from "pdf-lib";
import { bakeAnnotationsIntoPdf } from "./bake-annotations";
import { pdfNumbers, traceAppearance } from "./appearance-content";
import type { ConfirmedImportedPdfAnnotationEdit } from "./imported-edit-snapshot";
import type { ImportedPdfAnnotationStyle } from "../imported-pdf-annotation-edit-contract";

const name = PDFName.of;
const scope = {
  walkthroughId: "00000000-0000-4000-8000-000000000010", floorId: "00000000-0000-4000-8000-000000000020",
  assetId: "00000000-0000-4000-8000-000000000030", sourceAssetId: "00000000-0000-4000-8000-000000000040",
};

type Rect = [number, number, number, number];
type Mark = {
  rect: Rect; values: Record<string, unknown>; content: string | null; resources?: Record<string, unknown>;
};

/** One page of 200 by 400 points with one mark, saved and edited, then opened again. */
async function edited(mark: Mark, change: {
  box?: { leftPct: number; topPct: number; widthPct: number; heightPct: number };
  rotationDeg?: number; style?: ImportedPdfAnnotationStyle;
}, setPage: (page: PDFPage) => void = () => {}) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([200, 400]);
  setPage(page);
  const [x1, y1, x2, y2] = mark.rect;
  const form = mark.content === null ? undefined : doc.context.register(doc.context.flateStream(mark.content, {
    Type: "XObject", Subtype: "Form", BBox: [x1, y1, x2, y2], Matrix: [1, 0, 0, 1, -x1, -y1],
    Resources: (mark.resources ?? {}) as never,
  }));
  const ref: PDFRef = doc.context.register(doc.context.obj({
    Type: "Annot", Rect: mark.rect, ...mark.values, ...(form ? { AP: { N: form } } : {}),
  } as never));
  page.node.set(name("Annots"), doc.context.obj([ref]));
  const edit: ConfirmedImportedPdfAnnotationEdit = {
    ...scope, pageIndex: 0, sourceId: `${ref.objectNumber}R`, hidden: false, revision: 1,
    updatedAt: "2026-12-24T00:00:00.000Z", rotationDeg: change.rotationDeg ?? 0, style: change.style,
    box: change.box ?? { leftPct: x1 / 200, topPct: 1 - y2 / 400, widthPct: (x2 - x1) / 200, heightPct: (y2 - y1) / 400 },
  };
  const bytes = await bakeAnnotationsIntoPdf(await doc.save(), {}, { importedEdits: [edit] });
  const out = await PDFDocument.load(bytes as Uint8Array);
  const dict = out.getPage(0).node.lookup(name("Annots"), PDFArray).lookup(0, PDFDict);
  const list = (key: string) => pdfNumbers(dict.lookup(name(key))).map((value) => Math.round(value * 100) / 100);
  const normal = dict.lookupMaybe(name("AP"), PDFDict)?.lookup(name("N"));
  const [a, b, c, d] = pdfNumbers(dict.lookup(name("Rect"))) as Rect;
  return {
    dict, list,
    content: normal instanceof PDFRawStream ? new TextDecoder("latin1").decode(decodePDFRawStream(normal).decode()) : null,
    normal: normal as PDFRawStream,
    painted: normal instanceof PDFRawStream ? traceAppearance(normal, { x1: a, y1: b, x2: c, y2: d })! : [],
  };
}

const spots = (points: ReadonlyArray<{ x: number; y: number }>) =>
  points.map(({ x, y }) => [Math.round(x * 100) / 100, Math.round(y * 100) / 100]);

const ink: Mark = {
  rect: [20, 300, 60, 340],
  values: { Subtype: "Ink", InkList: [[22, 302, 40, 338, 58, 302]], C: [1, 0, 0], BS: { W: 4 } },
  content: "1 0 0 RG 4 w 22 302 m 40 338 l 58 302 l S",
};
const line: Mark = {
  rect: [20, 200, 120, 260],
  values: { Subtype: "Line", L: [110, 210, 30, 250], LE: ["None", "OpenArrow"], C: [0, 0, 1], BS: { W: 2 } },
  content: "0 0 1 RG 2 w 110 210 m 30 250 l S 42 250 m 30 250 l 38 240 l S",
};

describe("a PDF's own pen marks and lines in the saved PDF", () => {
  it("moves and stretches a pen mark with its own picture and its listed points", async () => {
    const out = await edited(ink, { box: { leftPct: 0.5, topPct: 0.5, widthPct: 0.4, heightPct: 0.1 } });
    expect(out.list("Rect")).toEqual([100, 160, 180, 200]);
    expect(pdfNumbers(out.dict.lookup(name("InkList"), PDFArray).lookup(0))).toEqual([104, 162, 140, 198, 176, 162]);
    expect(out.painted).toHaveLength(1);
    expect(out.painted[0]).toMatchObject({ strokeColor: "#ff0000" });
    expect(spots(out.painted[0]!.runs[0]!.points)).toEqual([[104, 162], [140, 198], [176, 162]]);
  });

  it("gives a pen mark a new colour and width, and keeps its path", async () => {
    const out = await edited(ink, { style: { color: "#00ff00", widthPx: 8, opacity: 0.5 } });
    expect(out.painted[0]).toMatchObject({ strokeColor: "#00ff00", width: 6, strokeOpacity: 0.5 });
    expect(spots(out.painted[0]!.runs[0]!.points)).toEqual([[22, 302], [40, 338], [58, 302]]);
    expect(out.list("C")).toEqual([0, 1, 0]);
    expect(out.list("Rect")).toEqual([19, 299, 61, 341]);
  });

  it("recolours a pen mark drawn as a filled outline without changing its shape", async () => {
    const out = await edited({ ...ink, content: "1 0 0 rg 22 302 m 40 338 l 58 302 l 40 330 l h f" }, { style: { color: "#0000ff" } });
    expect(out.painted).toHaveLength(1);
    expect(out.painted[0]).toMatchObject({ fill: true, stroke: false, fillColor: "#0000ff" });
    expect(spots(out.painted[0]!.runs[0]!.points)).toEqual([[22, 302], [40, 338], [58, 302], [40, 330]]);
  });

  it("keeps which way a line points, through a new colour and a new end", async () => {
    const coloured = await edited(line, { style: { color: "#ff0000" } });
    expect(coloured.list("L")).toEqual([110, 210, 30, 250]);
    expect(coloured.dict.lookup(name("LE"))?.toString()).toBe("[ /None /OpenArrow ]");
    expect(coloured.painted.map((path) => path.strokeColor)).toEqual(["#ff0000", "#ff0000"]);
    const both = await edited(line, { style: { startArrowheadStyle: "solidTriangle" } });
    expect(both.dict.lookup(name("LE"))?.toString()).toBe("[ /ClosedArrow /OpenArrow ]");
    expect(both.list("IC")).toEqual([0, 0, 1]);
    expect(both.painted.some((path) => path.fill && path.fillColor === "#0000ff")).toBe(true);
  });

  it("turns a line about the middle of its box, on a page the file itself turns", async () => {
    // Shown a quarter turn clockwise, the page is 400 wide: the line's box there is 60 by 100 at (200, 20).
    const out = await edited(line, {
      box: { leftPct: 0.5, topPct: 0.1, widthPct: 0.15, heightPct: 0.5 }, rotationDeg: 180, style: { color: "#ff0000" },
    }, (page) => page.setRotation(degrees(90)));
    // Half a turn about the box's middle, (70, 230) in the file.
    expect(out.list("L")).toEqual([30, 250, 110, 210]);
    const moved = await edited(line, {
      box: { leftPct: 0.5, topPct: 0.1, widthPct: 0.15, heightPct: 0.5 }, rotationDeg: 180,
    }, (page) => page.setRotation(degrees(90)));
    expect(moved.list("L")).toEqual([30, 250, 110, 210]);
    expect(spots(moved.painted[0]!.runs[0]!.points)).toEqual([[30, 250], [110, 210]]);
  });

  it("fills a polygon, and draws one the file has no picture for", async () => {
    const polygon: Mark = {
      rect: [20, 100, 80, 160], content: null,
      values: { Subtype: "Polygon", Vertices: [22, 102, 78, 102, 50, 158], C: [0, 0, 0], BS: { W: 2 } },
    };
    const out = await edited(polygon, { style: { fillColor: "#ffff00", fillOpacity: 0.25 } });
    expect(out.painted[0]).toMatchObject({ fill: true, fillColor: "#ffff00", fillOpacity: 0.25 });
    expect(out.painted[1]).toMatchObject({ stroke: true, strokeColor: "#000000", width: 2 });
    expect(out.list("IC")).toEqual([1, 1, 0]);
    expect(out.list("Vertices")).toEqual([22, 102, 78, 102, 50, 158]);
    const moved = await edited(polygon, { box: { leftPct: 0.2, topPct: 0.6, widthPct: 0.3, heightPct: 0.15 } });
    expect(moved.list("Vertices")).toEqual([42, 102, 98, 102, 70, 158]);
    expect(moved.painted).toHaveLength(1);
  });

  it("writes dragged points into the file, for a line and for a polygon", async () => {
    // The page is 200 by 400: this box is 80 by 40 with its foot at 210.
    const box = { leftPct: 0.15, topPct: 0.375, widthPct: 0.4, heightPct: 0.1 };
    const moved = await edited(line, { box, style: { points: [0, 1, 1, 0] } });
    expect(moved.list("L")).toEqual([30, 210, 110, 250]);
    expect(moved.dict.lookup(name("LE"))?.toString()).toBe("[ /None /OpenArrow ]");
    const grown = await edited({
      rect: [20, 100, 80, 160], content: null,
      values: { Subtype: "Polygon", Vertices: [22, 102, 78, 102, 50, 158], C: [0, 0, 0], BS: { W: 2 } },
    }, { box, style: { points: [0, 1, 1, 1, 1, 0, 0, 0] } });
    expect(grown.list("Vertices")).toEqual([30, 210, 110, 210, 110, 250, 30, 250]);
  });

  it("gives a highlight a new colour that still lets the words show", async () => {
    const out = await edited({
      rect: [20, 300, 120, 320], content: "/G gs 1 1 0 rg 20 300 100 20 re f",
      resources: { G: 0, ExtGState: { G: { BM: "Multiply", ca: 0.8 } } },
      values: { Subtype: "Highlight", C: [1, 1, 0], QuadPoints: [20, 320, 120, 320, 20, 300, 120, 300] },
    }, { style: { color: "#00ffff" } });
    expect(out.painted[0]).toMatchObject({ fill: true, fillColor: "#00ffff", fillOpacity: 0.8 });
    expect(out.list("QuadPoints")).toEqual([20, 320, 120, 320, 20, 300, 120, 300]);
    const state = out.normal.dict.lookup(name("Resources"), PDFDict).lookup(name("ExtGState"), PDFDict).lookup(name("GS0"), PDFDict);
    expect(state.lookup(name("BM"))).toBe(name("Multiply"));
  });

  it("reads lines in points on a page whose unit is larger", async () => {
    const out = await edited(ink, { style: { color: "#00ff00" } }, (page) => page.node.set(name("UserUnit"), page.doc.context.obj(2)));
    expect(out.painted[0]).toMatchObject({ width: 4 });
    const wide = await edited(ink, { style: { widthPx: 8 } }, (page) => page.node.set(name("UserUnit"), page.doc.context.obj(2)));
    expect(wide.painted[0]).toMatchObject({ width: 3 });
  });

  it("moves a text box and a stamp with the picture they have", async () => {
    for (const Subtype of ["FreeText", "Stamp"]) {
      const out = await edited({ rect: [20, 300, 60, 340], values: { Subtype }, content: "0 g 20 300 40 40 re f" },
        { box: { leftPct: 0.5, topPct: 0.5, widthPct: 0.2, heightPct: 0.1 } });
      expect(out.list("Rect")).toEqual([100, 160, 140, 200]);
      expect(out.content).toContain("20 300 40 40 re");
    }
  });
});
