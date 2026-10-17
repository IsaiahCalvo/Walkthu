import { describe, expect, it } from "vitest";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { normalizeAnnotationStroke } from "@/lib/annotation-mutation";
import { positionedCopies, rankedAnnotations } from "./annotation-clipboard";
const box = [
  { xPct: 0.4, yPct: 0.2 },
  { xPct: 0.6, yPct: 0.2 },
  { xPct: 0.6, yPct: 0.3 },
  { xPct: 0.4, yPct: 0.3 },
  { xPct: 0.4, yPct: 0.2 },
];
const source: AnnotationRecord = {
  id: "a",
  walkthrough_id: "w",
  floor_id: "f",
  pageIndex: 0,
  kind: "pen",
  updated_at: "now",
  stroke: {
    points: box,
    geometry: {
      type: "centerline",
      segments: [
        box,
        [
          { xPct: 0.4, yPct: 0.25 },
          { xPct: 0.3, yPct: 0.3 },
          { xPct: 0.1, yPct: 0.5 },
        ],
      ],
    },
    color: "#000000",
    widthPx: 2,
    opacity: 1,
    locked: true,
    text: {
      kind: "callout",
      value: "Inspect wall",
      fontSizePx: 14,
      format: { bold: true },
    },
  },
};
describe("annotation clipboard placement", () => {
  it("keeps a callout's physical size and leader on a different-size page while fitting the whole mark at an edge", () => {
    const before = structuredClone(source);
    const [copy] = positionedCopies(
      { annotations: [source], width: 1000, height: 500, cut: false },
      600,
      800,
      { x: 590, y: 790 },
    )!;
    expect(normalizeAnnotationStroke(copy).ok).toBe(true);
    expect(copy!.locked).toBe(false);
    expect(copy!.text).toEqual(source.stroke.text);
    expect(source).toEqual(before);
    const geometry = copy!.geometry!;
    if (geometry.type !== "centerline") throw new Error("Expected leader");
    expect(
      (geometry.segments[0]![1]!.xPct - geometry.segments[0]![0]!.xPct) * 600,
    ).toBeCloseTo(200);
    expect(
      (geometry.segments[0]![2]!.yPct - geometry.segments[0]![1]!.yPct) * 800,
    ).toBeCloseTo(50);
    expect(Math.max(...geometry.segments.flat().map((p) => p.xPct))).toBe(1);
    expect(Math.max(...geometry.segments.flat().map((p) => p.yPct))).toBe(1);
  });
  it("keeps default creation order and saved stacking order together without sorting the source array", () => {
    const other = { ...source, id: "b" },
      front = {
        ...source,
        id: "c",
        stroke: { ...source.stroke, order: -1024 },
      };
    const rows = [source, other, front];
    expect(rankedAnnotations(rows).map((r) => r.annotation.id)).toEqual([
      "c",
      "a",
      "b",
    ]);
    expect(rows[0]).toBe(source);
  });
});
