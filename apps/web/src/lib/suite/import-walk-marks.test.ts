import { expect, it } from "vitest";
import { normalizeAnnotationStroke, type CanonicalAnnotationStroke } from "@/lib/annotation-mutation";
import { walkMarkups } from "@/vendor/survey-viewer/src/suite/walkMarkup.js";
import { paintedMarkup, strokeFromPaintedMarkup } from "./import-walk-marks";

const FLOOR = "0b7f1f0e-6a4f-4b5c-9f6a-3a1c5f0f7a11";
const LINKED = "7c1d2e3f-0a1b-4c2d-8e3f-4a5b6c7d8e9f";
const GROUP = "5a5a5a5a-1b1b-4c4c-8d8d-6e6e6e6e6e6e";
const at = (...points: number[][]) => points.map(([xPct, yPct]) => ({ xPct, yPct }));
const box = at([0.2, 0.3], [0.4, 0.3], [0.4, 0.5], [0.2, 0.5], [0.2, 0.3]);
const line = (points: ReturnType<typeof at>, rest: object = {}) => ({
  color: "#1122cc", opacity: 0.6, widthPx: 4, points, geometry: { type: "centerline", segments: [points] }, ...rest,
}) as CanonicalAnnotationStroke;
const round = (value: unknown): unknown => JSON.parse(JSON.stringify(value), (_key, part) => (typeof part === "number" ? Math.round(part * 1e5) / 1e5 : part));

const strokes: [string, object, ("pen" | "highlighter")?][] = [
  ["a dashed pen line", line(at([0.1, 0.1], [0.4, 0.2], [0.5, 0.6]), { lineStyle: "dashed" })],
  ["a pen line whose width changes", line(at([0.1, 0.1], [0.4, 0.2]), { penType: "pro", penWidths: [0.5, 1.5] })],
  ["a pen line the eraser cut in two", line(at([0.1, 0.1], [0.2, 0.2]), { geometry: { type: "centerline", segments: [at([0.1, 0.1], [0.2, 0.2]), at([0.4, 0.4], [0.5, 0.5])] } })],
  ["ink with a hole the eraser made", line(at([0.1, 0.1], [0.5, 0.1], [0.5, 0.5]), {
    geometry: { type: "outline", polygons: [[at([0.1, 0.1], [0.5, 0.1], [0.5, 0.5]), at([0.3, 0.15], [0.4, 0.15], [0.4, 0.25])], [at([0.7, 0.7], [0.8, 0.7], [0.8, 0.8])]] },
  })],
  ["a highlighter line", line(at([0.1, 0.1], [0.4, 0.2])), "highlighter"],
  ["a filled, hatched rectangle", line(box, { shape: { kind: "rect", fillColor: "#ffcc00", fillOpacity: 0.3, hatch: "diagonal" }, subject: "Wall", note: "Check it", groupId: GROUP, locked: true })],
  ["a cloud round a polygon", line(at([0.1, 0.1], [0.4, 0.1], [0.3, 0.4], [0.1, 0.1]), { lineStyle: "cloud", shape: { kind: "polygon", cloudIntensity: 5 } })],
  ["an ellipse", line(at([0.4, 0.3], [0.3, 0.4], [0.2, 0.3], [0.3, 0.2], [0.4, 0.3]), { shape: { kind: "ellipse" } })],
  ["a bent line", line(at([0.1, 0.1], [0.5, 0.5]), { shape: { kind: "line", midpoint: at([0.4, 0.1])[0] } })],
  ["an arrow with both ends", line(at([0.1, 0.1], [0.5, 0.5]), { shape: { kind: "arrow", arrowheadStyle: "openCircle", startArrowheadStyle: "diamond" } })],
  ["a curved line", line(at([0.1, 0.1], [0.2, 0.2], [0.3, 0.2]), { shape: { kind: "polyline", spline: { step: 2 } } })],
  ["a length", line(at([0.1, 0.1], [0.5, 0.5]), { shape: { kind: "line" }, measure: { kind: "length" } })],
  ["a wall area", line(at([0.1, 0.1], [0.4, 0.1], [0.3, 0.4], [0.1, 0.1]), { shape: { kind: "polygon" }, measure: { kind: "wallArea", depth: 10 } })],
  ["a styled text box", line(box, { widthPx: 1, text: { kind: "text", value: "Move this", fontSizePx: 20, format: { bold: true, fontFamily: "Georgia", textAlign: "center", borderColor: "#ff0000", borderOpacity: 1, borderWidth: 2, fillColor: "#ffffff", fillOpacity: 0.5 } } })],
  ["plain words", line(box, { widthPx: 1, text: { kind: "text", value: "Move this", fontSizePx: 14 } })],
  ["a picture", line(box, { opacity: 1, shape: { kind: "rect" }, image: { src: "data:image/png;base64,iVBORw0KGgo=", width: 10, height: 10 } })],
  ["a web link", line(box, { shape: { kind: "rect" }, link: { kind: "url", href: "https://example.com", style: "dashed" } })],
  ["a link to a page", line(box, { shape: { kind: "rect" }, link: { kind: "page", floorId: FLOOR, pageIndex: 0, style: "box" } })],
  ["a link to a spot on a page", line(box, { shape: { kind: "rect" }, link: { kind: "area", floorId: FLOOR, pageIndex: 0, rect: { x: 0.1, y: 0.2, width: 0.3, height: 0.1 }, style: "box" } })],
  ["a counter", { ...line(at([0.4, 0.3], [0.3, 0.4], [0.2, 0.3], [0.3, 0.2], [0.4, 0.3]), { shape: { kind: "ellipse", fillColor: "#00aa55", fillOpacity: 1 } }), color: "#ffffff", opacity: 1, counter: { seriesId: "s1", createdAt: 5, seriesStart: 1, displayNumber: 3, pointerAngle: 90, numberColor: "#ffffff" } }],
];

