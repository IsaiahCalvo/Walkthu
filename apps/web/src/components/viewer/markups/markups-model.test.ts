import { describe, expect, it } from "vitest";
import { scaleFromPreset } from "@/lib/measure/measure-scale";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import {
  buildMarkupRows,
  filterMarkupRows,
  groupMarkupRows,
  markupRowsToCsv,
  markupTotals,
} from "./markups-model";

function annotation(
  id: string,
  stroke: Partial<AnnotationRecord["stroke"]>,
  pageIndex = 0,
  kind: AnnotationRecord["kind"] = "pen",
): AnnotationRecord {
  return {
    id,
    walkthrough_id: "w",
    floor_id: "floor-1",
    pageIndex,
    kind,
    stroke: {
      points: [
        { xPct: 0.1, yPct: 0.1 },
        { xPct: 0.5, yPct: 0.1 },
      ],
      color: "#ff0000",
      opacity: 1,
      widthPx: 2,
      ...stroke,
    },
    updated_at: "2026-11-13T00:00:00.000Z",
  };
}

const quarter = scaleFromPreset("1/4")!;
const byPage = {
  "floor-1:0": [
    annotation("pen-1", {}),
    annotation("text-1", { text: { kind: "text", value: "Panel  here", fontSizePx: 14 } }),
    annotation("len-1", { shape: { kind: "line" }, measure: { kind: "length", scale: quarter } }),
  ],
  "floor-1:1": [
    annotation(
      "area-1",
      {
        points: [
          { xPct: 0, yPct: 0 },
          { xPct: 0.25, yPct: 0 },
          { xPct: 0.25, yPct: 0.25 },
          { xPct: 0, yPct: 0.25 },
          { xPct: 0, yPct: 0 },
        ],
        shape: { kind: "polygon" },
        measure: { kind: "area", scale: quarter },
      },
      1,
    ),
    annotation("hl-1", {}, 1, "highlighter"),
  ],
  "floor-2:0": [annotation("orphan", {})],
};
const sheetNumbers = new Map([
  ["floor-1:0", 1],
  ["floor-1:1", 2],
]);
// 720 x 720 pt pages: 0.4 of the width is 288 pt = 4 in = 16 ft at 1/4" = 1'.
const pageSizes = new Map([
  ["floor-1:0", { width: 720, height: 720 }],
  ["floor-1:1", { width: 720, height: 720 }],
]);

