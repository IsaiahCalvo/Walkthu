import { describe, expect, it } from "vitest";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import {
  formatPt,
  headerCountText,
  onePage,
  parseTyped,
  planTypedChange,
  readTransform,
  selectionKindLabel,
} from "./properties-panel-model";

const page = { width: 600, height: 400 };

function rect(id: string, left: number, top: number, right: number, bottom: number, extra = {}) {
  const ring = [
    { xPct: left, yPct: top },
    { xPct: right, yPct: top },
    { xPct: right, yPct: bottom },
    { xPct: left, yPct: bottom },
    { xPct: left, yPct: top },
  ];
  return {
    id,
    walkthrough_id: "w",
    floor_id: "f",
    pageIndex: 0,
    kind: "pen",
    updated_at: "2026-11-16T00:00:00Z",
    stroke: {
      points: ring,
      geometry: { type: "centerline", segments: [ring] },
      color: "#000000",
      opacity: 1,
      widthPx: 2,
      shape: { kind: "rect" },
      ...extra,
    },
  } as unknown as AnnotationRecord;
}

describe("properties panel model", () => {
  it("formats and reads typed numbers", () => {
    expect(formatPt(300.714)).toBe("300.71");
    expect(formatPt(-0.001)).toBe("0");
    expect(parseTyped(" 12.5 ")).toBe(12.5);
    expect(parseTyped("abc")).toBeNull();
    expect(headerCountText(1)).toBe("1 annotation selected");
    expect(headerCountText(3)).toBe("3 annotations selected");
  });

  it("names marks as the Annotations panel does", () => {
    const a = rect("a", 0.1, 0.1, 0.2, 0.2);
    expect(selectionKindLabel([a])).toBe("Rectangle");
    // A picture sits on a rect frame, and an Arrow is a line with a head.
    expect(selectionKindLabel([rect("c", 0, 0, 1, 1, { shape: { kind: "rect" }, image: { src: "data:,", width: 2, height: 2 } })])).toBe("Image");
    expect(selectionKindLabel([rect("d", 0, 0, 1, 1, { shape: { kind: "line", arrowheadStyle: "vShape" } })])).toBe("Arrow");
    expect(selectionKindLabel([a, rect("b", 0, 0, 1, 1, { shape: { kind: "ellipse" } })])).toBe("Mixed");
  });

  it("reads the box round the picks in page points", () => {
    const read = readTransform([rect("a", 0.1, 0.25, 0.2, 0.5), rect("b", 0.5, 0.5, 0.6, 0.75)], page)!;
    expect(read.x).toBeCloseTo(60);
    expect(read.y).toBeCloseTo(100);
    expect(read.w).toBeCloseTo(300);
    expect(read.h).toBeCloseTo(200);
  });

  it("moves the box to a typed X", () => {
    const changes = planTypedChange([rect("a", 0.1, 0.25, 0.2, 0.5)], page, "x", 120);
    expect(changes).toHaveLength(1);
    const xs = changes[0]!.stroke.points.map((p) => p.xPct);
    expect(Math.min(...xs)).toBeCloseTo(0.2);
    expect(Math.max(...xs)).toBeCloseTo(0.3);
  });

  it("stretches from the top-left corner to a typed W", () => {
    const changes = planTypedChange([rect("a", 0.1, 0.25, 0.2, 0.5)], page, "w", 120);
    const xs = changes[0]!.stroke.points.map((p) => p.xPct);
    expect(Math.min(...xs)).toBeCloseTo(0.1);
    expect(Math.max(...xs)).toBeCloseTo(0.3);
  });

  it("turns round the middle and leaves text boxes level", () => {
    const turned = planTypedChange([rect("a", 0.1, 0.25, 0.2, 0.5)], page, "turn", 90);
    expect(turned).toHaveLength(1);
    const text = rect("t", 0.1, 0.1, 0.2, 0.2, { text: { kind: "text", value: "Hi", fontSizePx: 12 } });
    expect(planTypedChange([text], page, "turn", 90)).toEqual([]);
  });

  it("skips locked marks and does nothing for the same value", () => {
    expect(planTypedChange([rect("a", 0.1, 0.25, 0.2, 0.5, { locked: true })], page, "x", 0)).toEqual([]);
    expect(planTypedChange([rect("a", 0.1, 0.25, 0.2, 0.5)], page, "x", 60)).toEqual([]);
  });

  it("knows when the picks span pages", () => {
    const other = { ...rect("b", 0, 0, 1, 1), pageIndex: 1 };
    expect(onePage([rect("a", 0, 0, 1, 1), other])).toBe(false);
  });
});
