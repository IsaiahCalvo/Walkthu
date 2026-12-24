import { describe, expect, it } from "vitest";
import type { CanonicalAnnotationStroke } from "@/lib/annotation-mutation";
import { mapSourceAnnotation, mapSourceAnnotations } from "./annotation-mapping";

const p = (xPct: number, yPct: number) => ({ xPct, yPct });

function centerline(
  segments: CanonicalAnnotationStroke["points"][] = [[p(0, 0), p(1, 1)]],
  partial: Partial<CanonicalAnnotationStroke> = {},
): CanonicalAnnotationStroke {
  return {
    points: segments.flat(),
    geometry: { type: "centerline", segments },
    color: "#000000",
    opacity: 1,
    widthPx: 2,
    ...partial,
  };
}

function source(stroke: CanonicalAnnotationStroke, id = "a") {
  return { id, kind: "pen" as const, stroke };
}

describe("mapSourceAnnotation", () => {
  it("puts a mark's Subject and Note on one of its parts, and on none when it has no words", () => {
    const rect = [[p(0.1, 0.2), p(0.8, 0.2), p(0.8, 0.7), p(0.1, 0.7), p(0.1, 0.2)]];
    const shape = { kind: "rect", fillColor: "#00ff00", fillOpacity: 0.5 } as const;
    const words = mapSourceAnnotation(source(centerline(rect, { shape, subject: "Fire door", note: "Check" })))
      .flatMap((part) => (part.words ? [part.words] : []));
    expect(words).toEqual([{ subject: "Fire door", note: "Check" }]);
    expect(mapSourceAnnotation(source(centerline(rect, { shape }))).some((part) => part.words)).toBe(false);
  });

  it("preserves disconnected pen/highlighter centerlines as ink paths", () => {
    const stroke = centerline([
      [p(0, 0), p(0.2, 0.2)],
      [p(0.8, 0.8), p(1, 1)],
    ], { opacity: 0.4 });
    const [mapped] = mapSourceAnnotation({ ...source(stroke), kind: "highlighter" });
    expect(mapped).toMatchObject({ type: "ink", opacity: 0.4 });
    if (mapped?.type === "ink") expect(mapped.paths).toHaveLength(2);
  });

  it.each([
    ["line", "line"],
    ["arrow", "ink"],
    ["rect", "ink"],
    ["ellipse", "ink"],
  ] as const)("maps %s shape marker to %s", (kind, expected) => {
    const segments = kind === "arrow"
      ? [[p(0.1, 0.2), p(0.8, 0.7)], [p(0.7, 0.6), p(0.8, 0.7), p(0.7, 0.8)]]
      : kind === "rect"
        ? [[p(0.1, 0.2), p(0.8, 0.2), p(0.8, 0.7), p(0.1, 0.7), p(0.1, 0.2)]]
        : kind === "ellipse"
          ? [[p(0.1, 0.45), p(0.45, 0.2), p(0.8, 0.45), p(0.45, 0.7), p(0.1, 0.45)]]
          : [[p(0.1, 0.2), p(0.8, 0.7)]];
    const [mapped] = mapSourceAnnotation(source(centerline(segments, { shape: { kind } })));
    expect(mapped?.type).toBe(expected);
    if (kind !== "line" && mapped?.type === "ink") expect(mapped.paths).toEqual(segments);
  });

  it("exports disconnected no-hole outlines with deterministic names", () => {
    const ring = [p(0.1, 0.1), p(0.4, 0.1), p(0.4, 0.4), p(0.1, 0.1)];
    const mapped = mapSourceAnnotation(source({
      points: ring,
      geometry: { type: "outline", polygons: [[ring], [[p(0.6, 0.6), p(0.9, 0.6), p(0.9, 0.9), p(0.6, 0.6)]]] },
      color: "#000000",
      opacity: 1,
      widthPx: 2,
    }, "123"));
    expect(mapped.map((item) => item.id)).toEqual(["123", "123:outline:1"]);
    // The outline is the ink's own edge: a line on it would thicken the mark.
    expect(mapped.map((item) => item.type === "polygon" && item.strokeWidthPx)).toEqual([0, 0]);
  });

  it("maps stored text and callout boxes to native free text", () => {
    const box = [p(0.1, 0.2), p(0.5, 0.2), p(0.5, 0.3), p(0.1, 0.3), p(0.1, 0.2)];
    const [mapped] = mapSourceAnnotation(source(centerline([box], {
      text: { kind: "callout", value: "Check this wall", fontSizePx: 18 },
      color: "#ef4444",
      opacity: 0.8,
    })));
    expect(mapped).toEqual({
      type: "text",
      id: "a",
      leftPct: 0.1,
      topPct: 0.2,
      widthPct: 0.4,
      heightPct: 0.09999999999999998,
      value: "Check this wall",
      fontSizePx: 18,
      color: "#ef4444",
      opacity: 0.8,
      callout: true,
      lineHeight: 1.13,
    });
  });

  it("joins a hole the eraser left to the outer ring, running the other way", () => {
    const outer = [p(0, 0), p(1, 0), p(1, 1), p(0, 1)];
    const hole = [p(0.2, 0.2), p(0.4, 0.2), p(0.4, 0.4), p(0.2, 0.4)];
    const [mapped] = mapSourceAnnotation(source({
      points: outer,
      geometry: { type: "outline", polygons: [[outer, hole]] },
      color: "#000000",
      opacity: 1,
      widthPx: 2,
    }));
    expect(mapped?.type === "polygon" && mapped.rings).toEqual([[
      p(0, 0),
      p(0.2, 0.2), p(0.2, 0.4), p(0.4, 0.4), p(0.4, 0.2), p(0.2, 0.2),
      p(0, 0), p(1, 0), p(1, 1), p(0, 1),
    ]]);
  });

  it("rejects empty geometry instead of returning a partial export", () => {
    expect(() => mapSourceAnnotations([source(centerline([[]]))])).toThrow(/unsupported geometry/i);
  });

  it("exports a pen tap (one point) as a dot, as the screen draws it", () => {
    const [ink] = mapSourceAnnotation(source(centerline([[p(0.3691, 0.4634)]])));
    expect(ink).toMatchObject({ type: "ink", strokeWidthPx: 2 });
    const [path] = (ink as { paths: { xPct: number; yPct: number }[][] }).paths;
    expect(path).toHaveLength(2);
    expect(path![0]).toEqual(p(0.3691, 0.4634));
    expect(path![1]!.yPct).toBe(0.4634);
    expect(Math.abs(path![1]!.xPct - 0.3691)).toBeLessThan(1e-5);
  });
});
