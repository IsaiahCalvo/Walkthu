import { describe, expect, it } from "vitest";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import type { PlanSnapIndex } from "@/lib/plan-snap";
import { markSnapPoints, snapDrawnPoint, snapsWhileDrawing } from "./draw-snap";

const page = { width: 1000, height: 500 };
const still = { shiftKey: false, altKey: false };
const base = { anchor: null, event: still, page, unitsPerScreenPx: 1, marks: [], plan: null, enabled: true };

const line = {
  points: [{ xPct: 0.1, yPct: 0.2 }, { xPct: 0.4, yPct: 0.2 }],
  color: "#000000",
  opacity: 1,
  widthPx: 2,
  shape: { kind: "line" },
  geometry: { type: "centerline", segments: [[{ xPct: 0.1, yPct: 0.2 }, { xPct: 0.4, yPct: 0.2 }]] },
} as AnnotationStroke;

describe("snapping while drawing", () => {
  it("is for lines and corners, not for boxes or pens", () => {
    expect(snapsWhileDrawing("shape-line")).toBe(true);
    expect(snapsWhileDrawing("measure-area")).toBe(true);
    expect(snapsWhileDrawing("shape-rect")).toBe(false);
    expect(snapsWhileDrawing("pen")).toBe(false);
  });

  it("offers both ends of a line, less the end being dragged", () => {
    const marks = [{ id: "a", stroke: line }];
    expect(markSnapPoints(marks)).toEqual(line.points);
    expect(markSnapPoints(marks, { id: "a", index: 0 })).toEqual([line.points[1]]);
    expect(markSnapPoints([{ id: "a", stroke: { ...line, opacity: 0 } }])).toEqual([]);
  });

  it("lands on a mark's end within 8 screen px, and not past it", () => {
    const near = snapDrawnPoint({ ...base, marks: line.points, point: { xPct: 0.405, yPct: 0.206 } });
    expect(near.point).toEqual({ xPct: 0.4, yPct: 0.2 });
    expect(near.target).not.toBeNull();
    const far = snapDrawnPoint({ ...base, marks: line.points, point: { xPct: 0.42, yPct: 0.2 } });
    expect(far).toEqual({ point: { xPct: 0.42, yPct: 0.2 }, target: null });
  });

  it("lands on the plan's own line, and marks it as the plan's", () => {
    const plan = {
      query: () => ({ x: 300, y: 100, kind: "end", segment: [300, 100, 400, 100] }),
    } as unknown as PlanSnapIndex;
    const snapped = snapDrawnPoint({ ...base, plan, point: { xPct: 0.303, yPct: 0.204 } });
    expect(snapped.point).toEqual({ xPct: 0.3, yPct: 0.2 });
    expect(snapped.target?.content).toBe(true);
  });

  it("draws freely with Alt, or with the snapping switch off", () => {
    const point = { xPct: 0.405, yPct: 0.206 };
    const alt = snapDrawnPoint({ ...base, marks: line.points, point, event: { ...still, altKey: true } });
    expect(alt.target).toBeNull();
    expect(snapDrawnPoint({ ...base, marks: line.points, point, enabled: false }).target).toBeNull();
  });

  it("Shift holds the line to steps of 15 degrees, and keeps it on the page", () => {
    const event = { ...still, shiftKey: true };
    const { point } = snapDrawnPoint({ ...base, event, anchor: { xPct: 0.1, yPct: 0.2 }, point: { xPct: 0.5, yPct: 0.42 } });
    const angle = (Math.atan2(point.yPct * 500 - 100, point.xPct * 1000 - 100) * 180) / Math.PI;
    expect(angle % 15).toBeCloseTo(0);
    const off = snapDrawnPoint({ ...base, event, anchor: { xPct: 0.9, yPct: 0.9 }, point: { xPct: 1, yPct: 1 } });
    expect(Math.max(off.point.xPct, off.point.yPct)).toBeLessThanOrEqual(1 + 1e-9);
  });
});
