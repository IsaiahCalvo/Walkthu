import { expect, it } from "vitest";
import { eraserHitTest, makeStroke, markPoint as p, type MarkStroke, type PlanMark } from "./marks";
import { duplicateStroke, editablePlanMark, pickPlanMark } from "./markSelection";

function row(stroke: MarkStroke, id = "a"): PlanMark {
  return { id, walkthrough_id: "walk", floor_id: "floor", page_index: 0, version: 1, deleted_at: null, stroke };
}
const path = [p(0.1, 0.5), p(0.9, 0.5)];
const line = makeStroke("line", path);

it.each([6, 12, 24] as const)("respects a %i point eraser radius through zoom for taps and swipes", radius => {
  for (const zoom of [0.5, 1, 3]) {
    const height = 500 * zoom;
    for (const gap of [radius - 0.1, radius + 0.1]) {
      const y = 0.5 + gap / height;
      for (const swipe of [[p(0.5, y)], [p(0, y), p(1, y)]]) {
        const hits = eraserHitTest(swipe, 1200 * zoom, height, zoom, radius);
        expect(hits(line)).toBe(gap < radius);
        expect(hits({ ...line, locked: true })).toBe(false);
      }
    }
  }
});

it("picks the topmost painted mark without sorting the source, including a locked overlay", () => {
  const base = row(line);
  const high = row({ ...line, stackOrder: 4 }, "high");
  const locked = row({ ...line, locked: true, stackOrder: 4 }, "locked");
  const later = row(line, "later");
  const calibration = row({ ...line, locked: true, opacity: 0, stackOrder: 8 }, "hidden");
  const marks = [base, high, locked, later, calibration];
  expect(pickPlanMark(marks, p(0.45, 0.5), 1200, 600, 1)).toBe(locked);
  expect(editablePlanMark(locked)).toBe(false);
  expect(marks.map(mark => mark.id)).toEqual(["a", "high", "locked", "later", "hidden"]);
  expect(pickPlanMark(marks, p(0.45, 0.521), 1200, 600, 1)).toBeNull();
  expect(pickPlanMark(marks, p(0.45, 0.521), 600, 300, 0.5)).toBe(locked);
  expect(pickPlanMark(marks, p(0.3, 0.5), 0, 900, 1)).toBeNull();
});

it("uses visible curve, fills, and callout text geometry, not an empty bounding box", () => {
  const curve = row({ ...line, shape: { kind: "line", midpoint: p(0.5, 0.25) } });
  const outline = row(makeStroke("rectangle", [p(0.25, 0.15), p(0.75, 0.75)]));
  const fill = row({ ...outline.stroke, shape: { kind: "rect", fillColor: "#ff0000" } });
  const note = row(makeStroke("callout", [p(0.1, 0.9), p(0.4, 0.3)], "Label", 1200));
  const pick = (mark: PlanMark, x: number, y: number) => pickPlanMark([mark], p(x,y), 1200, 1000, 1);
  expect(pick(curve, 0.5, 0.25)).toBe(curve);
  expect(pick(curve, 0.5, 0.5)).toBeNull();
  expect(pick(outline, 0.5, 0.5)).toBeNull();
  expect(pick(outline, 0.25, 0.5)).toBe(outline);
  expect(pick(fill, 0.5, 0.5)).toBe(fill);
  expect(pick(note, 0.6, 0.33)).toBe(note);
  expect(pick(note, 0.1, 0.9)).toBe(note);
});

it("offsets every segment together at a page edge, preserving color, leader, and curve metadata", () => {
  const note = { ...makeStroke("callout", [p(0.98, 1), p(0.5, 0.9)], "Door", 700), rotationDeg: 12 };
  const original = structuredClone(note);
  const copy = duplicateStroke(note);
  expect(copy.text).toEqual(note.text);
  expect(copy.rotationDeg).toBe(12);
  expect(copy.geometry!.segments[0]).toEqual(copy.points);
  const dx = copy.points[0]!.xPct - note.points[0]!.xPct;
  for (const [s, segment] of copy.geometry!.segments.entries()) {
    for (const [i, point] of segment.entries()) {
      const old = note.geometry!.segments[s]![i]!;
      expect(point.xPct - old.xPct).toBeCloseTo(dx);
      expect(point.yPct - old.yPct).toBeCloseTo(-0.02);
      expect(point.xPct).toBeLessThanOrEqual(1);
      expect(point.yPct).toBeLessThanOrEqual(1);
    }
  }
  expect(note).toEqual(original);
  const curve = { ...line, shape: { kind: "arrow" as const, midpoint: p(0.5, 0.25), arrowheadStyle: "vShape" as const } };
  expect(duplicateStroke(curve).shape).toEqual({ ...curve.shape, midpoint: p(0.52, 0.27) });
});

it("leaves unsupported and linked strokes read-only instead of dropping their metadata", () => {
  for (const extra of [{ measure: {} }, { layerId: "locked" }, { textMarkup: {} }, { groupId: "shared" },
    { shape: { kind: "stamp" } }, { shape: { kind: "line", arrowheadStyle: "later" } },
    { lineStyle: "unknown" }, { points: [p(0.8, 0.2)] }, { widthPx: 0 }, { geometry: { type: "outline" } }]) {
    expect(editablePlanMark(row({ ...line, ...extra } as MarkStroke))).toBe(false);
  }
  for (const tool of ["pen", "highlighter", "rectangle", "ellipse", "line", "arrow", "callout"] as const) {
    const native = makeStroke(tool, [p(0.1, 0.2), p(0.7, 0.9)], "Note", 400);
    expect(editablePlanMark(row(native))).toBe(true);
    expect(editablePlanMark(row(duplicateStroke(native)))).toBe(true);
  }
});