describe("markups model", () => {
  it("lists text highlights with the words they cover", () => {
    const quad = [
      { xPct: 0.1, yPct: 0.1 },
      { xPct: 0.3, yPct: 0.1 },
      { xPct: 0.1, yPct: 0.12 },
      { xPct: 0.3, yPct: 0.12 },
    ] as const;
    const rows = buildMarkupRows(
      {
        "floor-1:0": [
          annotation("h", { textMarkup: { kind: "highlight", text: "Panel  A", quads: [[...quad]] } }, 0, "highlighter"),
        ],
      },
      { sheetNumbers: new Map([["floor-1:0", 1]]) },
    );
    expect(rows[0]).toMatchObject({ kind: "text-highlight", kindLabel: "Text highlight", text: "Panel A" });
    expect(filterMarkupRows(rows, { query: "panel" })).toHaveLength(1);
  });

  it("names the other marks on words, and a redaction, as Survey does", () => {
    const quad = [{ xPct: 0.1, yPct: 0.1 }, { xPct: 0.3, yPct: 0.1 }, { xPct: 0.1, yPct: 0.12 }, { xPct: 0.3, yPct: 0.12 }] as const;
    const kinds = ["redact", "squiggly", "strikeout", "underline"] as const;
    const rows = buildMarkupRows(
      { "floor-1:0": kinds.map((kind) => annotation(kind, { textMarkup: { kind, text: "", quads: [[...quad]] } }, 0, "highlighter")) },
      { sheetNumbers },
    );
    expect(groupMarkupRows(rows).map((group) => group.label)).toEqual(["Underlines", "Strikethroughs", "Squiggles", "Redactions"]);
  });

  it("lists links, audio notes and signatures as their own kinds", () => {
    const image = { src: "data:image/png;base64,AA==", width: 10, height: 10 };
    const rows = buildMarkupRows(
      {
        "floor-1:0": [
          annotation("l", { shape: { kind: "rect" }, link: { kind: "url", href: "https://example.com" } }),
          annotation("a", { image, audio: { src: "data:audio/wav;base64,AA==", durationMs: 1000, name: "memo.wav" } }),
          annotation("g", { image, subject: "Signature" }),
          annotation("i", { image }),
        ],
      },
      { sheetNumbers: new Map([["floor-1:0", 1]]) },
    );
    expect(Object.fromEntries(rows.map((row) => [row.id, row.kind]))).toEqual({ l: "link", a: "audio", g: "signature", i: "image" });
  });

  it("lists stamps as their own kind, searchable by their words", () => {
    const rows = buildMarkupRows(
      {
        "floor-1:0": [
          annotation("s", { text: { kind: "stamp", value: "NOT IN SCOPE", fontSizePx: 15 } }),
          annotation("t", { text: { kind: "text", value: "Room 201", fontSizePx: 14 } }),
        ],
      },
      { sheetNumbers: new Map([["floor-1:0", 1]]) },
    );
    const stamp = rows.find((row) => row.id === "s")!;
    expect(stamp.kind).toBe("stamp");
    expect(stamp.kindLabel).toBe("Stamp");
    expect(groupMarkupRows(rows).map((group) => group.label)).toEqual(["Text boxes", "Stamps"]);
    expect(filterMarkupRows(rows, { query: "scope" }).map((row) => row.id)).toEqual(["s"]);
  });

  it("lists marks of known sheets with kind, text, reading and centre", () => {
    const rows = buildMarkupRows(byPage, { sheetNumbers, pageSizes });
    expect(rows.map((row) => [row.id, row.kind, row.sheetNumber])).toEqual([
      ["pen-1", "pen", 1],
      ["text-1", "text", 1],
      ["len-1", "measure", 1],
      ["area-1", "measure", 2],
      ["hl-1", "highlighter", 2],
    ]);
    const text = rows.find((row) => row.id === "text-1")!;
    expect(text.text).toBe("Panel here");
    const length = rows.find((row) => row.id === "len-1")!;
    expect(length.measure).toMatchObject({ kind: "length", text: `16' 0"`, quantity: 16, unit: "ft" });
    expect(length.center).toEqual({ xPct: 0.3, yPct: 0.1 });
    // 180 pt square = 2.5 in = 10 ft a side.
    expect(rows.find((row) => row.id === "area-1")!.measure).toMatchObject({
      kind: "area",
      quantity: 100,
      unit: "sq ft",
    });
  });

  it("leaves the reading out until the sheet's paper size is known", () => {
    const rows = buildMarkupRows(byPage, { sheetNumbers });
    expect(rows.find((row) => row.id === "len-1")!.measure).toBeNull();
  });

  it("searches, narrows by kind, groups and totals", () => {
    const rows = buildMarkupRows(byPage, { sheetNumbers, pageSizes });
    expect(filterMarkupRows(rows, { query: "panel" }).map((row) => row.id)).toEqual(["text-1"]);
    expect(filterMarkupRows(rows, { query: "p2" }).map((row) => row.id)).toEqual(["area-1", "hl-1"]);
    expect(filterMarkupRows(rows, { query: "sq ft" }).map((row) => row.id)).toEqual(["area-1"]);
    expect(
      filterMarkupRows(rows, { kinds: new Set(["pen", "highlighter"] as const) }).map((row) => row.id),
    ).toEqual(["pen-1", "hl-1"]);
    expect(groupMarkupRows(rows).map((group) => group.label)).toEqual([
      "Text boxes",
      "Measurements",
      "Pen strokes",
      "Highlighter strokes",
    ]);
    expect(markupTotals(rows)).toEqual([
      { kind: "length", name: "Length", unit: "ft", quantity: 16, count: 1 },
      { kind: "area", name: "Area", unit: "sq ft", quantity: 100, count: 1 },
    ]);
  });

  it("lists a shape with the Cloud line as a Cloud, as Survey", () => {
    const rows = buildMarkupRows(
      {
        "floor-1:0": [
          annotation("poly", { shape: { kind: "polygon" } }),
          annotation("cloud", { shape: { kind: "polygon" }, lineStyle: "cloud" }),
          annotation("box", { text: { kind: "text", value: "x", fontSizePx: 14 }, lineStyle: "cloud" }),
        ],
      },
      { sheetNumbers },
    );
    expect(groupMarkupRows(rows).map((group) => [group.label, group.rows[0]!.id])).toEqual([
      ["Clouds", "cloud"],
      ["Text boxes", "box"],
      ["Polygons", "poly"],
    ]);
  });

  it("groups by page and by person, and finds and filters by person, as Survey", () => {
    const drawn = (id: string, authorId: string, page = 0) => ({ ...annotation(id, {}, page), authorId });
    const rows = buildMarkupRows(
      { "floor-1:1": [drawn("c", "zoe", 1)], "floor-1:0": [drawn("a", "zoe"), drawn("b", "ana")] },
      { sheetNumbers },
    );
    const labelFor = (id: string) => (id === "ana" ? "Ana" : "Zoe");
    const seen = (by: "page" | "author") =>
      groupMarkupRows(rows, { by, labelFor }).map((group) => [group.label, group.rows.map((row) => row.id)]);
    expect(seen("page")).toEqual([["Page 1", ["a", "b"]], ["Page 2", ["c"]]]);
    expect(seen("author")).toEqual([["Ana", ["b"]], ["Zoe", ["a", "c"]]]);
    expect(filterMarkupRows(rows, { author: "ana" }).map((row) => row.id)).toEqual(["b"]);
    expect(filterMarkupRows(rows, { query: "zoe", labelFor }).map((row) => row.id)).toEqual(["a", "c"]);
  });

  it("writes CSV with spreadsheet-safe cells", () => {
    const rows = buildMarkupRows(
      { "floor-1:0": [{ ...annotation("t", { text: { kind: "callout", value: '=SUM(A1), "x"', fontSizePx: 14 } }), authorId: "u1" }] },
      { sheetNumbers },
    );
    expect(markupRowsToCsv(rows, () => "Ana")).toBe(
      'Page,Kind,Subject,Text,Note,Colour,Author,Updated,Reading,Quantity,Unit\r\n1,Callout,Callout,"\'=SUM(A1), ""x""",,#ff0000,Ana,2026-11-13T00:00:00.000Z,,,\r\n',
    );
  });
});
