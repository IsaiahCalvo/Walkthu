import { describe, expect, it } from "vitest";
import { normalizeAnnotationStroke, type CanonicalAnnotationStroke } from "@/lib/annotation-mutation";
import { withCalloutLeader } from "@/components/viewer/stroke-layer/callout-leader";
import { countWrappedLines } from "@/components/viewer/stroke-layer/text-box-layout";
import { walkMarkups } from "@/vendor/survey-viewer/src/suite/walkMarkup.js";
import { isWalkMarkup, strokeFromWalkMarkup, type ImportMark, type WalkMarkup } from "./import-walk-marks";

const FLOOR = "ef771eb2-8c8a-47d5-a84e-5a3e25403dae";
const at = (xPct: number, yPct: number) => ({ xPct, yPct });
const ring = (left: number, top: number, right: number, bottom: number) =>
  [at(left, top), at(right, top), at(right, bottom), at(left, bottom), at(left, top)];
const BOX = ring(0.2, 0.3, 0.5, 0.4);
const PNG = "data:image/png;base64,iVBORw0KGgo=";

const stroke = (points: ReturnType<typeof at>[], rest: Partial<CanonicalAnnotationStroke> = {}): CanonicalAnnotationStroke => ({
  points, geometry: { type: "centerline", segments: [points] }, color: "#1122cc", opacity: 1, widthPx: 4, ...rest,
});
const text = (kind: "text" | "callout" | "stamp", format?: NonNullable<CanonicalAnnotationStroke["text"]>["format"]) =>
  stroke(BOX, { widthPx: 1, text: { kind, value: "Mount high\nat 9 ft", fontSizePx: 16, ...(format ? { format } : {}) } });
const LINE = [at(0.1, 0.2), at(0.6, 0.7)];
const OPEN = [at(0.1, 0.2), at(0.3, 0.7), at(0.6, 0.1)];
const TRIANGLE = [...OPEN, OPEN[0]!];
const measure: CanonicalAnnotationStroke["measure"] = {
  kind: "length", scale: { unit: "ft", label: "1/8\" = 1'", display: "ftin", precision: 4, ptPerUnit: 9 }, dim: { leader: 15 },
};

/** Through the job file and back. */
function again(given: CanonicalAnnotationStroke, kind = "pen", turn = 0): ImportMark | null {
  const pieces = walkMarkups({ id: "a1", kind, stroke: given, created_at: "2026-12-01T00:00:00Z" }, {
    pageId: "P1", pageIdOf: () => "P1", turnOf: () => turn,
  });
  const read = JSON.parse(JSON.stringify(pieces));
  expect(read.every(isWalkMarkup)).toBe(true);
  return strokeFromWalkMarkup(read, { turnOf: () => turn, floorOf: () => FLOOR, sizeOf: () => ({ width: 1000, height: 800 }), sourceApp: "walkthru" });
}

