import { describe, expect, it } from "vitest";
import { normalizeAnnotationStroke, type CanonicalAnnotationStroke } from "@/lib/annotation-mutation";
import { withCalloutLeader } from "@/components/viewer/stroke-layer/callout-leader";
import { walkMarkups } from "@/vendor/survey-viewer/src/suite/walkMarkup.js";
import { isWalkMarkup, strokeFromWalkMarkup, type ImportMark } from "./import-walk-marks";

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
  return strokeFromWalkMarkup(read, { turnOf: () => turn, floorOf: () => FLOOR });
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
