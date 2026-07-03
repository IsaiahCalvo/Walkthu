import { describe, expect, it } from "vitest";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import {
  applyGeometryOverrides,
  isOptimisticAnnotationId,
  selectableStrokeMembers,
  transformedStrokePayload,
} from "./stroke-selection-model";

function record(
  id: string,
  stroke: Partial<AnnotationStroke> = {},
): AnnotationRecord {
  return {
    id,
    walkthrough_id: "w1",
    floor_id: "f1",
    pageIndex: 0,
    kind: "pen",
    stroke: {
      points: [
        { xPct: 0.1, yPct: 0.2 },
        { xPct: 0.3, yPct: 0.4 },
      ],
      color: "#000000",
      opacity: 1,
      widthPx: 2,
      ...stroke,
    } as AnnotationRecord["stroke"],
    updated_at: "2026-01-01",
  };
}

describe("isOptimisticAnnotationId", () => {
  it("detects the optimistic id prefix", () => {
    expect(isOptimisticAnnotationId("optimistic-abc")).toBe(true);
    expect(isOptimisticAnnotationId("a1b2")).toBe(false);
  });
});

describe("selectableStrokeMembers", () => {
  it("converts percent geometry to page px with an ink-padded bbox", () => {
    const members = selectableStrokeMembers({
      annotations: [record("a")],
      pageW: 1000,
      pageH: 500,
    });
    expect(members).toHaveLength(1);
    const member = members[0]!;
    expect(member.points).toEqual([
      { x: 100, y: 100 },
      { x: 300, y: 200 },
    ]);
    // widthPx 2 → 1px pad on each side.
    expect(member.bbox).toEqual({ left: 99, top: 99, width: 202, height: 102 });
  });

  it("skips optimistic strokes — no server row to persist against", () => {
    const members = selectableStrokeMembers({
      annotations: [record("optimistic-x"), record("real")],
      pageW: 1000,
      pageH: 500,
    });
    expect(members.map((m) => m.id)).toEqual(["real"]);
  });

  it("includes outline rings in geometry and bbox", () => {
    const members = selectableStrokeMembers({
      annotations: [
        record("o", {
          outline: {
            rings: [
              [
                { xPct: 0.05, yPct: 0.1 },
                { xPct: 0.5, yPct: 0.1 },
                { xPct: 0.5, yPct: 0.9 },
              ],
            ],
          },
        }),
      ],
      pageW: 1000,
      pageH: 500,
    });
    const member = members[0]!;
    expect(member.rings).toEqual([
      [
        { x: 50, y: 50 },
        { x: 500, y: 50 },
        { x: 500, y: 450 },
      ],
    ]);
    expect(member.bbox.left).toBe(49);
    expect(member.bbox.top).toBe(49);
  });

  it("returns nothing before the page is measured", () => {
    expect(
      selectableStrokeMembers({ annotations: [record("a")], pageW: 0, pageH: 0 }),
    ).toEqual([]);
  });
});