const cases: [string, CanonicalAnnotationStroke, "pen" | "highlighter"][] = [
  ["pen", stroke(OPEN, { lineStyle: "dashed", subject: "Pipe", note: "Check it" }), "pen"],
  ["pressure pen", stroke(OPEN, { penType: "pro", penWidths: [1, 0.5, 1.5] }), "pen"],
  ["highlighter", stroke(OPEN, { opacity: 0.4, widthPx: 20 }), "highlighter"],
  ["cut pen", { ...stroke(LINE), geometry: { type: "centerline", segments: [LINE, OPEN] } }, "pen"],
  ["erased pen", { ...stroke(TRIANGLE), geometry: { type: "outline", polygons: [[TRIANGLE], [ring(0.7, 0.7, 0.9, 0.9), ring(0.75, 0.75, 0.8, 0.8)]] } }, "pen"],
  ["line", stroke(LINE, { shape: { kind: "line", midpoint: at(0.4, 0.3), startArrowheadStyle: "slash" } }), "pen"],
  ["measurement", stroke(LINE, { shape: { kind: "line" }, measure }), "pen"],
  ["arrow", stroke(LINE, { shape: { kind: "arrow", arrowheadStyle: "openTriangle" } }), "pen"],
  ["arrow with no head", stroke(LINE, { shape: { kind: "arrow", arrowheadStyle: "none" } }), "pen"],
  ["polyline", stroke(OPEN, { shape: { kind: "polyline", spline: { step: 2 }, arrowheadStyle: "diamond" } }), "pen"],
  ["turned hatched box", stroke(BOX, { rotationDeg: 30, locked: true, groupId: FLOOR, lineStyle: "dotted", shape: { kind: "rect", fillColor: "#ff0000", fillOpacity: 0.5, hatch: "crosshatch" } }), "pen"],
  ["cloud", stroke(TRIANGLE, { lineStyle: "cloud", shape: { kind: "polygon", cloudIntensity: 6 } }), "pen"],
  ["text", text("text"), "pen"],
  ["text with a look", text("text", { bold: true, fontFamily: "Georgia", textAlign: "right", fillColor: "#ffff00", fillOpacity: 0.5, borderColor: "#00ff00", borderWidth: 4, lineStyle: "dashed" }), "pen"],
  ["callout", withCalloutLeader(text("callout"), at(0.1, 0.8), 1000, 800), "pen"],
  ["callout with a look", withCalloutLeader(text("callout", { fillColor: "transparent", borderColor: "#ff0000", verticalAlign: "middle", arrowheadStyle: "diamond" }), at(0.9, 0.8), 1000, 800), "pen"],
  ["highlighted words", stroke(BOX, { widthPx: 1, opacity: 0.4, textMarkup: { kind: "highlight", text: "STAIR A", overlapMode: "uniform", quads: [[at(0.2, 0.3), at(0.5, 0.3), at(0.2, 0.4), at(0.5, 0.4)]] } }), "highlighter"],
  ["underlined words up the side", stroke(BOX, { widthPx: 1, rotationDeg: 270, textMarkup: { kind: "underline", text: "STAIR A", quads: [[at(0.2, 0.3), at(0.5, 0.3), at(0.2, 0.4), at(0.5, 0.4)]] } }), "highlighter"],
  ["picture", stroke(BOX, { widthPx: 1, shape: { kind: "rect" }, image: { src: PNG, width: 40, height: 20 } }), "pen"],
  ["web link", stroke(BOX, { shape: { kind: "rect", fillColor: "#0078d7", fillOpacity: 0.3 }, link: { kind: "url", href: "https://example.com", style: "dashed" } }), "pen"],
  ["page link", stroke(BOX, { shape: { kind: "rect", fillColor: "#0078d7", fillOpacity: 0.3 }, link: { kind: "page", floorId: FLOOR, pageIndex: 0 } }), "pen"],
  ["counter", stroke(TRIANGLE, { color: "#ffffff", widthPx: 1, shape: { kind: "ellipse", fillColor: "#ef4444", fillOpacity: 1 }, counter: { seriesId: "s1", createdAt: 5, seriesStart: 1, displayNumber: 3, pointerAngle: 45 } }), "pen"],
];

/** Numbers that went round a turn can differ in the last place. */
const near = (value: unknown): unknown =>
  typeof value === "number" ? Math.round(value * 1e6) / 1e6
    : Array.isArray(value) ? value.map(near)
    : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([key, each]) => [key, near(each)]))
    : value;

describe("a Walkthru mark keeps its look through a job file", () => {
  it.each(cases)("%s", (_name, given, kind) => {
    const saved = normalizeAnnotationStroke(given);
    expect(saved.ok).toBe(true);
    const back = again(given, kind);
    expect(back?.kind).toBe(kind);
    expect(near(back?.stroke)).toEqual(near(saved.ok && saved.value));
  });

  it.each([90, 180, 270])("on a page saved turned %i degrees", (turn) => {
    for (const [, given, kind] of cases) {
      const back = again(given, kind, turn)!.stroke;
      const box = (points: typeof given.points) => [
        Math.min(...points.map(({ xPct }) => xPct)), Math.min(...points.map(({ yPct }) => yPct)),
        Math.max(...points.map(({ xPct }) => xPct)), Math.max(...points.map(({ yPct }) => yPct)),
      ];
      expect(near(box(back.points))).toEqual(near(box(given.points)));
    }
  });
});

it("puts erased ink from an older Plot file back together, though its pieces carry no rings", () => {
  const box = (x: number) => [{ x, y: 0.2 }, { x: x + 0.1, y: 0.2 }, { x: x + 0.1, y: 0.4 }];
  const piece = (id: string, x: number) => ({ kind: "markup", id, pageId: "P1", shape: "polygon", color: "#12ab34", points: box(x), style: { fill: "#12ab34" } });
  const read = [piece("a1", 0.1), piece("a1:outline:1", 0.4), piece("a1:outline:2", 0.7)];
  expect(read.every(isWalkMarkup)).toBe(true);
  const back = strokeFromWalkMarkup(read as unknown as WalkMarkup[], {
    turnOf: () => 0, floorOf: () => FLOOR, sizeOf: () => ({ width: 600, height: 400 }), sourceApp: "plot",
  })?.stroke;
  expect(back?.geometry).toMatchObject({ type: "outline" });
  expect(back?.geometry?.type === "outline" && back.geometry.polygons).toHaveLength(3);
});

