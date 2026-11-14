import { describe, expect, it } from "vitest";
import { normalizeAnnotationStroke } from "@/lib/annotation-mutation";
import { cloudFields, fillFields, restyledStroke, shapeDraftStroke, shapeDragDistancePx } from "./shape-geometry";

const common = {
  start: { xPct: 0.8, yPct: 0.75 },
  end: { xPct: 0.2, yPct: 0.25 },
  constrain: false,
  pageWidth: 1_200,
  pageHeight: 800,
  color: "#123456",
  widthPx: 4,
} as const;

describe("shapeDraftStroke", () => {
  it.each(["shape-line", "shape-arrow", "shape-rect", "shape-ellipse"] as const)(
    "produces bounded canonical %s geometry for reverse drags",
    (tool) => {
      const stroke = shapeDraftStroke({ ...common, tool });
      expect(stroke).not.toBeNull();
      expect(normalizeAnnotationStroke(stroke)).toMatchObject({ ok: true });
      const geometry = stroke?.geometry;
      expect(geometry?.type).toBe("centerline");
      if (geometry?.type !== "centerline") return;
      expect(geometry.segments.length).toBeLessThanOrEqual(2);
      for (const point of geometry.segments.flat()) {
        expect(Number.isFinite(point.xPct)).toBe(true);
        expect(Number.isFinite(point.yPct)).toBe(true);
        expect(point.xPct).toBeGreaterThanOrEqual(0);
        expect(point.xPct).toBeLessThanOrEqual(1);
        expect(point.yPct).toBeGreaterThanOrEqual(0);
        expect(point.yPct).toBeLessThanOrEqual(1);
      }
    },
  );

  it("constrains rectangles in pixel space on non-square pages", () => {
    const stroke = shapeDraftStroke({
      ...common,
      tool: "shape-rect",
      start: { xPct: 0.1, yPct: 0.1 },
      end: { xPct: 0.3, yPct: 0.3 },
      constrain: true,
    });
    const points = stroke?.points ?? [];
    const width = (points[1]!.xPct - points[0]!.xPct) * common.pageWidth;
    const height = (points[2]!.yPct - points[1]!.yPct) * common.pageHeight;
    expect(width).toBeCloseTo(height, 1);
  });

  it("fits a constrained square at the page corner without per-point warping", () => {
    const stroke = shapeDraftStroke({
      ...common,
      tool: "shape-rect",
      start: { xPct: 0.9, yPct: 0.9 },
      end: { xPct: 0.99, yPct: 0.99 },
      constrain: true,
    });
    expect(normalizeAnnotationStroke(stroke)).toMatchObject({ ok: true });
    const points = stroke!.points;
    const width = (points[1]!.xPct - points[0]!.xPct) * common.pageWidth;
    const height = (points[2]!.yPct - points[1]!.yPct) * common.pageHeight;
    expect(width).toBeCloseTo(height, 1);
    expect(Math.max(...points.map((point) => point.xPct))).toBeLessThanOrEqual(1);
    expect(Math.max(...points.map((point) => point.yPct))).toBeLessThanOrEqual(1);
  });

  it("snaps constrained lines to 45 degree increments", () => {
    const stroke = shapeDraftStroke({
      ...common,
      tool: "shape-line",
      start: { xPct: 0.2, yPct: 0.2 },
      end: { xPct: 0.5, yPct: 0.45 },
      constrain: true,
    });
    const [start, end] = stroke?.points ?? [];
    const angle = Math.atan2(
      (end!.yPct - start!.yPct) * common.pageHeight,
      (end!.xPct - start!.xPct) * common.pageWidth,
    );
    expect(angle / (Math.PI / 4)).toBeCloseTo(Math.round(angle / (Math.PI / 4)));
  });

  it("preserves a snapped ray angle when fitting it to the page edge", () => {
    const stroke = shapeDraftStroke({
      ...common,
      tool: "shape-line",
      start: { xPct: 0.9, yPct: 0.8 },
      end: { xPct: 0.99, yPct: 0.99 },
      constrain: true,
    });
    expect(normalizeAnnotationStroke(stroke)).toMatchObject({ ok: true });
    const [start, end] = stroke!.points;
    const angle = Math.atan2(
      (end!.yPct - start!.yPct) * common.pageHeight,
      (end!.xPct - start!.xPct) * common.pageWidth,
    );
    expect(angle).toBeCloseTo(Math.PI / 4, 3);
  });

  it("keeps the arrowhead angle canonical while fitting it inside bounds", () => {
    const stroke = shapeDraftStroke({
      ...common,
      tool: "shape-arrow",
      start: { xPct: 0.75, yPct: 0.5 },
      end: { xPct: 1, yPct: 0.5 },
    });
    expect(normalizeAnnotationStroke(stroke)).toMatchObject({ ok: true });
    const geometry = stroke!.geometry;
    expect(geometry?.type).toBe("centerline");
    if (geometry?.type !== "centerline") return;
    const [shaft, head] = geometry.segments;
    const start = shaft![0]!;
    const tip = shaft![1]!;
    const left = head![0]!;
    const backwards = {
      x: (start.xPct - tip.xPct) * common.pageWidth,
      y: (start.yPct - tip.yPct) * common.pageHeight,
    };
    const barb = {
      x: (left.xPct - tip.xPct) * common.pageWidth,
      y: (left.yPct - tip.yPct) * common.pageHeight,
    };
    const angle = Math.acos(
      (backwards.x * barb.x + backwards.y * barb.y) /
        (Math.hypot(backwards.x, backwards.y) * Math.hypot(barb.x, barb.y)),
    );
    expect((angle * 180) / Math.PI).toBeCloseTo(28, 0);
    expect(geometry.segments.flat().every((point) => point.xPct <= 1)).toBe(true);
  });

  it("persists identical arrow geometry at 1x and 2x page scale", () => {
    const input = {
      ...common,
      tool: "shape-arrow" as const,
      start: { xPct: 0.2, yPct: 0.3 },
      end: { xPct: 0.8, yPct: 0.65 },
    };
    const oneX = shapeDraftStroke(input);
    const twoX = shapeDraftStroke({
      ...input,
      pageWidth: input.pageWidth * 2,
      pageHeight: input.pageHeight * 2,
    });
    expect(twoX).toEqual(oneX);
  });

  it.each([
    { xPct: 0, yPct: 0 },
    { xPct: 1, yPct: 0 },
    { xPct: 1, yPct: 1 },
    { xPct: 0, yPct: 1 },
    { xPct: 0.001, yPct: 0.001 },
    { xPct: 0.999, yPct: 0.001 },
    { xPct: 0.999, yPct: 0.999 },
    { xPct: 0.001, yPct: 0.999 },
  ])("keeps an inbound arrow visible and canonical at $xPct,$yPct", (end) => {
    const stroke = shapeDraftStroke({
      ...common,
      tool: "shape-arrow",
      start: { xPct: 0.5, yPct: 0.5 },
      end,
    });
    expect(stroke).not.toBeNull();
    expect(normalizeAnnotationStroke(stroke)).toMatchObject({ ok: true });
    const geometry = stroke!.geometry;
    expect(geometry?.type).toBe("centerline");
    if (geometry?.type !== "centerline") return;
    expect(geometry.segments.map((segment) => segment.length)).toEqual([2, 3]);
    expect(geometry.segments[0]![1]).toEqual(geometry.segments[1]![1]);
    expect(
      geometry.segments
        .flat()
        .every(
          (point) =>
            point.xPct >= 0 &&
            point.xPct <= 1 &&
            point.yPct >= 0 &&
            point.yPct <= 1,
        ),
    ).toBe(true);
  });

  it("rejects non-finite pages and inputs", () => {
    expect(shapeDraftStroke({ ...common, tool: "shape-line", pageWidth: 0 })).toBeNull();
    expect(
      shapeDraftStroke({
        ...common,
        tool: "shape-line",
        end: { xPct: Number.NaN, yPct: 0.2 },
      }),
    ).toBeNull();
  });

  it("measures drag distance in page pixels", () => {
    expect(
      shapeDragDistancePx({
        start: { xPct: 0.1, yPct: 0.1 },
        end: { xPct: 0.2, yPct: 0.2 },
        pageWidth: 1_200,
        pageHeight: 500,
      }),
    ).toBeCloseTo(130);
  });

  it.each(["shape-rect", "shape-ellipse"] as const)(
    "rejects horizontal and vertical degenerate %s drags",
    (tool) => {
      expect(
        shapeDraftStroke({
          ...common,
          tool,
          start: { xPct: 0.2, yPct: 0.4 },
          end: { xPct: 0.8, yPct: 0.4 },
        }),
      ).toBeNull();
      expect(
        shapeDraftStroke({
          ...common,
          tool,
          start: { xPct: 0.2, yPct: 0.1 },
          end: { xPct: 0.2, yPct: 0.9 },
        }),
      ).toBeNull();
    },
  );

  it.each(["shape-line", "shape-arrow", "shape-rect", "shape-ellipse"] as const)(
    "rejects %s geometry that collapses at canonical precision",
    (tool) => {
      expect(
        shapeDraftStroke({
          ...common,
          tool,
          start: { xPct: 0.5, yPct: 0.5 },
          end: { xPct: 0.500_004, yPct: 0.500_004 },
          pageWidth: 2_000_000,
          pageHeight: 2_000_000,
        }),
      ).toBeNull();
    },
  );
});

