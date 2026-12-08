import { describe, expect, it } from "vitest";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { buildMarkupRows } from "./markups-model";

// Tester note on PR 989: a picture's dot in Annotations showed black, the
// default colour of the frame it is drawn on. Survey shows no ink colour for
// a picture, so its dot is the quiet grey (color null).
function mark(id: string, stroke: Partial<AnnotationRecord["stroke"]>): AnnotationRecord {
  return {
    id,
    walkthrough_id: "w",
    floor_id: "floor-1",
    pageIndex: 0,
    kind: "pen",
    stroke: {
      points: [
        { xPct: 0.1, yPct: 0.1 },
        { xPct: 0.3, yPct: 0.1 },
        { xPct: 0.3, yPct: 0.3 },
        { xPct: 0.1, yPct: 0.3 },
        { xPct: 0.1, yPct: 0.1 },
      ],
      color: "#000000",
      opacity: 1,
      widthPx: 1,
      ...stroke,
    },
    updated_at: "2026-12-08T00:00:00.000Z",
  };
}

describe("an image row's dot", () => {
  it("has no colour for a picture, and keeps a drawn mark's colour", () => {
    const picture = mark("pic", { image: { src: "data:image/png;base64,AAAA", width: 80, height: 80 } } as Partial<AnnotationRecord["stroke"]>);
    const box = mark("box", { color: "#e07a5e" });
    const rows = buildMarkupRows({ "floor-1:0": [picture, box] }, { sheetNumbers: new Map([["floor-1:0", 1]]) });
    expect(rows.find((r) => r.id === "pic")?.color).toBeNull();
    expect(rows.find((r) => r.id === "box")?.color).toBe("#e07a5e");
  });
});
