import { describe, expect, it } from "vitest";
import { nudgeDeltaForKey, nudgedStrokes, restackKeyMove } from "./mark-keys";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";

const key = (over: Partial<Parameters<typeof nudgeDeltaForKey>[0]>) => ({
  key: "ArrowRight",
  shiftKey: false,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  ...over,
});

const rect = (left: number, top: number, right: number, bottom: number): AnnotationStroke => ({
  points: [
    { xPct: left, yPct: top },
    { xPct: right, yPct: top },
    { xPct: right, yPct: bottom },
    { xPct: left, yPct: bottom },
    { xPct: left, yPct: top },
  ],
  color: "#ff0000",
  opacity: 1,
  widthPx: 2,
  shape: { kind: "rect" },
});

describe("mark keys (Survey's)", () => {
  it("nudges 1 pt, or 10 with Shift, and leaves chords alone", () => {
    expect(nudgeDeltaForKey(key({}))).toEqual({ dx: 1, dy: 0 });
    expect(nudgeDeltaForKey(key({ key: "ArrowUp", shiftKey: true }))).toEqual({ dx: 0, dy: -10 });
    expect(nudgeDeltaForKey(key({ ctrlKey: true }))).toBeNull();
    expect(nudgeDeltaForKey(key({ key: "a" }))).toBeNull();
  });

  it("maps Cmd/Ctrl + brackets to the draw-order moves", () => {
    expect(restackKeyMove(key({ key: "]", code: "BracketRight", ctrlKey: true }))).toBe("forward");
    expect(restackKeyMove(key({ key: "}", code: "BracketRight", metaKey: true, shiftKey: true }))).toBe("front");
    expect(restackKeyMove(key({ key: "[", code: "BracketLeft", ctrlKey: true }))).toBe("backward");
    expect(restackKeyMove(key({ key: "{", code: "BracketLeft", ctrlKey: true, shiftKey: true }))).toBe("back");
    expect(restackKeyMove(key({ key: "]" }))).toBeNull();
  });

  it("moves a page's marks together by points and stops them at the page edge", () => {
    const marks = [
      { id: "a", floor_id: null, pageIndex: 0, stroke: rect(0.1, 0.1, 0.2, 0.2) },
      { id: "b", floor_id: null, pageIndex: 0, stroke: rect(0.5, 0.5, 0.98, 0.6) },
    ];
    const moved = nudgedStrokes(marks, { dxPt: 61.2, dyPt: 0 }, () => "p0");
    // 61.2 pt on a 612 pt page is 10%, but "b" can only go 2% before the edge.
    expect(moved.get("a")!.points[0]!.xPct).toBeCloseTo(0.12);
    expect(moved.get("b")!.points[1]!.xPct).toBeCloseTo(1);
  });
});
