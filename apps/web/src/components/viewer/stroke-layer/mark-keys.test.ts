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

describe("turn and scale keys (Survey's, Drawboard's Ctrl + arrows)", () => {
  it("Cmd/Ctrl + Left / Right turn 1°, 5° with Shift; Up / Down scale 10%", async () => {
    const { turnScaleKeyStep } = await import("./mark-keys");
    expect(turnScaleKeyStep(key({ key: "ArrowLeft", ctrlKey: true }))).toEqual({ op: "turn", by: -1 });
    expect(turnScaleKeyStep(key({ key: "ArrowRight", metaKey: true }))).toEqual({ op: "turn", by: 1 });
    expect(turnScaleKeyStep(key({ key: "ArrowLeft", metaKey: true, shiftKey: true }))).toEqual({ op: "turn", by: -5 });
    expect(turnScaleKeyStep(key({ key: "ArrowUp", ctrlKey: true }))).toEqual({ op: "scale", factor: 1.1 });
    expect(turnScaleKeyStep(key({ key: "ArrowDown", ctrlKey: true }))?.op).toBe("scale");
  });
  it("leaves plain arrows (nudge), Alt chords and Shift + Up / Down alone", async () => {
    const { turnScaleKeyStep } = await import("./mark-keys");
    expect(turnScaleKeyStep(key({ key: "ArrowLeft" }))).toBeNull();
    expect(turnScaleKeyStep(key({ key: "ArrowLeft", ctrlKey: true, altKey: true }))).toBeNull();
    expect(turnScaleKeyStep(key({ key: "ArrowUp", ctrlKey: true, shiftKey: true }))).toBeNull();
    expect(turnScaleKeyStep(key({ key: "a", ctrlKey: true }))).toBeNull();
  });
});

describe("Arrange ▸ for drawn marks (Drawboard's four rows)", () => {
  it("lists front, forward, backward and back with their keys", async () => {
    const { arrangeStackItems } = await import("./mark-keys");
    const ran: string[] = [];
    const items = arrangeStackItems({ atTop: false, atBottom: false, run: (command) => ran.push(command) });
    const rows = items;
    expect(rows.map((item) => item.label)).toEqual(["Bring to front", "Bring forward", "Send backward", "Send to back"]);
    expect(rows.map((item) => item.shortcut?.replace(/^(⌘|Ctrl\+)/, ""))).toEqual(["Shift+]", "]", "[", "Shift+["]);
    rows.forEach((item) => item.onSelect?.());
    expect(ran).toEqual(["front", "forward", "backward", "back"]);
  });
  it("greys the rows that can't move: on top, the two raising rows; at the bottom, the two lowering", async () => {
    const { arrangeStackItems } = await import("./mark-keys");
    const top = arrangeStackItems({ atTop: true, atBottom: false, run: () => {} });
    expect(top.map((item) => item.disabled)).toEqual([true, true, false, false]);
    const bottom = arrangeStackItems({ atTop: false, atBottom: true, run: () => {} });
    expect(bottom.map((item) => item.disabled)).toEqual([false, false, true, true]);
  });
});
