import { beforeEach, describe, expect, it } from "vitest";
import {
  MARK_PASTE_OFFSET_PCT,
  clearCopiedMarks,
  copyMarks,
  markCenteredAt,
  markClipboardCommand,
  movingBounds,
  pastedMarks,
  readCopiedMarks,
  shiftMark,
  shiftMarks,
} from "./mark-clipboard";
import type { CanonicalAnnotationStroke } from "./geometry-eraser";

const box = [
  { xPct: 0.2, yPct: 0.2 },
  { xPct: 0.4, yPct: 0.2 },
  { xPct: 0.4, yPct: 0.3 },
  { xPct: 0.2, yPct: 0.3 },
  { xPct: 0.2, yPct: 0.2 },
];
const callout: CanonicalAnnotationStroke = {
  points: box,
  geometry: {
    type: "centerline",
    segments: [box, [{ xPct: 0.1, yPct: 0.5 }, { xPct: 0.15, yPct: 0.25 }, { xPct: 0.2, yPct: 0.25 }]],
  },
  color: "#ff0000",
  opacity: 1,
  widthPx: 1,
  text: { kind: "callout", value: "Panel", fontSizePx: 14 },
};

beforeEach(() => clearCopiedMarks());

describe("movingBounds", () => {
  it("is a callout's box without its arrow, and the whole of any other mark", () => {
    expect(movingBounds(callout)).toEqual({ left: 0.2, top: 0.2, right: 0.4, bottom: 0.3 });
    expect(movingBounds({ ...callout, text: undefined })).toEqual({ left: 0.1, top: 0.2, right: 0.4, bottom: 0.5 });
  });
});

describe("shiftMark", () => {
  it("moves every point, the callout arrow too, and keeps the rest", () => {
    const moved = shiftMark(callout, 0.1, 0.05)!;
    expect(moved.text).toEqual(callout.text);
    expect(moved.points[0]).toEqual({ xPct: 0.3, yPct: 0.25 });
    const leader = moved.geometry?.type === "centerline" ? moved.geometry.segments[1]! : [];
    expect(leader[0]).toEqual({ xPct: 0.2, yPct: 0.55 });
  });

  it("stops at the page edge so the copy stays whole", () => {
    const moved = shiftMark(callout, 0.9, -0.9)!;
    const xs = moved.points.map((point) => point.xPct);
    const ys = moved.geometry?.type === "centerline" ? moved.geometry.segments.flat().map((p) => p.yPct) : [];
    expect(Math.max(...xs)).toBe(1);
    expect(Math.min(...ys)).toBe(0);
  });

  it("refuses a text highlight", () => {
    const highlight = {
      ...callout,
      text: undefined,
      textMarkup: { kind: "highlight", quads: [] },
    } as unknown as CanonicalAnnotationStroke;
    expect(shiftMark(highlight, 0.1, 0.1)).toBeNull();
    expect(copyMarks([{ kind: "highlighter", stroke: highlight }], "f:0")).toBe(false);
    expect(readCopiedMarks()).toBeNull();
    // Mixed with a mark that copies, only the highlight is left out.
    expect(copyMarks([{ kind: "highlighter", stroke: highlight }, { kind: "pen", stroke: callout }], "f:0")).toBe(true);
    expect(readCopiedMarks()!.marks).toHaveLength(1);
  });

  it("centres a mark on a point", () => {
    const centred = markCenteredAt(callout, { xPct: 0.5, yPct: 0.5 })!;
    // Bounds include the arrow: x 0.1-0.4, y 0.2-0.5.
    expect(centred.points[0]).toEqual({ xPct: 0.45, yPct: 0.35 });
  });
});

const square: CanonicalAnnotationStroke = {
  points: [
    { xPct: 0.7, yPct: 0.7 },
    { xPct: 0.9, yPct: 0.9 },
  ],
  geometry: { type: "centerline", segments: [[{ xPct: 0.7, yPct: 0.7 }, { xPct: 0.9, yPct: 0.9 }]] },
  color: "#000000",
  opacity: 1,
  widthPx: 2,
};

describe("pastedMarks", () => {
  it("fans repeated pastes out on the source page and keeps the spot elsewhere", () => {
    expect(pastedMarks("f:0")).toBeNull();
    copyMarks([{ kind: "pen", stroke: callout }], "f:0");
    const first = pastedMarks("f:0")![0]!.stroke;
    const second = pastedMarks("f:0")![0]!.stroke;
    expect(first.points[0]!.xPct).toBeCloseTo(0.2 + MARK_PASTE_OFFSET_PCT);
    expect(second.points[0]!.xPct).toBeCloseTo(0.2 + 2 * MARK_PASTE_OFFSET_PCT);
    expect(pastedMarks("f:1")![0]!.stroke.points[0]!.xPct).toBeCloseTo(0.2 + 2 * MARK_PASTE_OFFSET_PCT);
  });

  it("pastes at a pressed point", () => {
    copyMarks([{ kind: "pen", stroke: callout }], "f:0");
    const at = pastedMarks("f:3", { xPct: 0.5, yPct: 0.5 })![0]!.stroke;
    expect(at.points[0]).toEqual({ xPct: 0.45, yPct: 0.35 });
  });

  it("moves several marks together and keeps their layout", () => {
    copyMarks([{ kind: "pen", stroke: callout }, { kind: "highlighter", stroke: square }], "f:0");
    const [a, b] = pastedMarks("f:0")!;
    expect(a!.kind).toBe("pen");
    expect(b!.kind).toBe("highlighter");
    expect(a!.stroke.points[0]!.xPct).toBeCloseTo(0.2 + MARK_PASTE_OFFSET_PCT);
    expect(b!.stroke.points[0]!.xPct).toBeCloseTo(0.7 + MARK_PASTE_OFFSET_PCT);
    // Centred on a point: the group's box (x 0.1-0.9) centres there as one.
    const [c, d] = pastedMarks("f:2", { xPct: 0.5, yPct: 0.5 })!;
    expect(d!.stroke.points[0]!.xPct - c!.stroke.points[0]!.xPct).toBeCloseTo(0.5);
  });

  it("stops the whole group at the page edge", () => {
    const moved = shiftMarks(
      [
        { kind: "pen" as const, stroke: callout },
        { kind: "pen" as const, stroke: square },
      ],
      0.5,
      0,
    );
    // The square's right edge (0.9) can only go 0.1 further; the callout too.
    expect(moved[1]!.stroke.points[1]!.xPct).toBeCloseTo(1);
    expect(moved[0]!.stroke.points[0]!.xPct).toBeCloseTo(0.3);
  });
});

describe("markClipboardCommand", () => {
  const key = (k: string, extra: Partial<KeyboardEvent> = {}) => ({
    key: k,
    ctrlKey: false,
    metaKey: true,
    shiftKey: false,
    altKey: false,
    ...extra,
  });
  it("reads ⌘/Ctrl C, X, V and D only", () => {
    expect(markClipboardCommand(key("c"))).toBe("copy");
    expect(markClipboardCommand(key("x", { metaKey: false, ctrlKey: true }))).toBe("cut");
    expect(markClipboardCommand(key("V"))).toBe("paste");
    expect(markClipboardCommand(key("d"))).toBe("duplicate");
    expect(markClipboardCommand(key("c", { metaKey: false }))).toBeNull();
    expect(markClipboardCommand(key("z"))).toBeNull();
    expect(markClipboardCommand(key("v", { shiftKey: true }))).toBeNull();
  });
});
