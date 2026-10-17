import { describe, it, expect } from "vitest";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { planErase, type ErasePlanInput } from "./erase-plan";
import { shapeDraftStroke } from "./shape-geometry";

const ink: AnnotationRecord = {
  id: "ink", walkthrough_id: "w", floor_id: "f", pageIndex: 0, kind: "pen", revision: 1, updated_at: "2026-10-16T00:00:00Z",
  stroke: { points: [{ xPct: 0.1, yPct: 0.5 }, { xPct: 0.9, yPct: 0.5 }], color: "#000000", widthPx: 4, opacity: 1 },
};
const input: ErasePlanInput = { annotations: [ink], points: [{ xPct: 0.5, yPct: 0.4 }, { xPct: 0.5, yPct: 0.6 }], pageWidth: 1000, pageHeight: 500, radius: 12, screenToPageScale: 1, mode: "partial" };

describe("Survey eraser policy and release planning", () => {
  it("cuts freehand ink and deletes the same ink in whole mode", () => {
    const result = planErase(input);
    expect(result.ok && result.changes[0]?.stroke?.geometry?.type).toBe("outline");
    expect(planErase({ ...input, mode: "entire" })).toEqual({ ok: true, changes: [{ annotation: ink, stroke: null }] });
  });
  it("deletes a touched shape whole while preserving its empty interior", () => {
    const shape = { ...ink, stroke: shapeDraftStroke({ tool: "shape-rect", start: { xPct: 0.2, yPct: 0.2 }, end: { xPct: 0.8, yPct: 0.8 }, constrain: false, pageWidth: 1000, pageHeight: 500, color: "#000000", widthPx: 4 })! };
    expect(planErase({ ...input, annotations: [shape] })).toEqual({ ok: true, changes: [] });
    expect(planErase({ ...input, annotations: [shape], points: [{ xPct: 0.5, yPct: 0.2 }] })).toEqual({ ok: true, changes: [{ annotation: shape, stroke: null }] });
  });
  it("keeps one swipe atomic when it exceeds the backend batch limit", () => {
    const annotations = Array.from({ length: 51 }, (_, index) => ({ ...ink, id: String(index) }));
    expect(planErase({ ...input, annotations, mode: "entire" })).toEqual({ ok: false });
  });
  it("never erases untouched ink or an unconfirmed optimistic stroke", () => {
    expect(planErase({ ...input, points: [{ xPct: 0.5, yPct: 0.1 }] })).toEqual({ ok: true, changes: [] });
    expect(planErase({ ...input, annotations: [{ ...ink, id: "optimistic-pending" }] })).toEqual({ ok: true, changes: [] });
  });
});
