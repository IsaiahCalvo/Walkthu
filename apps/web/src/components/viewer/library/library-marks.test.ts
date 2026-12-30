// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { normalizeAnnotationStroke, type AnnotationPoint, type CanonicalAnnotationStroke } from "@/lib/annotation-mutation";
import { counterRing } from "@/lib/counter-marks";
import { reviewStampItems } from "@/vendor/survey-viewer/src/markLibrary/reviewStamps.js";
import { withCalloutLeader } from "../stroke-layer/callout-leader";
import type { CopiedMark } from "../stroke-layer/mark-clipboard";
import { turnPoint } from "../selection/rotation";
import { marksFromLibrary, paintOf } from "./library-to-marks";
import { libraryPayloadFromMarks, type SurveyObject } from "./marks-to-library";

const page = { width: 600, height: 800 };
const at = (x: number, y: number): AnnotationPoint => ({ xPct: x / 600, yPct: y / 800 });
const boxRing = (l: number, t: number, w: number, h: number, angle = 0) => {
  const middle = { x: l + w / 2, y: t + h / 2 };
  const corners = [[l, t], [l + w, t], [l + w, t + h], [l, t + h]].map(([x, y]) => turnPoint({ x: x!, y: y! }, middle, angle));
  return [...corners, corners[0]!].map((point) => at(point.x, point.y));
};
const mark = (points: AnnotationPoint[], rest: Partial<CanonicalAnnotationStroke> = {}, kind: CopiedMark["kind"] = "pen"): CopiedMark => ({
  kind,
  stroke: { points, geometry: { type: "centerline", segments: [points] }, color: "#ef4444", opacity: 0.8, widthPx: 4, ...rest },
});
const PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

const samples: Record<string, CopiedMark> = {
  rectangle: mark(boxRing(100, 100, 80, 40), { shape: { kind: "rect", fillColor: "#00ff00", fillOpacity: 0.5, hatch: "grid" }, lineStyle: "dashed", subject: "Door", note: "Fix it" }),
  "turned rectangle": mark(boxRing(100, 100, 80, 40, 30), { shape: { kind: "rect" }, rotationDeg: 30 }),
  cloud: mark(boxRing(100, 100, 80, 40), { shape: { kind: "rect", cloudIntensity: 3 }, lineStyle: "cloud" }),
  ellipse: mark(counterRing({ x: 200, y: 200 }, 30, page), { shape: { kind: "ellipse" } }),
  polygon: mark([at(100, 100), at(200, 100), at(150, 180), at(100, 100)], { shape: { kind: "polygon", fillColor: "#112233", fillOpacity: 1 } }),
  polyline: mark([at(100, 100), at(200, 100), at(150, 180)], { shape: { kind: "polyline", arrowheadStyle: "diamond" }, lineStyle: "dotted" }),
  curve: mark([at(100, 100), at(120, 120), at(150, 125), at(170, 150), at(200, 160)], { shape: { kind: "polyline", spline: { step: 2 } } }),
  line: mark([at(200, 100), at(100, 180)], { shape: { kind: "line" }, lineStyle: "longDash" }),
  arrow: mark([at(100, 100), at(200, 180)], { shape: { kind: "arrow", arrowheadStyle: "openCircle", startArrowheadStyle: "slash", midpoint: at(140, 150) } }),
  pen: mark([at(100, 100), at(120, 110), at(140, 105)]),
  "pen of changing width": mark([at(100, 100), at(120, 110), at(140, 105)], { penType: "pro", penWidths: [0.5, 1, 0.7] }),
  highlighter: mark([at(100, 100), at(160, 100)], { opacity: 0.4 }, "highlighter"),
  text: mark(boxRing(100, 100, 120, 30), { text: { kind: "text", value: "Hello", fontSizePx: 16 }, widthPx: 1 }),
  "boxed text": mark(boxRing(100, 100, 120, 30, 20), {
    rotationDeg: 20,
    widthPx: 1,
    text: {
      kind: "text", value: "Two\nlines", fontSizePx: 20,
      format: {
        bold: true, borderColor: "#0000ff", borderOpacity: 1, borderWidth: 2, fillColor: "#ffffff", fillOpacity: 0.5,
        fontFamily: "Georgia", italic: true, strike: true, textAlign: "center", underline: true, verticalAlign: "middle",
      },
    },
  }),
  stamp: mark(boxRing(100, 100, 120, 60), { opacity: 1, widthPx: 8 / 3, text: { kind: "stamp", value: "NOT FOR CONSTRUCTION", fontSizePx: 14.667 } }),
  counter: mark(counterRing({ x: 200, y: 200 }, 14, page), {
    color: "#ffffff", opacity: 1, widthPx: 1,
    shape: { kind: "ellipse", fillColor: "#ef4444", fillOpacity: 1 },
    counter: { seriesId: "series-1", createdAt: 5, seriesStart: 1, displayNumber: 4, pointerAngle: 225, seriesName: "Doors" },
  }),
  link: mark(boxRing(100, 100, 80, 20), { shape: { kind: "rect" }, link: { kind: "url", href: "https://example.com", style: "dashed" } }),
  "audio note": mark(boxRing(100, 100, 32, 32), {
    color: "#000000", opacity: 1, widthPx: 1, shape: { kind: "rect" }, image: { src: PNG, width: 43, height: 43 },
    audio: { src: "data:audio/webm;base64,AAAA", durationMs: 1200, name: "Note" },
  }),
  signature: mark(boxRing(100, 100, 90, 30, 90), {
    color: "#000000", opacity: 1, widthPx: 1, shape: { kind: "rect" }, image: { src: PNG, width: 120, height: 40 }, subject: "Signature", rotationDeg: 90,
  }),
  measurement: mark([at(100, 100), at(200, 100)], {
    shape: { kind: "line" }, measure: { kind: "length", scale: { ptPerUnit: 9, unit: "ft", label: '1/8" = 1\'' }, label: "Run" },
  }),
};

