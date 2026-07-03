import { describe, expect, it } from "vitest";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import {
  assembleFloorExportAnnotations,
  floorHasExportableAnnotations,
  type FloorExportAnnotationRecord,
} from "./assemble-floor-export";

function record(
  overrides: Partial<FloorExportAnnotationRecord> & { id: string },
): FloorExportAnnotationRecord {
  const stroke: AnnotationStroke = {
    points: [
      { xPct: 0, yPct: 0 },
      { xPct: 1, yPct: 1 },
    ],
    color: "#000000",
    opacity: 1,
    widthPx: 2,
  };
  return {
    id: overrides.id,
    floor_id: overrides.floor_id ?? "floor-a",
    pageIndex: overrides.pageIndex ?? 0,
    kind: overrides.kind ?? "pen",
    stroke: overrides.stroke ?? stroke,
  };
}

describe("assembleFloorExportAnnotations", () => {
  it("maps 0-indexed page keys to 1-indexed export pages", () => {
    const byKey = {
      "floor-a:0": [record({ id: "a", pageIndex: 0 })],
      "floor-a:2": [record({ id: "b", pageIndex: 2 })],
    };
    const result = assembleFloorExportAnnotations(byKey, "floor-a");
    expect(Object.keys(result).sort()).toEqual(["1", "3"]);
    expect(result[1]).toHaveLength(1);
    expect(result[3]![0]!.id).toBe("b");
  });

  it("ignores annotations belonging to other floors", () => {
    const byKey = {
      "floor-a:0": [record({ id: "a", floor_id: "floor-a" })],
      "floor-b:0": [record({ id: "b", floor_id: "floor-b" })],
    };
    const result = assembleFloorExportAnnotations(byKey, "floor-a");
    expect(result[1]).toHaveLength(1);
    expect(result[1]![0]!.id).toBe("a");
  });

  it("drops unmappable strokes", () => {
    const byKey = {
      "floor-a:0": [
        record({ id: "ok" }),
        record({
          id: "bad",
          stroke: {
            points: [{ xPct: 0.5, yPct: 0.5 }],
            color: "#000",
            opacity: 1,
            widthPx: 1,
          },
        }),
      ],
    };
    const result = assembleFloorExportAnnotations(byKey, "floor-a");
    expect(result[1]).toHaveLength(1);
    expect(result[1]![0]!.id).toBe("ok");
  });

  it("floorHasExportableAnnotations reflects presence", () => {
    const byKey = { "floor-a:0": [record({ id: "a" })] };
    expect(floorHasExportableAnnotations(byKey, "floor-a")).toBe(true);
    expect(floorHasExportableAnnotations(byKey, "floor-z")).toBe(false);
  });
});
