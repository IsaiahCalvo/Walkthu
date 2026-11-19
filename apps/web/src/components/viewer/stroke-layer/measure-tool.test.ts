import { describe, expect, it } from "vitest";
import { scaleFromPreset } from "@/lib/measure/measure-scale";
import type { AnnotationRecord } from "@/lib/walkthrough-read-model/types";
import {
  measuredValuePt,
  measurementLabel,
  measurementStroke,
  pageMeasureScale,
  restampMeasurements,
} from "./measure-tool";

// A 36" x 24" sheet (ARCH D) in PDF points.
const sheet = { width: 36 * 72, height: 24 * 72 };
const quarter = scaleFromPreset("1/4")!;
const style = { color: "#e11d48", widthPx: 2 };

function record(id: string, stroke: AnnotationRecord["stroke"], updatedAt: string): AnnotationRecord {
  return {
    id,
    walkthrough_id: "w",
    floor_id: "f",
    pageIndex: 0,
    kind: "pen",
    stroke,
    revision: 1,
    updated_at: updatedAt,
  };
}

describe("measure tool", () => {
  it("saves a two-click length as a measured line and more clicks as a polyline", () => {
    const line = measurementStroke({
      kind: "length",
      corners: [{ xPct: 0.1, yPct: 0.5 }, { xPct: 0.6, yPct: 0.5 }],
      scale: quarter,
      ...style,
    });
    expect(line?.shape).toEqual({ kind: "line" });
    expect(line?.measure).toEqual({ kind: "length", scale: quarter });
    const run = measurementStroke({
      kind: "length",
      corners: [{ xPct: 0.1, yPct: 0.5 }, { xPct: 0.6, yPct: 0.5 }, { xPct: 0.6, yPct: 0.9 }],
      scale: quarter,
      ...style,
    });
    expect(run?.shape).toEqual({ kind: "polyline" });
  });

  it("saves an area as a closed polygon", () => {
    const area = measurementStroke({
      kind: "area",
      corners: [{ xPct: 0.1, yPct: 0.1 }, { xPct: 0.5, yPct: 0.1 }, { xPct: 0.5, yPct: 0.5 }],
      scale: quarter,
      ...style,
    });
    expect(area?.shape).toEqual({ kind: "polygon" });
    expect(area?.points).toHaveLength(4);
    expect(area?.measure?.kind).toBe("area");
    expect(
      measurementStroke({ kind: "area", corners: [{ xPct: 0.1, yPct: 0.1 }, { xPct: 0.2, yPct: 0.2 }], scale: quarter, ...style }),
    ).toBeNull();
  });

  it("counts the closing side once and labels the middle of a saved perimeter", () => {
    const corners = [
      { xPct: 0.25, yPct: 0.25 }, { xPct: 0.75, yPct: 0.25 },
      { xPct: 0.75, yPct: 0.75 }, { xPct: 0.25, yPct: 0.75 },
    ];
    const size = { width: 720, height: 360 };
    expect(measuredValuePt("perimeter", corners, size)).toBe(1080);
    const stroke = measurementStroke({ kind: "perimeter", corners, scale: quarter, ...style });
    expect(stroke?.shape).toEqual({ kind: "polygon" });
    expect(stroke?.points).toEqual([...corners, corners[0]]);
    expect(stroke?.measure?.kind).toBe("perimeter");
    expect(measurementLabel("perimeter", stroke!.points, quarter, size)).toEqual({
      text: `60' 0"`, xPct: 0.5, yPct: 0.5, angle: 0,
    });
    expect(measurementStroke({ kind: "perimeter", corners: corners.slice(0, 2), scale: quarter, ...style })).toBeNull();
  });

  it("reads lengths from paper size, not screen size", () => {
    // Half of a 36" sheet is 18 paper inches: 72 ft at 1/4" = 1'.
    const points = [{ xPct: 0.25, yPct: 0.5 }, { xPct: 0.75, yPct: 0.5 }];
    expect(measuredValuePt("length", points, sheet)).toBe(18 * 72);
    const label = measurementLabel("length", points, quarter, sheet)!;
    expect(label.text).toBe(`72' 0"`);
    expect(label.xPct).toBeCloseTo(0.5, 9);
    expect(label.yPct).toBeCloseTo(0.5, 9);
    expect(label.angle).toBe(0);
  });

  it("keeps a length label upright and puts an area label in the middle", () => {
    const leftward = measurementLabel("length", [{ xPct: 0.9, yPct: 0.5 }, { xPct: 0.1, yPct: 0.5 }], quarter, sheet)!;
    expect(Math.abs(leftward.angle)).toBe(0);
    const ring = [
      { xPct: 0, yPct: 0 },
      { xPct: 1 / 3, yPct: 0 },
      { xPct: 1 / 3, yPct: 0.5 },
      { xPct: 0, yPct: 0.5 },
      { xPct: 0, yPct: 0 },
    ];
    // 12" x 12" of paper at 1/4" = 1' is 48 ft x 48 ft.
    const area = measurementLabel("area", ring, quarter, sheet)!;
    expect(area.text).toBe("2304.00 sq ft");
    expect(area.xPct).toBeCloseTo(1 / 6, 9);
    expect(area.yPct).toBeCloseTo(0.25, 9);
  });

  it("takes the page scale from the newest measurement and re-stamps the rest", () => {
    const eighth = scaleFromPreset("1/8")!;
    const pts = [{ xPct: 0.1, yPct: 0.1 }, { xPct: 0.2, yPct: 0.1 }];
    const base = {
      points: pts,
      geometry: { type: "centerline" as const, segments: [pts] },
      color: "#000000",
      opacity: 1,
      widthPx: 2,
      shape: { kind: "line" as const },
    };
    const older = record("a", { ...base, measure: { kind: "length", scale: eighth } }, "2026-11-01T00:00:00Z");
    const newer = record("b", { ...base, measure: { kind: "length", scale: quarter } }, "2026-11-02T00:00:00Z");
    const ink = record("c", { ...base, shape: undefined }, "2026-11-03T00:00:00Z");
    expect(pageMeasureScale([older, newer, ink])).toEqual(quarter);
    expect(pageMeasureScale([ink])).toBeNull();
    const changes = restampMeasurements([older, newer, ink], quarter);
    expect(changes.map((change) => change.annotation.id)).toEqual(["a"]);
    expect(changes[0]!.stroke.measure).toEqual({ kind: "length", scale: quarter });
  });
});