function near(got: readonly AnnotationPoint[], want: readonly AnnotationPoint[], points = 0.3) {
  expect(got).toHaveLength(want.length);
  got.forEach((point, index) => {
    expect(Math.abs(point.xPct - want[index]!.xPct) * page.width).toBeLessThan(points);
    expect(Math.abs(point.yPct - want[index]!.yPct) * page.height).toBeLessThan(points);
  });
}

/** Back where it was saved from: the middle of the item's own box. */
async function there(marks: CopiedMark[]) {
  const made = libraryPayloadFromMarks(marks, page)!;
  const { extent } = made.payload;
  const placed = await marksFromLibrary(made.payload, {
    point: { x: extent.left + extent.width / 2, y: extent.top + extent.height / 2 },
    page,
  });
  return { ...made, placed };
}

describe("a mark in the library", () => {
  it.each(Object.keys(samples))("%s comes back as it went in", async (name) => {
    const sample = samples[name]!;
    expect(normalizeAnnotationStroke(sample.stroke).ok).toBe(true);
    const { payload, left, placed } = await there([sample]);
    expect(left).toBe(0);
    expect(payload.items).toHaveLength(1);
    expect(placed.left).toBe(0);
    const [back] = placed.marks;
    expect(back!.kind).toBe(sample.kind);
    const { points, geometry, shape, text, counter, widthPx, opacity, image, ...rest } = back!.stroke;
    const was = sample.stroke;
    near(points, was.points);
    expect(geometry?.type).toBe("centerline");
    if (!was.image && !was.counter && was.text?.kind !== "text") expect(widthPx).toBeCloseTo(was.widthPx, 2);
    expect(opacity).toBeCloseTo(was.opacity, 5);
    expect(rest).toMatchObject({
      color: was.color,
      ...(was.lineStyle ? { lineStyle: was.lineStyle } : {}),
      ...(was.rotationDeg ? { rotationDeg: was.rotationDeg } : {}),
      ...(was.link ? { link: was.link } : {}),
      ...(was.audio ? { audio: was.audio } : {}),
      ...(was.subject ? { subject: was.subject } : {}),
      ...(was.note ? { note: was.note } : {}),
      ...(was.measure ? { measure: was.measure } : {}),
      ...(was.penWidths ? { penWidths: was.penWidths, penType: was.penType } : {}),
    });
    if (was.shape) {
      const { midpoint, ...drawn } = was.shape;
      expect(shape).toMatchObject(drawn);
      if (midpoint) near([shape!.midpoint!], [midpoint]);
    } else expect(shape).toBeUndefined();
    if (was.text) {
      expect(text).toMatchObject({ kind: was.text.kind, value: was.text.value });
      expect(text!.fontSizePx).toBeCloseTo(was.text.fontSizePx, 2);
      expect(text!.format).toEqual(was.text.format);
    }
    if (was.image) expect(image!.src).toBe(was.image.src);
    if (was.counter) expect(counter).toMatchObject({ seriesId: "series-1", displayNumber: 4, seriesName: "Doors", pointerAngle: 225 });
  });

  it("keeps the bend and the number of a line measured in Survey, and the number of a measured arrow", async () => {
    const { payload } = libraryPayloadFromMarks([samples.measurement!], page)!;
    const object = (payload.items[0] as unknown as { object: unknown }).object as { left: number; top: number; width: number; data: Record<string, unknown>; tool?: string };
    const point = { x: page.width / 2, y: page.height / 2 };

    object.tool = "arrow";
    const [arrow] = (await marksFromLibrary(payload, { point, page })).marks;
    expect(arrow!.stroke).toMatchObject({ shape: { kind: "line" }, measure: { kind: "length", label: "Run" } });
    delete object.tool;

    object.data.midpoint = { x: object.left + object.width / 2, y: object.top + 40 };
    const [bent] = (await marksFromLibrary(payload, { point, page })).marks;
    expect(bent!.stroke).toMatchObject({ shape: { kind: "polyline" }, measure: { kind: "polylength", label: "Run" } });
    expect(bent!.stroke.points).toHaveLength(25);
    expect(normalizeAnnotationStroke(bent!.stroke).ok).toBe(true);
  });

  it.each(["top", "middle", "bottom"] as const)("keeps a callout's words at the %s", async (verticalAlign) => {
    const box = mark(boxRing(200, 200, 100, 80), { text: { kind: "callout", value: "See", fontSizePx: 16, format: { verticalAlign } } });
    const { placed } = await there([{ kind: "pen", stroke: withCalloutLeader(box.stroke, at(100, 120), page.width, page.height, at(160, 170)) }]);
    expect(placed.marks[0]!.stroke.text!.format).toMatchObject({ verticalAlign });
  });

  it("keeps a callout's box, bend and tip", async () => {
    const box = mark(boxRing(200, 200, 100, 40), {
      widthPx: 1, opacity: 1,
      text: { kind: "callout", value: "See here", fontSizePx: 16, format: { borderColor: "#0062e6", borderOpacity: 1, borderWidth: 4, fillColor: "#ffffff", fillOpacity: 0.9, lineStyle: "dashed" } },
    });
    const stroke = withCalloutLeader(box.stroke, at(100, 120), page.width, page.height, at(160, 170));
    const { payload, placed } = await there([{ kind: "pen", stroke }]);
    expect(payload.items[0]!.kind).toBe("callout");
    const back = placed.marks[0]!.stroke;
    // It is drawn at the top, and comes back saying so.
    expect(back.text).toEqual({ ...stroke.text, format: { ...stroke.text!.format, verticalAlign: "top" } });
    if (back.geometry?.type !== "centerline" || stroke.geometry?.type !== "centerline") throw new Error("not a callout");
    near(back.geometry.segments[0]!, stroke.geometry.segments[0]!);
    near(back.geometry.segments[1]!, stroke.geometry.segments[1]!, 0.5);
  });

  it("keeps rubbed-out ink as it looks", async () => {
    const ring = [at(100, 100), at(150, 100), at(150, 110), at(100, 110)];
    const other = [at(170, 100), at(190, 100), at(190, 110)];
    const { placed } = await there([
      { kind: "pen", stroke: { points: ring, geometry: { type: "outline", polygons: [[ring], [other]] }, color: "#000000", opacity: 1, widthPx: 4 } },
    ]);
    const back = placed.marks[0]!.stroke.geometry;
    if (back?.type !== "outline") throw new Error("not an outline");
    near(back.polygons[0]![0]!, ring);
    near(back.polygons[1]![0]!, other);
  });
});

