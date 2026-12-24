import { beforeEach, describe, expect, it } from "vitest";
import {
  MARK_COPY_STEP_PT,
  clearCopiedMarks,
  copyMarks,
  duplicatedMarks,
  duplicateStep,
  markClipboardCommand,
  marksForPage,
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

const PAGE = { width: 800, height: 800 };
const STEP = MARK_COPY_STEP_PT / PAGE.width;

describe("duplicatedMarks", () => {
  const step = (left: number, right: number) => {
    const line = [{ xPct: left, yPct: 0.1 }, { xPct: right, yPct: 0.2 }];
    const stroke = { ...square, points: line, geometry: { type: "centerline" as const, segments: [line] } };
    return duplicatedMarks([{ kind: "pen", stroke }], PAGE)[0]!.stroke.points[0]!.xPct - left;
  };

  it("steps 16 points on, the other way at the far edge, and only as far as fits", () => {
    expect(step(0.1, 0.5)).toBeCloseTo(STEP);
    expect(step(0.5, 0.99)).toBeCloseTo(-STEP);
    expect(step(0.01, 0.99)).toBeCloseTo(0.01);
  });

  it("takes one step with the PDF's own marks in the same pick", () => {
    const line = [{ xPct: 0.1, yPct: 0.1 }, { xPct: 0.5, yPct: 0.2 }];
    const stroke = { ...square, points: line, geometry: { type: "centerline" as const, segments: [line] } };
    const pdfBox = { left: 0.6, top: 0.1, right: 0.99, bottom: 0.2 };
    const [copy] = duplicatedMarks([{ kind: "pen", stroke }], PAGE, pdfBox);
    expect(copy!.stroke.points[0]!.xPct - 0.1).toBeCloseTo(-STEP);
    expect(duplicateStep(pdfBox, PAGE).dx).toBeCloseTo(-STEP);
  });
});

describe("pastedMarks", () => {
  it("fans repeated pastes out on the source page and keeps the spot elsewhere", () => {
    expect(pastedMarks("f:0")).toBeNull();
    copyMarks([{ kind: "pen", stroke: callout }], "f:0");
    const first = pastedMarks("f:0", null, PAGE)![0]!.stroke;
    const second = pastedMarks("f:0", null, PAGE)![0]!.stroke;
    expect(first.points[0]!.xPct).toBeCloseTo(0.2 + STEP);
    expect(second.points[0]!.xPct).toBeCloseTo(0.2 + 2 * STEP);
    expect(pastedMarks("f:1", null, PAGE)![0]!.stroke.points[0]!.xPct).toBeCloseTo(0.2 + 2 * STEP);
  });

  it("pastes at a pressed point", () => {
    copyMarks([{ kind: "pen", stroke: callout }], "f:0");
    // Its box (arrow included: x 0.1-0.4, y 0.2-0.5) starts at the point.
    const paste = () => pastedMarks("f:3", { xPct: 0.5, yPct: 0.5 }, PAGE)![0]!.stroke.points[0]!;
    expect(paste()).toEqual({ xPct: 0.6, yPct: 0.5 });
    // Again at the same spot: one step further, so it doesn't hide the first.
    expect(paste().xPct).toBeCloseTo(0.6 + STEP);
    expect(pastedMarks("f:3", { xPct: 0.3, yPct: 0.5 }, PAGE)![0]!.stroke.points[0]!.xPct).toBeCloseTo(0.4);
  });

  it("moves several marks together and keeps their layout", () => {
    copyMarks([{ kind: "pen", stroke: callout }, { kind: "highlighter", stroke: square }], "f:0");
    const [a, b] = pastedMarks("f:0", null, PAGE)!;
    expect(a!.kind).toBe("pen");
    expect(b!.kind).toBe("highlighter");
    expect(a!.stroke.points[0]!.xPct).toBeCloseTo(0.2 + STEP);
    expect(b!.stroke.points[0]!.xPct).toBeCloseTo(0.7 + STEP);
    // At a point the group lands as one, slid in from the page edge.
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

describe("marksForPage (Apply to pages)", () => {
  const mark = { kind: "pen", stroke: { ...callout, text: undefined, geometry: { type: "centerline", segments: [box] } } } as Parameters<typeof marksForPage>[0][number];
  const spots = (marks: ReturnType<typeof marksForPage>) => marks[0].stroke.points.slice(0, 3).map(({ xPct, yPct }) => [xPct, yPct]);

  it("keeps the spot on a page of the same size", () => {
    expect(spots(marksForPage([mark], { width: 600, height: 800 }, { width: 600, height: 800 }))).toEqual([[0.2, 0.2], [0.4, 0.2], [0.4, 0.3]]);
  });

  it("keeps the size in points on a bigger page", () => {
    expect(spots(marksForPage([mark], { width: 600, height: 800 }, { width: 1200, height: 1600 }))).toEqual([[0.1, 0.1], [0.2, 0.1], [0.2, 0.15]]);
  });

  it("slides in from the edge of a smaller page", () => {
    const [left, right] = spots(marksForPage([mark], { width: 600, height: 800 }, { width: 200, height: 800 }));
    expect(right[0]).toBeCloseTo(1);
    expect(left[0]).toBeCloseTo(0.4);
  });
});