describe("restyledStroke", () => {
  const ring = [
    { xPct: 0.1, yPct: 0.1 },
    { xPct: 0.3, yPct: 0.1 },
    { xPct: 0.3, yPct: 0.3 },
    { xPct: 0.1, yPct: 0.1 },
  ];
  const base = {
    points: ring,
    geometry: { type: "centerline" as const, segments: [ring] },
    color: "#000000",
    opacity: 1,
    widthPx: 2,
  };

  it("puts a cloud on a polygon but not on a line or a measurement", () => {
    const polygon: Parameters<typeof restyledStroke>[0] = { ...base, shape: { kind: "polygon" } };
    expect(restyledStroke(polygon, { lineStyle: "cloud" }).lineStyle).toBe("cloud");
    const line = { ...base, lineStyle: "dashed" as const, shape: { kind: "line" as const } };
    expect(restyledStroke(line, { lineStyle: "cloud" }).lineStyle).toBe("dashed");
    const area = {
      ...base,
      shape: { kind: "polygon" as const },
      measure: { kind: "area" as const },
    } as Parameters<typeof restyledStroke>[0];
    expect(restyledStroke(area, { lineStyle: "cloud" }).lineStyle).toBeUndefined();
  });

  it("changes one ending and keeps the other; ignores endings on closed shapes", () => {
    const line = { ...base, shape: { kind: "line" as const, arrowheadStyle: "vShape" as const } };
    expect(restyledStroke(line, { startArrowhead: "diamond" }).shape).toEqual({
      kind: "line",
      startArrowheadStyle: "diamond",
      arrowheadStyle: "vShape",
    });
    expect(restyledStroke(line, { endArrowhead: "none" }).shape).toEqual({ kind: "line" });
    const rect = { ...base, shape: { kind: "rect" as const } };
    expect(restyledStroke(rect, { endArrowhead: "diamond" }).shape).toEqual({ kind: "rect" });
  });

  it("adds, changes and clears a fill on closed shapes but not on lines", () => {
    const rect = { ...base, shape: { kind: "rect" as const } };
    const filled = restyledStroke(rect, { fillColor: "#00ff00" });
    expect(filled.shape).toEqual({ kind: "rect", fillColor: "#00ff00", fillOpacity: 0.3 });
    expect(restyledStroke(filled, { fillOpacity: 1 }).shape).toEqual({
      kind: "rect",
      fillColor: "#00ff00",
      fillOpacity: 1,
    });
    expect(restyledStroke(filled, { fillColor: "none" }).shape).toEqual({ kind: "rect" });
    const line = { ...base, shape: { kind: "line" as const } };
    expect(restyledStroke(line, { fillColor: "#00ff00" }).shape).toEqual({ kind: "line" });
  });
});

