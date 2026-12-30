import { describe, expect, it } from "vitest";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import type { CanonicalAnnotationStroke } from "../stroke-layer/geometry-eraser";
import { editedOwnMark, ownMarkFacts } from "./own-mark-facts";

const page = { width: 600, height: 400 };
const ring = [[0.1, 0.25], [0.3, 0.25], [0.3, 0.5], [0.1, 0.5], [0.1, 0.25]].map(([xPct, yPct]) => ({ xPct: xPct!, yPct: yPct! }));
const box = (extra: Partial<CanonicalAnnotationStroke> = {}) => ({
  points: ring,
  geometry: { type: "centerline", segments: [ring] },
  color: "#ff0000",
  opacity: 1,
  widthPx: 2,
  shape: { kind: "rect", fillColor: "#00ff00", fillOpacity: 1 },
  ...extra,
}) as unknown as CanonicalAnnotationStroke;
const facts = (stroke: CanonicalAnnotationStroke) =>
  ownMarkFacts({ id: "a", walkthrough_id: "w", floor_id: "f", pageIndex: 0, kind: "pen", updated_at: "", stroke } as unknown as AnnotationRecord, page)!;

describe("a mark drawn here in the Properties panel", () => {
  it("counts the ink's own width in a flat pen stroke's height", () => {
    const flat = [{ xPct: 0.1, yPct: 0.5 }, { xPct: 0.3, yPct: 0.5 }];
    const read = facts(box({ shape: undefined, points: flat, geometry: { type: "centerline", segments: [flat] }, widthPx: 8 } as never));
    expect(read.height).toBeGreaterThan(0.005);
    expect(read.width).toBeGreaterThan(0.2);
  });

  it("reads its size, its colours and its words", () => {
    const read = facts(box({ subject: "Door", note: "Check it" }));
    expect(read).toMatchObject({
      kind: "Rectangle", movable: true, sizable: true, turnable: true, turn: 0,
      colours: ["#ff0000", "#00ff00"], subject: "Door", note: "Check it",
    });
    expect(read.width).toBeCloseTo(0.2);
    expect(read.height).toBeCloseTo(0.25);
    expect(facts(box({ locked: true }))).toMatchObject({ locked: true, movable: false, sizable: false });
  });

  it("changes one colour wherever it is used", () => {
    const next = editedOwnMark(box({ color: "#00FF00" }), { kind: "recolour", from: "rgb(0, 255, 0)", to: "#0000ff" }, page)!;
    expect([next.color, next.shape?.fillColor]).toEqual(["#0000ff", "#0000ff"]);
    expect(editedOwnMark(box(), { kind: "recolour", from: "#123456", to: "#0000ff" }, page)).toBeNull();
  });

  it("reads and changes a Counter's pin and its number", () => {
    const pin = box({ color: "#ffffff", counter: { seriesId: "s", seriesName: "Count 1", seriesStart: 1, displayNumber: 1, numberColor: "#ffffff" } } as never);
    expect(facts(pin).colours).toEqual(["#ffffff", "#00ff00"]);
    const next = editedOwnMark(pin, { kind: "recolour", from: "#ffffff", to: "#000000" }, page)!;
    expect([next.color, next.counter?.numberColor, next.shape?.fillColor]).toEqual(["#000000", "#000000", "#00ff00"]);
  });

  it("holds its own top left corner when its size is typed, turned or not", () => {
    const wide = facts(editedOwnMark(box(), { kind: "size", field: "w", value: 0.4 }, page)!);
    expect(wide.width).toBeCloseTo(0.4);
    expect([wide.box.left, wide.box.top]).toEqual([expect.closeTo(0.1), expect.closeTo(0.25)]);

    const turned = editedOwnMark(box(), { kind: "turn", angle: 90 }, page)!;
    const before = facts(turned);
    const after = facts(editedOwnMark(turned, { kind: "size", field: "w", value: 0.3 }, page)!);
    expect(before.turn).toBeCloseTo(90);
    // Turned a quarter, its own top left corner shows at the top right.
    expect([after.box.right, after.box.top]).toEqual([expect.closeTo(before.box.right), expect.closeTo(before.box.top)]);
    expect(after.width).toBeCloseTo(0.3);
  });

  it("keeps blank words off the mark, and a locked mark as it is", () => {
    const next = editedOwnMark(box({ subject: "Door" }), { kind: "words", words: { subject: "  " } }, page)!;
    expect("subject" in next).toBe(false);
    expect(editedOwnMark(box(), { kind: "words", words: { subject: " " } }, page)).toBeNull();
    expect(editedOwnMark(box({ locked: true }), { kind: "words", words: { note: "x" } }, page)).toBeNull();
  });
});
