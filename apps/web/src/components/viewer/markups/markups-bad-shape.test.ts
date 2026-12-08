import { describe, expect, it } from "vitest";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { buildMarkupRows, groupMarkupRows, markupKind } from "./markups-model";

// PR 993 tester note: a stroke whose shape was a string, not an object,
// crashed the whole viewer ("Couldn't load walkthrough") in groupMarkupRows.
// A stroke the list can't read is now listed as a Pen stroke.
function mark(id: string, stroke: Record<string, unknown>, kind = "pen"): AnnotationRecord {
  return {
    id,
    walkthrough_id: "w",
    floor_id: "floor-1",
    pageIndex: 0,
    kind,
    stroke: {
      points: [
        { xPct: 0.1, yPct: 0.1 },
        { xPct: 0.3, yPct: 0.3 },
      ],
      color: "#e07a5e",
      opacity: 1,
      widthPx: 1,
      ...stroke,
    },
    updated_at: "2026-12-08T00:00:00.000Z",
  } as unknown as AnnotationRecord;
}

describe("a stroke the Annotations list can't read", () => {
  it("lists a string shape or an unknown shape kind as Pen, without throwing", () => {
    const stringShape = mark("s", { shape: "rect" });
    const oddKind = mark("o", { shape: { kind: "star" } });
    const oddAnnotationKind = mark("k", {}, "laser");
    expect(markupKind(stringShape)).toBe("pen");
    expect(markupKind(oddKind)).toBe("pen");
    expect(markupKind(oddAnnotationKind)).toBe("pen");

    const rows = buildMarkupRows(
      { "floor-1:0": [stringShape, oddKind, oddAnnotationKind] },
      { sheetNumbers: new Map([["floor-1:0", 1]]) },
    );
    const groups = groupMarkupRows(rows);
    expect(groups.map((g) => [g.kind, g.label, g.rows.length])).toEqual([["pen", "Pen strokes", 3]]);
  });

  it("still reads a good shape", () => {
    expect(markupKind(mark("r", { shape: { kind: "rect" } }))).toBe("rect");
  });
});
