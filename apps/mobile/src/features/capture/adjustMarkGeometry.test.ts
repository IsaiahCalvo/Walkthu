import { updatedPlanMark } from "./markSelection";
import { describe, expect, it } from "vitest";
import { adjustmentGrips, closestGrip, dragMark, handlePosition, quickBarPlace, screenToSource, twoTouchFrame } from "./adjustMarkGeometry";
import { makeStroke, markPoint } from "./marks";
import { turnPoint } from "@/lib/planLayout";

const view = { width: 1000, height: 600, rotation: 0 };
const page = { width: 390, height: 680 };
const start = markPoint(0.2, 0.25), end = markPoint(0.5, 0.6);
const rect = makeStroke("rectangle", [start, end]);
const callout = makeStroke("callout", [start, end], "Wall", view.width);
for (const scale of [0.6, 1, 2, 4, 8]) {
  it("keeps the opposite corner and all leader points independent at " + scale, () => {
    const resized = dragMark(rect, "br", 10 * scale, 6 * scale, scale, view);
    expect(resized.points[0]).toEqual(start);
    expect(resized.points[2]!.xPct).toBeCloseTo(0.51);
    expect(resized.points[2]!.yPct).toBeCloseTo(0.61);
    expect(resized.geometry!.segments[0]).toEqual(resized.points);
    expect(dragMark(rect, "r", 10 * scale, 300, scale, view).points[2]!.yPct).toBeCloseTo(0.6);
    for (const grip of ["tip", "bend"] as const) {
      const changed = dragMark(callout, grip, 10 * scale, 0, scale, view);
      const leader = changed.geometry!.segments[1]!;
      const index = grip === "tip" ? 0 : 1;
      expect(leader[index]!.xPct - callout.geometry!.segments[1]![index]!.xPct).toBeCloseTo(0.01);
      expect(leader[1 - index]).toEqual(callout.geometry!.segments[1]![1 - index]);
      expect(changed.text).toEqual(callout.text);
      expect(changed.points).toEqual(callout.points);
    }
  });
}
it("moves a rotated page in screen space and clamps the whole leader together", () => {
  const moved = dragMark(rect, "move", 60, 100, 2, { ...view, rotation: 90 });
  expect(moved.points[0]).toEqual(markPoint(0.25, 0.2));
  const leader = dragMark(callout, "move", -900, 0, 1, view).geometry!.segments[1]!;
  expect(leader[0]!.xPct).toBe(0);
  expect(leader[1]!.xPct).toBeCloseTo(callout.geometry!.segments[1]![1]!.xPct - 0.2);
  expect(dragMark(rect, "move", 0, NaN, 1, view)).toBe(rect);
});
it("chooses the nearest overlapping corner, hides crowded edges, and keeps Move clear", () => {
  const tiny = makeStroke("rectangle", [markPoint(0.3, 0.35), markPoint(0.34, 0.39)]);
  const grips = adjustmentGrips(tiny, { ...page, rotation: 0 });
  const transform = { x: 0, y: 0, scale: 1 };
  const grip = (id: string) => grips.find(g => g.id === id)!;
  expect(handlePosition(grip("t"), grips, transform, page, page).hidden).toBe(true);
  expect(closestGrip(grip("tr"), grips, -15, 0, transform, page, page)).toBe("tl");
  expect(handlePosition(grip("move"), grips, transform, page, page).y).toBeCloseTo(0.39 * 680 + 46);
  expect(handlePosition(grip("t"), grips, { ...transform, scale: 8 }, page, page).hidden).toBe(false);
});

for (const note of ["Clean up this wall, make it a closed wall", "Room ".repeat(41)]) {
  it("moves only the selected leader point on a short phone sheet, note length " + note.length, () => {
    const small = { width: 360, height: 260, rotation: 0 };
    const raw = makeStroke("callout", [markPoint(.2, .1), markPoint(.45, .5)], note, 360);
    const paths = raw.geometry!.segments;
    for (const grip of ["tip", "bend"] as const) {
      const moved = dragMark(raw, grip, 9, 0, 1, small);
      expect(moved.points).toEqual(raw.points);
      expect(moved.geometry!.segments[0]).toEqual(paths[0]);
      expect(moved.geometry!.segments[1]![2]).toEqual(paths[1]![2]);
      expect(moved.geometry!.segments[1]![grip === "tip" ? 1 : 0]).toEqual(paths[1]![grip === "tip" ? 1 : 0]);
      const back = dragMark(moved, grip, -9, 0, 1, small);
      expect(back.points).toEqual(raw.points);
    }
    const translated = dragMark(raw, "move", 9, 0, 1, small);
    const dx = translated.points[0]!.xPct - raw.points[0]!.xPct;
    expect(dx).toBeCloseTo(9 / small.width);
    translated.geometry!.segments.forEach((segment, i) => segment.forEach((p, j) => {
      const original = paths[i]![j]!;
      expect(p.xPct - original.xPct).toBeCloseTo(dx);
      expect(p.yPct).toEqual(original.yPct);
    }));
    const wider = dragMark(raw, "r", 9, 0, 1, small);
    expect(wider.points.map(p => p.yPct)).toEqual(raw.points.map(p => p.yPct));
  });
}

it("a curved line's top grip tracks its painted extent through a resize", () => {
  const curve = makeStroke("line", [markPoint(.2, .4), markPoint(.6, .6)]);
  curve.shape = { kind: "line", midpoint: markPoint(.3, .1) };
  const short = { width: 360, height: 260, rotation: 0 };
  const top = (s: typeof curve) => adjustmentGrips(s, short).find(p => p.id === "t")!.y;
  const before = top(curve);
  expect(before).toBeCloseTo(.09375);
  const moved = dragMark(curve, "t", 0, 26, 1, short);
  expect(top(moved) - before).toBeCloseTo(.1);
  expect(moved.points[1]).toEqual(curve.points[1]);
});

