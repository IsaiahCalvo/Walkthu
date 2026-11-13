import { describe, expect, it } from "vitest";
import { ARROWHEAD_STYLES, normalizeAnnotationStroke } from "@/lib/annotation-mutation";
import { arrowheadParts, arrowheadSize, pathArrowheads } from "./arrowheads";
import { cloudCommands, cloudPathData, isCloudStroke, sampleCloudCommands } from "./cloud";

const square = [
  { x: 0, y: 0 },
  { x: 200, y: 0 },
  { x: 200, y: 100 },
  { x: 0, y: 100 },
  { x: 0, y: 0 },
];

describe("clouds", () => {
  it("draws Survey crowns around each closed shape and along a polyline", () => {
    for (const kind of ["rect", "ellipse", "polygon"] as const) {
      const commands = cloudCommands(kind, square, 2, 2, 1)!;
      expect(commands[0]![0]).toBe("M");
      expect(commands.some((command) => command[0] === "C")).toBe(true);
    }
    const open = cloudCommands("polyline", [{ x: 0, y: 0 }, { x: 100, y: 50 }, { x: 200, y: 0 }], 2, 2, 1)!;
    expect(open.length).toBeGreaterThan(2);
  });

  it("makes bigger scallops at a higher bump and per point of page scale", () => {
    const crowns = (intensity: number, scale: number) =>
      cloudCommands("rect", square, intensity, 2, scale)!.filter((command) => command[0] === "C").length;
    expect(crowns(4, 1)).toBeLessThan(crowns(2, 1));
    expect(crowns(2, 2)).toBeLessThan(crowns(2, 1));
  });

  it("refuses shapes with too few corners", () => {
    expect(cloudCommands("polygon", [{ x: 0, y: 0 }, { x: 10, y: 0 }], 2, 2, 1)).toBeNull();
    expect(cloudCommands("ellipse", [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }], 2, 2, 1)).toBeNull();
  });

  it("flattens crowns to polylines and SVG path data", () => {
    const commands = cloudCommands("rect", square, 2, 2, 1)!;
    const paths = sampleCloudCommands(commands);
    expect(paths.length).toBeGreaterThan(0);
    expect(paths.every((path) => path.length >= 2)).toBe(true);
    expect(cloudPathData(commands).startsWith("M ")).toBe(true);
  });

  it("knows which strokes are clouds", () => {
    const geometry = { type: "centerline" as const, segments: [[{ xPct: 0, yPct: 0 }]] };
    expect(isCloudStroke({ lineStyle: "cloud", shape: { kind: "rect" }, geometry })).toBe(true);
    expect(isCloudStroke({ lineStyle: "cloud", shape: { kind: "line" }, geometry })).toBe(false);
    expect(isCloudStroke({ lineStyle: "dashed", shape: { kind: "rect" }, geometry })).toBe(false);
  });
});

describe("arrowheads", () => {
  it("draws every style except none, pointing out of the line", () => {
    for (const style of ARROWHEAD_STYLES) {
      const parts = arrowheadParts(style, { x: 100, y: 0 }, { x: 0, y: 0 }, 2);
      expect(parts.length).toBe(style === "none" ? 0 : 1);
    }
    const [solid] = arrowheadParts("solidTriangle", { x: 100, y: 0 }, { x: 0, y: 0 }, 2);
    expect(solid).toMatchObject({ type: "poly", closed: true, filled: true });
    if (solid?.type !== "poly") throw new Error("expected a polygon");
    // The point sits past the tip on the line's own axis.
    expect(Math.max(...solid.points.map((point) => point.x))).toBeGreaterThan(100);
    expect(solid.points.every((point) => Math.abs(point.y) <= arrowheadSize(2) / 2 + 1e-9)).toBe(true);
  });

  it("sizes heads at max(8, 3 × width) and puts the start head on point 0", () => {
    expect(arrowheadSize(1)).toBe(8);
    expect(arrowheadSize(5)).toBe(15);
    const parts = pathArrowheads([{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 100, y: 0 }], "openCircle", "vShape", 2);
    expect(parts).toHaveLength(2);
    expect(parts[0]).toMatchObject({ type: "circle", cx: 0, cy: 0 });
    expect(parts[1]).toMatchObject({ type: "poly", closed: false });
  });
});

describe("stroke validation for clouds and endings", () => {
  const ring = [
    { xPct: 0.1, yPct: 0.1 },
    { xPct: 0.3, yPct: 0.1 },
    { xPct: 0.3, yPct: 0.3 },
    { xPct: 0.1, yPct: 0.3 },
    { xPct: 0.1, yPct: 0.1 },
  ];
  const line = [
    { xPct: 0.1, yPct: 0.1 },
    { xPct: 0.3, yPct: 0.3 },
  ];
  const base = (segment: typeof ring, extra: object) => ({
    points: segment,
    geometry: { type: "centerline", segments: [segment] },
    color: "#ff0000",
    opacity: 1,
    widthPx: 2,
    ...extra,
  });

  it("keeps a cloud on a rectangle and refuses one on a line", () => {
    const rect = normalizeAnnotationStroke(base(ring, { lineStyle: "cloud", shape: { kind: "rect", cloudIntensity: 3 } }));
    expect(rect.ok && rect.value.lineStyle).toBe("cloud");
    expect(rect.ok && rect.value.shape).toEqual({ kind: "rect", cloudIntensity: 3 });
    expect(normalizeAnnotationStroke(base(line, { lineStyle: "cloud", shape: { kind: "line" } })).ok).toBe(false);
    expect(normalizeAnnotationStroke(base(line, { lineStyle: "cloud" })).ok).toBe(false);
    expect(normalizeAnnotationStroke(base(ring, { lineStyle: "cloud", shape: { kind: "rect", cloudIntensity: 30 } })).ok).toBe(false);
  });

  it("keeps endings on a line, drops none, and refuses them on a rectangle", () => {
    const withHeads = normalizeAnnotationStroke(
      base(line, { shape: { kind: "line", arrowheadStyle: "solidTriangle", startArrowheadStyle: "none" } }),
    );
    expect(withHeads.ok && withHeads.value.shape).toEqual({ kind: "line", arrowheadStyle: "solidTriangle" });
    expect(normalizeAnnotationStroke(base(ring, { shape: { kind: "rect", arrowheadStyle: "diamond" } })).ok).toBe(false);
    expect(normalizeAnnotationStroke(base(line, { shape: { kind: "line", arrowheadStyle: "rocket" } })).ok).toBe(false);
  });
});
