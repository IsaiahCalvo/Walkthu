import { describe, expect, it } from "vitest";
import { measureReading } from "@/lib/measure/survey-measure";
import { scaleFromPreset } from "@/lib/measure/measure-scale";
import type { AnnotationRecord } from "@/lib/walkthrough-read-model/types";
import {
  measureOnLandingScale,
  measuredValuePt,
  measurementStroke,
  pageMeasureScale,
  restampMeasurements,
  strokeMeasureMark,
  type PageSizePt,
} from "./measure-tool";

// A 36" x 24" sheet (ARCH D) in PDF points.
const sheet = { width: 36 * 72, height: 24 * 72 };
const quarter = scaleFromPreset("1/4")!;
const style = { color: "#e11d48", widthPx: 2 };

function reading(stroke: ReturnType<typeof measurementStroke>, size: PageSizePt) {
  return measureReading(strokeMeasureMark(stroke!, stroke!.points, size, 1)!)!;
}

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
  it("saves a length as a dimension line and more sides as a polylength", () => {
    const line = measurementStroke({
      kind: "length",
      corners: [{ xPct: 0.1, yPct: 0.5 }, { xPct: 0.6, yPct: 0.5 }],
      scale: quarter,
      ...style,
    });
    expect(line?.shape).toEqual({ kind: "line" });
    expect(line?.measure).toEqual({ kind: "length", scale: quarter, dim: { leader: 15.31 } });
    const run = measurementStroke({
      kind: "polylength",
      corners: [{ xPct: 0.1, yPct: 0.5 }, { xPct: 0.6, yPct: 0.5 }, { xPct: 0.6, yPct: 0.9 }],
      scale: quarter,
      ...style,
    });
    expect(run?.shape).toEqual({ kind: "polyline" });
    expect(run?.measure).toEqual({ kind: "polylength", scale: quarter });
  });

  it("bends a polylength and measures it along the curve", () => {
    const corners = [{ xPct: 0.1, yPct: 0.5 }, { xPct: 0.5, yPct: 0.1 }, { xPct: 0.9, yPct: 0.5 }];
    const straight = measurementStroke({ kind: "polylength", corners, scale: quarter, ...style })!;
    const bent = measurementStroke({ kind: "polylength", corners, scale: quarter, ...style, curveIn: sheet })!;
    expect(bent.shape?.spline?.step).toBeGreaterThan(1);
    expect(bent.points.length).toBeGreaterThan(3);
    expect(reading(bent, sheet).value).toBeGreaterThan(reading(straight, sheet).value);
  });

  it("asks a height for a wall area and a depth for a volume", () => {
    // A 12" x 12" ring at 1/4" = 1' is 48 ft on each side.
    const corners = [
      { xPct: 0, yPct: 0 }, { xPct: 1 / 3, yPct: 0 }, { xPct: 1 / 3, yPct: 0.5 }, { xPct: 0, yPct: 0.5 },
    ];
    expect(measurementStroke({ kind: "wallArea", corners, scale: quarter, ...style })).toBeNull();
    const wall = measurementStroke({ kind: "wallArea", corners, scale: quarter, depth: 10, ...style });
    expect(wall?.measure).toEqual({ kind: "wallArea", scale: quarter, depth: 10 });
    expect(reading(wall, sheet).text).toBe("1920.00 sq ft");
    const volume = measurementStroke({ kind: "volume", corners, scale: quarter, depth: 2, ...style });
    expect(reading(volume, sheet).text).toBe("4608.00 cu ft");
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
    expect(reading(stroke, size)).toMatchObject({ text: `60' 0"`, x: 360, y: 180, angle: 0 });
    expect(measurementStroke({ kind: "perimeter", corners: corners.slice(0, 2), scale: quarter, ...style })).toBeNull();
  });

  it("reads lengths from paper size, not screen size", () => {
    // Half of a 36" sheet is 18 paper inches: 72 ft at 1/4" = 1'.
    const points = [{ xPct: 0.25, yPct: 0.5 }, { xPct: 0.75, yPct: 0.5 }];
    expect(measuredValuePt("length", points, sheet)).toBe(18 * 72);
    const stroke = measurementStroke({ kind: "length", corners: points, scale: quarter, ...style });
    expect(reading(stroke, sheet).text).toBe(`72' 0"`);
  });

  it("puts an area's reading in its middle", () => {
    const corners = [
      { xPct: 0, yPct: 0 }, { xPct: 1 / 3, yPct: 0 }, { xPct: 1 / 3, yPct: 0.5 }, { xPct: 0, yPct: 0.5 },
    ];
    // 12" x 12" of paper at 1/4" = 1' is 48 ft x 48 ft.
    const area = reading(measurementStroke({ kind: "area", corners, scale: quarter, ...style }), sheet);
    expect(area.text).toBe("2304.00 sq ft");
    expect(area.x).toBeCloseTo(sheet.width / 6, 6);
    expect(area.y).toBeCloseTo(sheet.height / 4, 6);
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

  it("leaves a measurement on its own scale alone unless told, and keeps a depth's real size", () => {
    const metric = scaleFromPreset("1:100")!;
    const ring = [{ xPct: 0, yPct: 0 }, { xPct: 0.5, yPct: 0 }, { xPct: 0.5, yPct: 0.5 }];
    const wall = measurementStroke({ kind: "wallArea", corners: ring, scale: quarter, depth: 10, ...style })!;
    const own = record("own", { ...wall, measure: { ...wall.measure!, ownScale: true } }, "2026-12-24T00:00:00Z");
    const page = record("page", wall, "2026-12-23T00:00:00Z");
    expect(pageMeasureScale([own])).toBeNull();
    const changes = restampMeasurements([own, page], metric);
    expect(changes.map((change) => change.annotation.id)).toEqual(["page"]);
    expect(changes[0]!.stroke.measure!.depth).toBeCloseTo(3.048, 3);
    const all = restampMeasurements([own, page], metric, { resetOwn: true });
    expect(all.map((change) => change.stroke.measure!.ownScale)).toEqual([undefined, undefined]);
  });

  it("reads a copy in the scale of the page it lands on, unless it has its own", () => {
    const metric = scaleFromPreset("1:100")!;
    const ring = [{ xPct: 0, yPct: 0 }, { xPct: 0.5, yPct: 0 }, { xPct: 0.5, yPct: 0.5 }];
    const wall = measurementStroke({ kind: "wallArea", corners: ring, scale: quarter, depth: 10, ...style })!;
    const landed = measureOnLandingScale(wall, metric);
    expect(landed.measure!.scale).toEqual(metric);
    expect(landed.measure!.depth).toBeCloseTo(3.048, 3);
    const own = { ...wall, measure: { ...wall.measure!, ownScale: true } };
    expect(measureOnLandingScale(own, metric)).toBe(own);
    // A page with no scale of its own leaves the measurement as it reads.
    expect(measureOnLandingScale(wall, null)).toBe(wall);
  });
});
