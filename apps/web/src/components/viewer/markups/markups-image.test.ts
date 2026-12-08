import { describe, expect, it } from "vitest";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { buildMarkupRows, filterMarkupRows, groupMarkupRows, markupKind } from "./markups-model";

// Tester note on PR 986 (Nightly insert-image): a picture added to the page
// was listed in Annotations as "Rectangle", the frame it is drawn on.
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

const picture = mark("img", {
  shape: { kind: "rect" },
  image: { src: "data:image/png;base64,AAAA", width: 80, height: 80 },
});
const box = mark("box", { shape: { kind: "rect" } });

describe("pictures in the Annotations list", () => {
  it("lists a picture as an Image, not the Rectangle it is drawn on", () => {
    expect(markupKind(picture)).toBe("image");
    expect(markupKind(box)).toBe("rect");
  });

  it("groups it under Images and a search for image finds it", () => {
    const rows = buildMarkupRows({ "floor-1:0": [picture, box] }, { sheetNumbers: new Map([["floor-1:0", 1]]) });
    expect(rows.find((row) => row.id === "img")?.kindLabel).toBe("Image");
    expect(filterMarkupRows(rows, { query: "image" }).map((row) => row.id)).toEqual(["img"]);
    expect(groupMarkupRows(rows).map((group) => [group.label, group.rows.map((row) => row.id)])).toEqual([
      ["Images", ["img"]],
      ["Rectangles", ["box"]],
    ]);
  });
});