it("keeps a resized callout frame clear of its leader after saving on a short sheet", () => {
  const short = { width: 360, height: 260, rotation: 0 };
  const raw = makeStroke("callout", [markPoint(.30, .43), markPoint(.38, .40)], "Door", short.width);
  const dragged = dragMark(raw, "tl", -90, 0, 2, short);
  const saved = updatedPlanMark({
    id: "a", walkthrough_id: "w", floor_id: "f", page_index: 0,
    version: 1, deleted_at: null, stroke: raw,
  }, dragged);
  const leader = saved.stroke.geometry!.segments[1]!;
  const left = saved.stroke.points[0]!.xPct;
  expect(left).toBeGreaterThan(leader[0]!.xPct);
  expect(left).toBeGreaterThan(leader[1]!.xPct);
  expect(left).toBeLessThan(raw.points[0]!.xPct);
  expect(leader.slice(0, 2)).toEqual(raw.geometry!.segments[1]!.slice(0, 2));
  expect(leader[2]!.xPct).toBeCloseTo(left);
  expect(saved.stroke.points[2]).toEqual(raw.points[2]);
});

it("saves a sideways bend drag from a vertical leader's displayed position", () => {
  const small = { width: 360, height: 260, rotation: 0 };
  const raw = makeStroke("callout", [markPoint(.5, .25), markPoint(.42, .45)], "Door", small.width);
  // Older callouts placed the middle point inside the ring. The viewer
  // routes those leaders to the top, so the drag must start there too.
  const segments = raw.geometry!.segments;
  segments[1] = [markPoint(.5, .25), markPoint(.62667, .48), markPoint(.75333, .48)];
  const moved = dragMark(raw, "bend", 8, 0, 2, small);
  expect(moved.geometry!.segments[1]![1]!.xPct).toBeCloseTo(.5 + 8 / 720);
  expect(moved.geometry!.segments[1]![1]!.yPct).toBeCloseTo(.35);
  expect(moved.geometry!.segments[1]![2]!.yPct).toBeCloseTo(.45);
  const handle = adjustmentGrips(moved, small).find(p => p.id === "bend")!;
  expect(handle.x).toBeCloseTo(.5 + 8 / 720);
  expect(handle.y).toBeCloseTo(.35);
});

it("rejects an update that newly covers the tip, even without a grip drag", () => {
  const raw = makeStroke("callout", [markPoint(.30, .43), markPoint(.38, .40)], "Door", 360);
  const points = raw.points.map(p => markPoint(p.xPct - .12, p.yPct));
  const geometry = { ...raw.geometry!, segments: [points, raw.geometry!.segments[1]!] };
  expect(() => updatedPlanMark({id: "a", walkthrough_id: "w", floor_id: "f", page_index: 0,
    version: 1, deleted_at: null, stroke: raw}, { ...raw, points, geometry })).toThrow();
});

it("keeps a curved arrow selectable after moving it all the way to an edge", async () => {
  const { markLines } = await import("./markLines");
  const view = {width:360, height:700, rotation:0};
  const arrow = makeStroke("arrow", [markPoint(.2,.3), markPoint(.55,.55)]);
  arrow.shape = {kind:"arrow",arrowheadStyle:"vShape",midpoint:markPoint(.14,.22)};
  for (const grip of ["move", "l", "r", "t", "b", "tl", "br"] as const) {
    const dx = grip.includes("l") ? -800 : 800;
    const dy = grip.includes("t") ? -800 : 800;
    const moved = dragMark(arrow,grip,dx,dy,1,view);
    for (const p of markLines(moved,360,700).paths[0]!) {
      expect(Math.min(p.xPct, p.yPct)).toBeGreaterThanOrEqual(0);
      expect(Math.max(p.xPct, p.yPct)).toBeLessThanOrEqual(1);
    }
  }
});

describe("screenToSource", () => {
  it("inverts the selection's screen mapping at every page rotation", () => {
    const t = { x: 30, y: -12, scale: 2.5 };
    const page = { width: 300, height: 200 };
    for (const rotation of [0, 90, 180, 270]) {
      const shown = turnPoint(0.2, 0.7, rotation);
      const x = shown.x * t.scale * page.width + t.x, y = shown.y * t.scale * page.height + t.y;
      const back = screenToSource(x, y, t, page, rotation);
      expect(back.x).toBeCloseTo(0.2);
      expect(back.y).toBeCloseTo(0.7);
    }
  });
});

describe("twoTouchFrame", () => {
  it("gives the canvas midpoint and spread of two touches", () => {
    expect(twoTouchFrame([{ pageX: 110, pageY: 220 }, { pageX: 150, pageY: 250 }], { x: 10, y: 20 }))
      .toEqual({ x: 120, y: 215, scale: 50 });
    expect(twoTouchFrame([{ pageX: 1, pageY: 1 }], { x: 0, y: 0 })).toBeNull();
  });
});

describe("quickBarPlace", () => {
  const box = { width: 390, height: 600 };
  it("sits above the selection, centred", () => {
    expect(quickBarPlace({ left: 100, top: 200, width: 80, height: 40 }, 128, box)).toEqual({ left: 76, top: 144 });
  });
  it("stays 8pt inside the right and bottom edges", () => {
    expect(quickBarPlace({ left: 360, top: 20, width: 80, height: 700 }, 128, box)).toEqual({ left: 254, top: 548 });
    expect(quickBarPlace({ left: -60, top: 30, width: 40, height: 40 }, 128, box).left).toBe(8);
  });
});
