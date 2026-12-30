import { describe, expect, it } from "vitest";
import { ARROWHEAD_STYLES, normalizeAnnotationStroke } from "@/lib/annotation-mutation";
import { arrowheadParts, calloutHeadParts, calloutHeadSize, calloutHeadStroke, pathArrowheads, shaftBetweenHeads } from "./arrowheads";
import { cloudCommands, cloudPathData, cloudRing, isCloudStroke, sampleCloudCommands } from "./cloud";

const square = [
  { x: 0, y: 0 },
  { x: 200, y: 0 },
  { x: 200, y: 100 },
  { x: 0, y: 100 },
  { x: 0, y: 0 },
];

describe("clouds", () => {
  it("draws a curved line's cloud from corner to corner, not a tiny crown on each step of the curve", () => {
    const dense = Array.from({ length: 25 }, (_, i) => ({ x: i * 8, y: i < 12 ? i * 4 : 96 - i * 4 }));
    const curved = { kind: "polyline", spline: { step: 12 } };
    expect(cloudRing(dense, curved)).toEqual([dense[0], dense[12], dense[24]]);
    const crowns = (points: { x: number; y: number }[]) =>
      cloudCommands("polyline", points, 2, 2, 1)!.filter((command) => command[0] === "C").length;
    expect(crowns(cloudRing(dense, curved))).toBeLessThan(crowns(dense));
    // Points that don't fit the step, and shapes with no curve, stay as they are.
    expect(cloudRing(dense.slice(1), curved)).toHaveLength(24);
    expect(cloudRing(dense, { kind: "polygon" })).toHaveLength(25);
  });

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
    // The tip is the line's end; the back is 6.2 line widths in, 7.2 across.
    expect(Math.max(...solid.points.map((point) => point.x))).toBeCloseTo(100);
    expect(Math.min(...solid.points.map((point) => point.x))).toBeCloseTo(100 - 6.2 * 2);
    expect(Math.max(...solid.points.map((point) => point.y))).toBeCloseTo(3.6 * 2);
  });

  it("stops the line at the back of a closed head and runs it to the tip of an open one", () => {
    const line = [{ x: 0, y: 0 }, { x: 95, y: 0 }, { x: 100, y: 0 }];
    expect(shaftBetweenHeads(line, "none", "vShape", 2)).toEqual(line);
    const [from, to, ...rest] = shaftBetweenHeads(line, "openCircle", "solidTriangle", 2);
    expect(rest).toHaveLength(0);
    expect(from!.x).toBeCloseTo(4.9 * 2);
    expect(to!.x).toBeCloseTo(100 - 6.2 * 2);
  });

  it("puts the start head on point 0", () => {
    const parts = pathArrowheads([{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 100, y: 0 }], "openCircle", "vShape", 2);
    expect(parts).toHaveLength(2);
    expect(parts[0]).toMatchObject({ type: "circle", cx: 4.4, r: 4.4 });
    expect(parts[1]).toMatchObject({ type: "poly", closed: false });
  });

  it("sizes a callout's head at max(8 pt, 3 x width), its middle on the tip", () => {
    expect(calloutHeadSize(1)).toBe(8);
    expect(calloutHeadSize(5)).toBe(15);
    expect(calloutHeadSize(2, 4 / 3)).toBeCloseTo(32 / 3);
    const [solid] = calloutHeadParts("solidTriangle", { x: 100, y: 0 }, { x: 0, y: 0 }, 1);
    if (solid?.type !== "poly") throw new Error("expected a polygon");
    expect(Math.max(...solid.points.map((point) => point.x))).toBeCloseTo(100 + 16 / 3);
  });

  // KAL-1060: a head never takes more than 3/8 of its line, so a short arrow has a small one.
  const headLength = (length: number, style: (typeof ARROWHEAD_STYLES)[number] = "vShape") => {
    const [part] = pathArrowheads([{ x: 0, y: 0 }, { x: length, y: 0 }], "none", style, 2);
    if (part?.type !== "poly") throw new Error("expected a polygon");
    const xs = part.points.map((point) => point.x);
    return Math.max(...xs) - Math.min(...xs);
  };

  it("grows a head with its line, then holds it", () => {
    const sizes = [6, 12, 24, 48, 200, 400].map((length) => headLength(length));
    for (let i = 1; i < sizes.length; i += 1) expect(sizes[i]).toBeGreaterThanOrEqual(sizes[i - 1]! - 1e-9);
    for (const length of [6, 12, 24]) expect(headLength(length)).toBeLessThanOrEqual(length * 0.375 + 1e-9);
    expect(headLength(12)).toBeCloseTo(headLength(6) * 2);
    expect(headLength(400)).toBeCloseTo(headLength(200));
  });

  it("measures the whole run, not the last leg, and shows a sample at full size", () => {
    const bent = [{ x: 0, y: 0 }, { x: 196, y: 0 }, { x: 200, y: 0 }];
    expect(pathArrowheads(bent, "none", "vShape", 2)).toEqual(
      pathArrowheads([{ x: 0, y: 0 }, { x: 200, y: 0 }], "none", "vShape", 2),
    );
    const short = [{ x: 0, y: 0 }, { x: 12, y: 0 }];
    expect(pathArrowheads(short, "none", "vShape", 2, null)).toEqual(
      arrowheadParts("vShape", short[1]!, short[0]!, 2),
    );
  });

  it("keeps line between two heads", () => {
    const line = [{ x: 0, y: 0 }, { x: 10, y: 0 }];
    const [from, to] = shaftBetweenHeads(line, "solidTriangle", "solidTriangle", 3);
    expect(to!.x - from!.x).toBeGreaterThan(2);
  });

  it("holds a callout's head to its leg, with a thinner outline", () => {
    expect(calloutHeadSize(1, 1, 8)).toBeCloseTo(3);
    expect(calloutHeadStroke([{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 90, y: 0 }], 0.5)).toBeCloseTo(0.75);
    expect(calloutHeadStroke([{ x: 0, y: 0 }, { x: 80, y: 0 }], 0.5)).toBe(2);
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
