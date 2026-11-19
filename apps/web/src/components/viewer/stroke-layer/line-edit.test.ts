import { describe, it, expect } from "vitest";
import { shapeDraftStroke } from "./shape-geometry";
import { editableLine, dragLineHandle } from "./line-edit";
import { normalizeAnnotationStroke } from "@/lib/annotation-mutation";
import { mapSourceAnnotation } from "@/lib/pdf-export/annotation-mapping";
import {
  selectionBBox,
  transformStroke,
} from "../selection/stroke-selection-model";

describe("Survey line handles", () => {
  it.each(["line", "arrow"] as const)(
    "retains a bent %s and its visible bend when either endpoint is dragged",
    (kind) => {
      const w = 640,
        h = 800;
      const stroke = shapeDraftStroke({
        tool: `shape-${kind}`,
        start: { xPct: 0.2, yPct: 0.5 },
        end: { xPct: 0.65, yPct: 0.65 },
        constrain: false,
        pageWidth: w,
        pageHeight: h,
        color: "#000",
        widthPx: 2,
      })!;
      const bent = dragLineHandle(
        stroke,
        2,
        { x: 30, y: -80 },
        w,
        h,
        1,
        false,
      )!;
      expect(bent.shape).toMatchObject({
        kind,
        midpoint: { xPct: expect.any(Number), yPct: expect.any(Number) },
      });
      expect(bent.points).toHaveLength(2);
      for (const handle of [0, 1]) {
        const old = editableLine(bent, w, h)!;
        const moved = dragLineHandle(
          bent,
          handle,
          { x: -23, y: 21 },
          w,
          h,
          1,
          false,
        )!;
        const normalized = normalizeAnnotationStroke(
          JSON.parse(JSON.stringify(moved)),
        );
        expect(normalized.ok).toBe(true);
        const next = editableLine(moved, w, h)!;
        expect(next.peak.x).toBeCloseTo(old.peak.x, 5);
        expect(next.peak.y).toBeCloseTo(old.peak.y, 5);
        expect(next[handle === 0 ? "end" : "start"]).toEqual(
          old[handle === 0 ? "end" : "start"],
        );
        const output = mapSourceAnnotation({
          id: "curve",
          kind: "pen",
          stroke: moved,
        });
        expect(output[0]).toMatchObject({ type: "ink" });
        if (output[0]?.type === "ink")
          expect(output[0].paths[0]).toHaveLength(33);
      }
    },
  );
  it("turns the selection frame with a rectangle and keeps its dimensions", () => {
    const rect = shapeDraftStroke({
      tool: "shape-rect",
      start: { xPct: 0.2, yPct: 0.2 },
      end: { xPct: 0.6, yPct: 0.4 },
      constrain: false,
      pageWidth: 600,
      pageHeight: 800,
      color: "#000",
      widthPx: 2,
    })!;
    const box = selectionBBox(rect, 600, 800)!;
    const turned = transformStroke(
      rect,
      { kind: "rotate", angleDeg: 37, cx: 240, cy: 240 },
      600,
      800,
    )!;
    expect(turned.rotationDeg).toBe(37);
    expect(selectionBBox(turned, 600, 800)?.width).toBeCloseTo(box.width, 2);
    expect(selectionBBox(turned, 600, 800)?.height).toBeCloseTo(box.height, 2);
  });
});