describe("placing an item", () => {
  it("puts several marks down together, middle at the press, as one new group", async () => {
    const groupId = "11111111-1111-4111-8111-111111111111";
    const pair = [samples.rectangle!, samples.line!].map((one) => ({ ...one, stroke: { ...one.stroke, groupId } }));
    const { payload } = libraryPayloadFromMarks(pair, page)!;
    const { marks } = await marksFromLibrary(payload, { point: { x: 300, y: 400 }, page });
    expect(marks).toHaveLength(2);
    expect(marks[0]!.stroke.groupId).toBeTruthy();
    expect(marks[0]!.stroke.groupId).not.toBe(groupId);
    expect(marks[1]!.stroke.groupId).toBe(marks[0]!.stroke.groupId);
    const xs = marks.flatMap((one) => one.stroke.points.map((point) => point.xPct * 600));
    expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(300, 0);
  });

  it("keeps the item whole at the edge of the page", async () => {
    const { payload } = libraryPayloadFromMarks([samples.rectangle!], page)!;
    const { marks } = await marksFromLibrary(payload, { point: { x: 599, y: 2 }, page });
    near(marks[0]!.stroke.points, boxRing(520, 0, 80, 40), 3);
  });

  it("fills in a Survey review stamp's name and date", async () => {
    const { marks, left } = await marksFromLibrary(
      (reviewStampItems() as Array<{ payload: unknown }>)[0]!.payload,
      { point: { x: 300, y: 300 }, page, tokens: { authorName: "Pat Lee" } },
    );
    expect(left).toBe(0);
    expect(marks[0]!.stroke.text!.value).toContain("Pat Lee");
    expect(marks[0]!.stroke.text!.value).not.toContain("{{");
  });

  it("measures in the landing page's own scale", async () => {
    const { payload } = libraryPayloadFromMarks([samples.measurement!], page)!;
    const scale = { ptPerUnit: 18, unit: "ft" as const, label: '1/4" = 1\'' };
    const { marks } = await marksFromLibrary(payload, { point: null, page, scale });
    expect(marks[0]!.stroke.measure!.scale).toMatchObject(scale);
  });

  it("counts what a walk can't hold, and leaves out what the library can't", async () => {
    const marker = { kind: "marker", entry: { bounds: { x: 0, y: 0, width: 10, height: 10 } }, categoryName: "Camera" };
    const { payload } = libraryPayloadFromMarks([samples.rectangle!], page)!;
    const placed = await marksFromLibrary({ ...payload, items: [...payload.items, marker] }, { point: null, page });
    expect(placed.marks).toHaveLength(1);
    expect(placed.left).toBe(1);
    const toPage = mark(boxRing(100, 100, 80, 20), {
      shape: { kind: "rect" }, link: { kind: "page", floorId: "11111111-1111-4111-8111-111111111111", pageIndex: 1 },
    });
    expect(libraryPayloadFromMarks([toPage], page)).toBeNull();
    expect(libraryPayloadFromMarks([toPage, samples.line!], page)!.left).toBe(1);
  });

  it("reads the ink another PDF maker's file brought into Survey", async () => {
    const object: SurveyObject = {
      type: "path", left: 10, top: 20, path: [["M", 0, 0], ["Q", 10, 0, 20, 20], ["L", 40, 20]],
      fill: null, stroke: "rgb(0, 0, 255)", strokeWidth: 3, width: 40, height: 20,
    };
    const { marks } = await marksFromLibrary(
      { version: 1, items: [{ kind: "mark", object }], pageWidth: 600, pageHeight: 800, extent: { left: 10, top: 20, width: 40, height: 20 } },
      { point: { x: 30, y: 30 }, page },
    );
    expect(marks[0]!.stroke).toMatchObject({ color: "#0000ff", opacity: 1, widthPx: 4 });
    near([marks[0]!.stroke.points[0]!, marks[0]!.stroke.points.at(-1)!], [at(10, 20), at(50, 40)]);
  });
});

describe("paintOf", () => {
  it("reads Survey's colours", () => {
    expect(paintOf("rgba(255, 0, 0, 0.5)")).toEqual({ hex: "#ff0000", opacity: 0.5 });
    expect(paintOf("#abc")).toEqual({ hex: "#aabbcc", opacity: 1 });
    expect(paintOf("transparent")).toBeNull();
    expect(paintOf("rgba(1,2,3,0)")).toBeNull();
  });
});