describe("transformedStrokePayload", () => {
  const pageW = 1000;
  const pageH = 500;

  it("translates points and preserves style fields", () => {
    const [member] = selectableStrokeMembers({
      annotations: [record("a", { color: "#ff0000", opacity: 0.4, widthPx: 12 })],
      pageW,
      pageH,
    });
    const payload = transformedStrokePayload({
      member: member!,
      transform: { kind: "move", dx: 100, dy: 50 },
      pageW,
      pageH,
    });
    expect(payload.points).toEqual([
      { xPct: 0.2, yPct: 0.3 },
      { xPct: 0.4, yPct: 0.5 },
    ]);
    expect(payload.color).toBe("#ff0000");
    expect(payload.opacity).toBe(0.4);
    expect(payload.widthPx).toBe(12);
    expect(payload.outline).toBeUndefined();
  });

  it("clamps transformed points into [0,1] so server validation passes", () => {
    const [member] = selectableStrokeMembers({
      annotations: [record("a")],
      pageW,
      pageH,
    });
    const payload = transformedStrokePayload({
      member: member!,
      transform: { kind: "move", dx: 900, dy: -200 },
      pageW,
      pageH,
    });
    expect(payload.points[0]).toEqual({ xPct: 1, yPct: 0 });
  });

  it("transforms outline rings identically to the centerline", () => {
    const [member] = selectableStrokeMembers({
      annotations: [
        record("o", {
          outline: {
            rings: [
              [
                { xPct: 0.1, yPct: 0.2 },
                { xPct: 0.3, yPct: 0.2 },
                { xPct: 0.3, yPct: 0.4 },
              ],
            ],
          },
        }),
      ],
      pageW,
      pageH,
    });
    const payload = transformedStrokePayload({
      member: member!,
      transform: { kind: "move", dx: 100, dy: 50 },
      pageW,
      pageH,
    });
    expect(payload.outline?.rings[0]).toEqual([
      { xPct: 0.2, yPct: 0.3 },
      { xPct: 0.4, yPct: 0.3 },
      { xPct: 0.4, yPct: 0.5 },
    ]);
  });

  it("preserves the shape marker while affine-mapping the anchor frame", () => {
    const [member] = selectableStrokeMembers({
      annotations: [
        record("s", {
          shape: { kind: "rect" },
          points: [
            { xPct: 0.1, yPct: 0.2 },
            { xPct: 0.3, yPct: 0.2 },
            { xPct: 0.3, yPct: 0.4 },
            { xPct: 0.1, yPct: 0.4 },
          ],
        }),
      ],
      pageW,
      pageH,
    });
    const payload = transformedStrokePayload({
      member: member!,
      transform: { kind: "move", dx: 100, dy: 50 },
      pageW,
      pageH,
    });
    expect(payload.shape).toEqual({ kind: "rect" });
    expect(payload.points).toEqual([
      { xPct: 0.2, yPct: 0.3 },
      { xPct: 0.4, yPct: 0.3 },
      { xPct: 0.4, yPct: 0.5 },
      { xPct: 0.2, yPct: 0.5 },
    ]);
    expect(payload.outline).toBeUndefined();
  });

  it("rotates in pixel space so non-square pages don't distort", () => {
    const [member] = selectableStrokeMembers({
      annotations: [
        record("r", {
          points: [
            { xPct: 0.2, yPct: 0.4 },
            { xPct: 0.4, yPct: 0.4 },
          ],
        }),
      ],
      pageW,
      pageH,
    });
    // Rotate 90° around the pixel midpoint (300, 200): a horizontal 200px
    // segment becomes a vertical 200px segment.
    const payload = transformedStrokePayload({
      member: member!,
      transform: { kind: "rotate", angleDeg: 90, cx: 300, cy: 200 },
      pageW,
      pageH,
    });
    expect(payload.points[0]!.xPct).toBeCloseTo(0.3);
    expect(payload.points[0]!.yPct).toBeCloseTo(0.2);
    expect(payload.points[1]!.xPct).toBeCloseTo(0.3);
    expect(payload.points[1]!.yPct).toBeCloseTo(0.6);
  });
});

describe("applyGeometryOverrides", () => {
  it("returns the same object when there are no overrides", () => {
    const byPage = { "f1:0": [record("a")] };
    expect(applyGeometryOverrides(byPage, new Map())).toBe(byPage);
  });

  it("swaps the stroke payload on overridden records only", () => {
    const a = record("a");
    const b = record("b");
    const override: AnnotationStroke = {
      points: [{ xPct: 0.9, yPct: 0.9 }],
      color: "#000000",
      opacity: 1,
      widthPx: 2,
    };
    const result = applyGeometryOverrides(
      { "f1:0": [a, b] },
      new Map([["a", override]]),
    );
    expect(result["f1:0"]![0]!.stroke).toBe(override);
    expect(result["f1:0"]![1]).toBe(b);
  });
});