/** What the file has no place for, or says another way with the same look. */
const known = (stroke: CanonicalAnnotationStroke) => {
  const { widthPx, ...rest } = round(stroke) as CanonicalAnnotationStroke;
  if (rest.link?.kind === "page" || rest.link?.kind === "area") rest.link = { ...rest.link, floorId: LINKED };
  return rest.text || rest.image || rest.counter ? rest : { ...rest, widthPx };
};

it.each(strokes)("brings back %s as it was", (_name, given, kind = "pen") => {
  const checked = normalizeAnnotationStroke(given);
  if (!checked.ok) throw new Error("The mark in this test is not one Walkthru can save.");
  for (const turn of [0, 90, 180, 270]) {
    const markups = walkMarkups({ id: "m1", kind, stroke: checked.value, created_at: "2026-12-27T00:00:00Z" }, {
      pageId: "P1", pageIdOf: () => "P2", turnOf: () => turn,
    });
    const parts = markups.map((markup) => paintedMarkup.parse(JSON.parse(JSON.stringify(markup))));
    const back = strokeFromPaintedMarkup(parts, { width: 600, height: 400, turn, linkPage: () => ({ floorId: LINKED, turn }) });
    expect(back && known(back)).toEqual(known(checked.value));
    expect(Boolean(parts[0].style.highlighter)).toBe(kind === "highlighter");
  }
});

it("brings back a callout where it was, words, arrow and look", () => {
  const leader = at([0.1, 0.1], [0.15, 0.4], [0.2, 0.4]);
  const stroke = line(box, { widthPx: 1, geometry: { type: "centerline", segments: [box, leader] }, text: { kind: "callout", value: "Here", fontSizePx: 16 } });
  const [markup] = walkMarkups({ id: "m1", kind: "pen", stroke, created_at: "" }, { pageId: "P1" });
  const back = strokeFromPaintedMarkup([paintedMarkup.parse(markup)], { width: 600, height: 400, turn: 0, linkPage: () => null });
  // Nobody styled it, so nothing says how it looks: Walkthru's own look stays.
  expect(back?.text).toEqual({ kind: "callout", value: "Here", fontSizePx: 16 });
  expect(back?.points).toEqual(box);
  expect(back?.geometry.type === "centerline" && back.geometry.segments[1].slice(0, 2)).toEqual(leader.slice(0, 2));
});

it("brings back a text highlight over its words", () => {
  const quads = [at([0.1, 0.1], [0.5, 0.1], [0.1, 0.2], [0.5, 0.2])];
  const stroke = line([quads[0][0], quads[0][3]!], { textMarkup: { kind: "highlight", text: "door", quads, overlapMode: "uniform" } });
  const [markup] = walkMarkups({ id: "m1", kind: "pen", stroke, created_at: "" }, { pageId: "P1" });
  const back = strokeFromPaintedMarkup([paintedMarkup.parse(markup)], { width: 600, height: 400, turn: 0, linkPage: () => null });
  expect(back?.textMarkup).toEqual({ kind: "highlight", text: "door", quads, overlapMode: "uniform" });
  expect(back?.opacity).toBe(0.6);
});

it("keeps a link's box when its page did not come along", () => {
  const stroke = line(box, { shape: { kind: "rect" }, link: { kind: "page", floorId: FLOOR, pageIndex: 0 } });
  const [markup] = walkMarkups({ id: "m1", kind: "pen", stroke, created_at: "" }, { pageId: "P1", pageIdOf: () => "P9" });
  const back = strokeFromPaintedMarkup([paintedMarkup.parse(markup)], { width: 600, height: 400, turn: 0, linkPage: () => null });
  expect(back?.link).toBeUndefined();
  expect(back?.shape?.kind).toBe("rect");
});