describe("fillFields", () => {
  it("fills only rectangles, ellipses and polygons", () => {
    expect(fillFields("ellipse", "#123456", undefined)).toEqual({ fillColor: "#123456", fillOpacity: 0.3 });
    expect(fillFields("polygon", "#123456", 0.6)).toEqual({ fillColor: "#123456", fillOpacity: 0.6 });
    expect(fillFields("line", "#123456", 0.6)).toEqual({});
    expect(fillFields("rect", "none", 0.6)).toEqual({});
  });

  it("puts the fill on a drawn rectangle", () => {
    const stroke = shapeDraftStroke({ ...common, tool: "shape-rect", fillColor: "#ff0000", fillOpacity: 0.6 } as Parameters<typeof shapeDraftStroke>[0]);
    expect(stroke?.shape).toMatchObject({ kind: "rect", fillColor: "#ff0000", fillOpacity: 0.6 });
  });
});

describe("cloud bump size", () => {
  it("keeps a bump size only on a cloud, and leaves out the default", () => {
    expect(cloudFields("cloud", 5)).toEqual({ cloudIntensity: 5 });
    expect(cloudFields("cloud", 2)).toEqual({});
    expect(cloudFields("dashed", 5)).toEqual({});
    expect(cloudFields("cloud", 40)).toEqual({});
  });

  it("saves the bump on a drawn cloud rectangle", () => {
    const stroke = shapeDraftStroke({
      ...common,
      tool: "shape-rect",
      lineStyle: "cloud",
      cloudIntensity: 8,
    } as Parameters<typeof shapeDraftStroke>[0]);
    expect(stroke?.shape).toEqual({ kind: "rect", cloudIntensity: 8 });
    const line = shapeDraftStroke({
      ...common,
      tool: "shape-line",
      lineStyle: "cloud",
      cloudIntensity: 8,
    } as Parameters<typeof shapeDraftStroke>[0]);
    expect(line?.shape).toEqual({ kind: "line" });
  });

  it("changes the bump on a saved cloud but not on a plain shape", () => {
    const ring = [
      { xPct: 0.1, yPct: 0.1 },
      { xPct: 0.3, yPct: 0.1 },
      { xPct: 0.3, yPct: 0.3 },
      { xPct: 0.1, yPct: 0.1 },
    ];
    const base = {
      points: ring,
      geometry: { type: "centerline" as const, segments: [ring] },
      color: "#000000",
      opacity: 1,
      widthPx: 2,
      shape: { kind: "polygon" as const },
    };
    const cloud = { ...base, lineStyle: "cloud" as const };
    expect(restyledStroke(cloud, { cloudIntensity: 3 }).shape).toEqual({ kind: "polygon", cloudIntensity: 3 });
    expect(restyledStroke({ ...cloud, shape: { kind: "polygon" as const, cloudIntensity: 3 } }, { cloudIntensity: 2 }).shape).toEqual({ kind: "polygon" });
    expect(restyledStroke(base, { cloudIntensity: 3 }).shape).toEqual({ kind: "polygon" });
  });
});