/** A mark as Survey writes it (surveyMarkup.js): rings left open, pictures with no colour. */
function fromSurvey(mark: Record<string, unknown>) {
  const read = { kind: "markup", id: "s1", pageId: "P1", color: "#12ab34", points: [{ x: 0.2, y: 0.2 }], style: {}, ...mark };
  expect(isWalkMarkup(read)).toBe(true);
  return strokeFromWalkMarkup([read as unknown as WalkMarkup], {
    turnOf: () => 0, floorOf: () => FLOOR, sizeOf: () => ({ width: 600, height: 400 }), sourceApp: "survey",
  })?.stroke;
}
const open = [{ x: 0.2, y: 0.2 }, { x: 0.6, y: 0.2 }, { x: 0.6, y: 0.5 }, { x: 0.2, y: 0.5 }];
// The same box turned 30 degrees on a page of 600 by 400.
const turned = [{ x: 0.2, y: 0.2 }, { x: 0.373205, y: 0.35 }, { x: 0.323205, y: 0.479904 }, { x: 0.15, y: 0.329904 }];
const scale = { unit: "ft", label: "1/4\" = 1'", display: "ftin", precision: 4, ptPerUnit: 18 };

describe("a mark out of Survey's job file", () => {
  it("keeps an area's measurement and fill, though its last corner is left out", () => {
    const area = fromSurvey({ shape: "polygon", points: open, measure: { kind: "area", scale }, style: { fill: "#ffcc00", fillOpacity: 0.3 } });
    expect(area).toMatchObject({ measure: { kind: "area" }, shape: { kind: "polygon", fillColor: "#ffcc00" } });
    expect(area?.points).toHaveLength(5);
    expect(fromSurvey({ shape: "polygon", points: open, measure: { kind: "area", scale }, style: { fill: "#ffcc00", hatch: "grid" } }))
      .toMatchObject({ measure: { kind: "area" }, shape: { fillColor: "#ffcc00" } });
  });

  it("keeps a picture, a signature and an audio note, turned as they were", () => {
    const image = { src: PNG, width: 40, height: 20 };
    expect(fromSurvey({ shape: "image", color: undefined, points: open, image })).toMatchObject({ image, color: "#000000" });
    expect(fromSurvey({ shape: "image", color: undefined, points: turned, image })?.rotationDeg).toBeCloseTo(30, 0);
    expect(fromSurvey({ shape: "text", text: "Pull box", box: turned, style: { fontSize: 12 } })?.rotationDeg).toBeCloseTo(30, 0);
  });

  it("keeps a measurement's words on one line where the other app sets them nearer the side of the box", () => {
    const near = [{ x: 0.7, y: 0.39 }, { x: 0.7342, y: 0.39 }, { x: 0.7342, y: 0.42 }, { x: 0.7, y: 0.42 }];
    const style = { fontSize: 6.95, padding: 1.77, align: "center" as const, valign: "middle" as const, fill: "#ffffff" };
    const [a, b] = fromSurvey({ shape: "text", text: "94.4°", points: near.slice(0, 1), box: near, style })!.points;
    const inner = (b!.xPct - a!.xPct) * 600 / 0.75 - 16;
    expect(countWrappedLines("94.4°", inner, 6.95 / 0.75)).toBe(1);
    expect((a!.xPct + b!.xPct) / 2).toBeCloseTo(0.7171, 6);
    // Words with room to spare keep the box they came with.
    expect(fromSurvey({ shape: "text", text: "A", box: open, style })?.points[1]?.xPct).toBe(open[1]!.x);
  });

  it("keeps a group, and the look of the marks in it", () => {
    expect(fromSurvey({ shape: "rectangle", points: open, groupId: `grp-${FLOOR}`, style: { dash: "dashed", width: 3 } }))
      .toMatchObject({ groupId: FLOOR, lineStyle: "dashed", widthPx: 4 });
    expect(fromSurvey({ shape: "rectangle", points: open, groupId: "old", style: { dash: "dashed" } })).toMatchObject({ lineStyle: "dashed" });
  });

  it("leaves plain words where they are when Survey keeps them further off the side of the box", () => {
    const boxOf = (given: WalkMarkup["points"], style: object, page = { width: 1000, height: 800 }) => {
      const read = strokeFromWalkMarkup([{
        id: "t1", pageId: "P1", shape: "text", points: [given[0]!], box: given, text: "Confirm height with owner", color: "#ff0000",
        style: { fontSize: 10.5, padding: 6, ...style },
      }], { turnOf: () => 0, floorOf: () => FLOOR, sizeOf: () => page, sourceApp: "survey" })!.stroke.points;
      return read.map(({ xPct, yPct }) => [xPct * page.width, yPct * page.height]);
    };
    const spots = [{ x: 0.2, y: 0.3 }, { x: 0.4, y: 0.3 }, { x: 0.4, y: 0.4 }, { x: 0.2, y: 0.4 }];
    // Walkthru sets plain words 1.5 pt off the side, Survey 6: the box steps in 4.5 all round.
    const [from, , to] = boxOf(spots, {});
    [from![0], from![1], to![0], to![1]].forEach((value, i) => expect(value).toBeCloseTo([204.5, 244.5, 395.5, 315.5][i]!, 0));
    // A turned box steps in along its own sides.
    const turned = boxOf([{ x: 0.4, y: 0.3 }, { x: 0.4, y: 0.6 }, { x: 0.3, y: 0.6 }, { x: 0.3, y: 0.3 }], {});
    [turned[0]![0], turned[0]![1], turned[2]![0], turned[2]![1]].forEach((value, i) => expect(value).toBeCloseTo([395.5, 244.5, 304.5, 475.5][i]!, 0));
    // A box you can see keeps its size.
    expect(boxOf(spots, { fill: "#ffee00" })[0]).toEqual([200, 240]);
    expect(boxOf(spots, { border: "#111111", borderWidth: 1 })[0]).toEqual([200, 240]);
  });

  it("keeps underlined words set to blend evenly", () => {
    for (const shape of ["underline", "strikeout", "squiggly"]) {
      expect(fromSurvey({ shape, text: "STAIR", points: open, boxes: [{ x: 0.2, y: 0.2, width: 0.4, height: 0.3 }], style: { opacity: 0.5, blend: "uniform" } }))
        .toMatchObject({ opacity: 0.5, textMarkup: { kind: shape } });
    }
  });

  it("keeps the measurement of an arrow, the bend and the number of a bent line, and small or huge print", () => {
    const line = [{ x: 0.1, y: 0.1 }, { x: 0.6, y: 0.1 }];
    expect(fromSurvey({ shape: "arrow", points: line, measure: { kind: "length", scale }, style: { endHead: "openCircle" } }))
      .toMatchObject({ measure: { kind: "length" }, shape: { kind: "line" } });
    const bent = fromSurvey({ shape: "line", points: line, measure: { kind: "length", scale }, style: { dash: "dashed", midpoint: { x: 0.3, y: 0.2 } } });
    expect(bent).toMatchObject({ lineStyle: "dashed", shape: { kind: "polyline" }, measure: { kind: "polylength", scale } });
    expect(bent!.points).toHaveLength(25);
    expect(bent!.points[0]).toEqual({ xPct: 0.1, yPct: 0.1 });
    expect(bent!.points[12]!.xPct).toBeCloseTo(0.3);
    expect(bent!.points[12]!.yPct).toBeCloseTo(0.2);
    expect(bent!.points[24]).toEqual({ xPct: 0.6, yPct: 0.1 });
    expect(fromSurvey({ shape: "text", text: "A", box: open, style: { fontSize: 3 } })?.text?.fontSizePx).toBe(6);
  });

  it("makes a sticky note its little square, with the words as its note", () => {
    expect(fromSurvey({ shape: "text", text: "Ask the owner", color: "#000000", box: open, style: { fontSize: 12, sticky: "#ffd43b" } }))
      .toMatchObject({ note: "Ask the owner", shape: { kind: "rect", fillColor: "#ffd43b", fillOpacity: 1, sticky: true } });
  });

  it("sends a sticky note on as one, with the words the walk gave it (KAL-1055)", () => {
    const came = fromSurvey({ shape: "text", text: "Ask the owner", color: "#000000", box: open, style: { fontSize: 12, sticky: "#ffd43b" } })!;
    const out = (stroke: typeof came) => walkMarkups({ id: "m1", kind: "pen", stroke } as unknown as Parameters<typeof walkMarkups>[0], { pageId: "P1" })[0];
    expect(out({ ...came, note: "Owner says yes" })).toMatchObject({ shape: "text", text: "Owner says yes", box: open, style: { sticky: "#ffd43b" } });
    expect(out({ ...came, note: "Owner says yes" })).not.toHaveProperty("note");
    // A square the person drew, with the same Fill and a Note, stays a square.
    expect(out({ ...came, shape: { kind: "rect", fillColor: "#ffd43b", fillOpacity: 1 } })).toMatchObject({ shape: "rectangle", note: "Ask the owner" });
  });

  it("sets a callout's words in the middle, as Survey draws them", () => {
    const callout = { shape: "callout", text: "Door 12", points: [{ x: 0.1, y: 0.8 }, { x: 0.15, y: 0.4 }, { x: 0.2, y: 0.2 }], box: open };
    expect(fromSurvey({ ...callout, style: { fontSize: 12, padding: 6 } })?.text?.format?.verticalAlign).toBe("middle");
    expect(fromSurvey({ ...callout, style: { fontSize: 12, padding: 6, valign: "top" } })?.text?.format?.verticalAlign).toBe("top");
  });
});
