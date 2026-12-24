import { describe, expect, it } from "vitest";
import type { CanonicalAnnotationStroke as Stroke } from "./geometry-eraser";
import { fullEraserSweep } from "./full-eraser";

const p = (x: number, y: number) => ({ xPct: x / 1000, yPct: y / 500 });
const line: Stroke = { points: [p(100, 200), p(900, 200)], color: "#000", widthPx: 2, opacity: 1 };
const box = (x: number, y: number, w: number, h: number) =>
  [p(x, y), p(x+w, y), p(x+w, y+h), p(x, y+h), p(x, y)];
const hit = (x: number, y: number, xx = x, yy = y, radius = 10) =>
  fullEraserSweep(p(x, y), p(xx, yy), 1000, 500, radius, 1);

describe("Full eraser ink", () => {
  it("handles interior crossings, the exact screen radius and taps on dots", () => {
    expect(hit(500, 150, 500, 250)(line)).toBe(true);
    expect(hit(500, 211)(line)).toBe(true);
    expect(hit(500, 212)(line)).toBe(false);
    expect(hit(500, 205, 500, 205, 2)(line)).toBe(false);
    expect(hit(500, 150, 500, 250)({ ...line, points: [p(500, 220)] })).toBe(true);
    expect(hit(500, 200)({ ...line, locked: true })).toBe(false);
    expect(hit(500, 200)({ ...line, opacity: 0 })).toBe(false);
  });

  it("never bridges disjoint centerlines or an outline hole", () => {
    const segments = [[p(100, 200), p(200, 200)], [p(800, 200), p(900, 200)]];
    const split: Stroke = { ...line, points: segments[0]!, geometry: { type: "centerline", segments } };
    expect(hit(500, 150, 500, 250)(split)).toBe(false);
    expect(hit(850, 150, 850, 250)(split)).toBe(true);
    const hollow: Stroke = {
      ...line, points: box(100, 40, 800, 400), geometry: { type: "outline", polygons: [[box(100, 40, 800, 400), box(300, 100, 400, 200)]] },
    };
    expect(hit(500, 200)(hollow)).toBe(false);
    expect(hit(200, 200)(hollow)).toBe(true);
    expect(hit(500, 200, 900, 200)(hollow)).toBe(true);
  });

  it("respects a rotated image footprint and the path of a diagonal swipe", () => {
    const image: Stroke = {
      ...line, image: { src: "data:image/png;base64,", width: 200, height: 200 },
      points: [p(500, 100), p(600, 200), p(500, 300), p(400, 200), p(500, 100)],
    };
    expect(hit(420, 120)(image)).toBe(false);
    expect(hit(500, 200)(image)).toBe(true);
    expect(hit(200, 110, 600, 480)(image)).toBe(false);
    expect(hit(200, 110, 800, 310)(image)).toBe(true);
  });

  it("uses separate highlight quads and only the line of an underline", () => {
    const highlight: NonNullable<Stroke["textMarkup"]> = {
      kind: "highlight", text: "two lines",
      quads: [
        [p(100, 100), p(400, 100), p(100, 160), p(400, 160)],
        [p(600, 300), p(900, 300), p(600, 360), p(900, 360)],
      ],
    };
    expect(hit(200, 110)({ ...line, textMarkup: highlight })).toBe(true);
    expect(hit(200, 210, 800, 210)({ ...line, textMarkup: highlight })).toBe(false);
    const underline = { ...line, textMarkup: { ...highlight, kind: "underline" as const } };
    expect(hit(200, 110)(underline)).toBe(false);
    expect(hit(200, 152)(underline)).toBe(true);
  });

  it("rotates text around the rendered top-left and honors right/bottom alignment", () => {
    const points = [p(500, 100), p(500, 400), p(400, 400), p(400, 100), p(500, 100)];
    const note: Stroke = {
      ...line, points, rotationDeg: 90,
      text: { kind: "text", value: "Door", fontSizePx: 20, format: { textAlign: "right", verticalAlign: "bottom" } },
    };
    expect(hit(415, 378)(note)).toBe(true);
    expect(hit(485, 125)(note)).toBe(false);
    expect(hit(525, 115)(note)).toBe(false);
  });

  it("distinguishes wrapped words, white space, an empty line and a visible callout border", () => {
    const points = box(100, 100, 200, 200);
    const text = { kind: "callout" as const, value: "Entrance    door to hallway\n\nB", fontSizePx: 24 };
    const note = { ...line, points, text: { ...text, format: { borderOpacity: 0 } } };
    expect(hit(115, 118)(note)).toBe(true);
    expect(hit(122, 150)(note)).toBe(true);
    expect(hit(122, 176)(note)).toBe(false);
    expect(hit(115, 210)(note)).toBe(true);
    expect(hit(300, 240)(note)).toBe(false);
    expect(hit(300, 240)({ ...note, text })).toBe(true);
  });
});
