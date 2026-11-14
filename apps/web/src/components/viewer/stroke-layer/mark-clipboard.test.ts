import { beforeEach, describe, expect, it } from "vitest";
import {
  MARK_PASTE_OFFSET_PCT,
  clearCopiedMark,
  copyMark,
  markCenteredAt,
  markClipboardCommand,
  pastedMarkStroke,
  readCopiedMark,
  shiftMark,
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

beforeEach(() => clearCopiedMark());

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
    expect(copyMark({ kind: "highlighter", stroke: highlight, pageKey: "f:0" })).toBe(false);
    expect(readCopiedMark()).toBeNull();
  });

  it("centres a mark on a point", () => {
    const centred = markCenteredAt(callout, { xPct: 0.5, yPct: 0.5 })!;
    // Bounds include the arrow: x 0.1-0.4, y 0.2-0.5.
    expect(centred.points[0]).toEqual({ xPct: 0.45, yPct: 0.35 });
  });
});

describe("pastedMarkStroke", () => {
  it("fans repeated pastes out on the source page and keeps the spot elsewhere", () => {
    expect(pastedMarkStroke("f:0")).toBeNull();
    copyMark({ kind: "pen", stroke: callout, pageKey: "f:0" });
    const first = pastedMarkStroke("f:0")!;
    const second = pastedMarkStroke("f:0")!;
    expect(first.points[0]!.xPct).toBeCloseTo(0.2 + MARK_PASTE_OFFSET_PCT);
    expect(second.points[0]!.xPct).toBeCloseTo(0.2 + 2 * MARK_PASTE_OFFSET_PCT);
    expect(pastedMarkStroke("f:1")!.points[0]!.xPct).toBeCloseTo(0.2 + 2 * MARK_PASTE_OFFSET_PCT);
  });

  it("pastes at a pressed point", () => {
    copyMark({ kind: "pen", stroke: callout, pageKey: "f:0" });
    const at = pastedMarkStroke("f:3", { xPct: 0.5, yPct: 0.5 })!;
    expect(at.points[0]).toEqual({ xPct: 0.45, yPct: 0.35 });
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
