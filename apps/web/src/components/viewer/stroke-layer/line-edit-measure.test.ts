import { describe, expect, it } from "vitest";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { scaleFromPreset } from "@/lib/measure/measure-scale";
import { dragLineHandle, editableLine } from "./line-edit";

const points = [
  { xPct: 0.1, yPct: 0.5 },
  { xPct: 0.5, yPct: 0.5 },
];

function measured(kind: "length" | "area"): AnnotationStroke {
  return {
    points,
    geometry: { type: "centerline", segments: [points] },
    color: "#000000",
    opacity: 1,
    widthPx: 2,
    shape: { kind: "line" },
    measure: { kind, scale: scaleFromPreset("1/4") },
  } as unknown as AnnotationStroke;
}

describe("a picked Length has the line's end grabbers (KAL-959, Survey)", () => {
  it("gives a Length its two ends", () => {
    const line = editableLine(measured("length"), 1000, 500);
    expect(line?.start).toEqual({ x: 100, y: 250 });
    expect(line?.end).toEqual({ x: 500, y: 250 });
  });

  it("moves an end and keeps the measure", () => {
    const next = dragLineHandle(measured("length"), 1, { x: 100, y: 0 }, 1000, 500, 1, false);
    expect(next?.points[1]?.xPct).toBeCloseTo(0.6);
    expect(next?.measure?.kind).toBe("length");
  });

  it("moves an end of a Length with no scale yet", () => {
    const stroke = { ...measured("length"), measure: { kind: "length" } } as AnnotationStroke;
    const next = dragLineHandle(stroke, 0, { x: -50, y: 0 }, 1000, 500, 1, false);
    expect(next?.points[0]?.xPct).toBeCloseTo(0.05);
    expect(next?.measure).toEqual({ kind: "length" });
  });

  it("never bends a Length", () => {
    expect(dragLineHandle(measured("length"), 2, { x: 0, y: 40 }, 1000, 500, 1, false)).toBeNull();
  });

  it("leaves other measures without line grabbers", () => {
    expect(editableLine(measured("area"), 1000, 500)).toBeNull();
  });
});
