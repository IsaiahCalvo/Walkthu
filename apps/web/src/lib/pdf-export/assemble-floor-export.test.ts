import { describe, expect, it } from "vitest";
import type { FloorExportAnnotationRecord } from "./assemble-floor-export";
import { assembleFloorExportAnnotations } from "./assemble-floor-export";

function record(overrides: Partial<FloorExportAnnotationRecord> = {}): FloorExportAnnotationRecord {
  const points = [{ xPct: 0, yPct: 0 }, { xPct: 1, yPct: 1 }];
  return {
    id: "00000000-0000-4000-8000-000000000001",
    walkthroughId: "00000000-0000-4000-8000-000000000010",
    floorId: "00000000-0000-4000-8000-000000000020",
    pageIndex: 0,
    kind: "pen",
    stroke: { points, geometry: { type: "centerline", segments: [points] }, color: "#000000", opacity: 1, widthPx: 2 },
    revision: 1,
    ...overrides,
  };
}

describe("assembleFloorExportAnnotations", () => {
  it("maps 0-indexed confirmed records to 1-indexed PDF pages", () => {
    const floorId = record().floorId;
    const result = assembleFloorExportAnnotations([record(), record({ pageIndex: 2, id: "00000000-0000-4000-8000-000000000002" })], floorId);
    expect(Object.keys(result)).toEqual(["1", "3"]);
  });

  it("fails closed on mixed-floor state", () => {
    expect(() => assembleFloorExportAnnotations([record({ floorId: "other" })], record().floorId)).toThrow(/changed floors/i);
  });
});
