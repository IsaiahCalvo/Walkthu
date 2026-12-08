import { describe, expect, it } from "vitest";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { buildMarkupRows, filterMarkupRows, groupMarkupRows, markupKind } from "./markups-model";

// #781: the Arrow tool saves a line with an end head, and the Annotations
// list filed it under Lines as "Line", so a search for "arrow" found nothing.
function mark(id: string, shape: NonNullable<AnnotationRecord["stroke"]["shape"]>): AnnotationRecord {
  return {
    id,
    walkthrough_id: "w",
    floor_id: "floor-1",
    pageIndex: 0,
    kind: "pen",
    stroke: {
      points: [
        { xPct: 0.1, yPct: 0.1 },
        { xPct: 0.5, yPct: 0.1 },
      ],
      color: "#ff0000",
      opacity: 1,
      widthPx: 2,
      shape,
    },
    updated_at: "2026-12-08T00:00:00.000Z",
  };
}

describe("arrows in the Annotations list", () => {
  it("lists a line with an end head as an Arrow", () => {
    expect(markupKind(mark("a", { kind: "line", arrowheadStyle: "vShape" }))).toBe("arrow");
  });

  it("lists a line with only a start head as an Arrow", () => {
    expect(markupKind(mark("a", { kind: "line", startArrowheadStyle: "solidTriangle" }))).toBe("arrow");
  });

  it("keeps a plain line, or one whose heads are None, as a Line", () => {
    expect(markupKind(mark("l", { kind: "line" }))).toBe("line");
    expect(markupKind(mark("l", { kind: "line", arrowheadStyle: "none", startArrowheadStyle: "none" }))).toBe("line");
  });

  it("keeps older arrows saved with their own kind as Arrows", () => {
    expect(markupKind(mark("o", { kind: "arrow" }))).toBe("arrow");
  });

  it("does not turn a polyline with a head into an Arrow", () => {
    expect(markupKind(mark("p", { kind: "polyline", arrowheadStyle: "vShape" }))).toBe("polyline");
  });

  it("groups it under Arrows and a search for arrow finds it", () => {
    const rows = buildMarkupRows(
      { "floor-1:0": [mark("a", { kind: "line", arrowheadStyle: "vShape" }), mark("l", { kind: "line" })] },
      { sheetNumbers: new Map([["floor-1:0", 1]]) },
    );
    expect(rows.find((row) => row.id === "a")?.kindLabel).toBe("Arrow");
    expect(filterMarkupRows(rows, { query: "arrow" }).map((row) => row.id)).toEqual(["a"]);
    expect(groupMarkupRows(rows).map((group) => [group.label, group.rows.map((row) => row.id)])).toEqual([
      ["Lines", ["l"]],
      ["Arrows", ["a"]],
    ]);
  });
});
