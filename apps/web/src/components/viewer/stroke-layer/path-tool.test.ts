import { describe, expect, it } from "vitest";
import {
  addPathClick,
  constrainPathPoint,
  minPathCorners,
  pathDraftStroke,
  pathPreviewPoints,
} from "./path-tool";

const page = { pageWidth: 1000, pageHeight: 500 };
const style = { color: "#ff0000", widthPx: 3 };

describe("path tool", () => {
  it("starts, extends and finishes on a repeated click", () => {
    let result = addPathClick(null, "shape-polyline", { xPct: 0.1, yPct: 0.1 }, page);
    expect(result).toEqual({
      type: "continue",
      draft: { tool: "shape-polyline", points: [{ xPct: 0.1, yPct: 0.1 }] },
    });
    result = addPathClick(result.draft, "shape-polyline", { xPct: 0.5, yPct: 0.1 }, page);
    expect(result.draft.points).toHaveLength(2);
    const finished = addPathClick(result.draft, "shape-polyline", { xPct: 0.5011, yPct: 0.1 }, page);
    expect(finished).toMatchObject({ type: "finish" });
    expect(finished.draft.points).toHaveLength(2);
  });

  it("requires three distinct clicks for measure-angle and ignores duplicate taps before click 3 (#481)", () => {
    expect(minPathCorners("measure-angle")).toBe(3);
    expect(minPathCorners("measure-length")).toBe(2);
    expect(minPathCorners("measure-area")).toBe(3);

    const p1 = { xPct: 0.3, yPct: 0.9 };
    const p2 = { xPct: 0.45, yPct: 0.9 };
    const p3 = { xPct: 0.45, yPct: 0.74 };
    const c1 = addPathClick(null, "measure-angle", p1, page);
    expect(c1).toEqual({ type: "continue", draft: { tool: "measure-angle", points: [p1] } });
    // Duplicate click on click 1 keeps the draft open instead of finishing early.
    expect(addPathClick(c1.draft, "measure-angle", p1, page)).toEqual(c1);

    const c2 = addPathClick(c1.draft, "measure-angle", p2, page);
    expect(c2).toEqual({ type: "continue", draft: { tool: "measure-angle", points: [p1, p2] } });
    // Duplicate click on click 2 keeps the draft open instead of discarding it.
    expect(addPathClick(c2.draft, "measure-angle", p2, page)).toEqual(c2);

    const c3 = addPathClick(c2.draft, "measure-angle", p3, page);
    expect(c3).toEqual({ type: "finish", draft: { tool: "measure-angle", points: [p1, p2, p3] } });
  });

  it("closes a polygon near its first corner only after three corners", () => {
    let draft = addPathClick(null, "shape-polygon", { xPct: 0.1, yPct: 0.1 }, page).draft;
    draft = addPathClick(draft, "shape-polygon", { xPct: 0.5, yPct: 0.1 }, page).draft;
    // Two corners: a click near the start is just another corner.
    expect(addPathClick(draft, "shape-polygon", { xPct: 0.105, yPct: 0.1 }, page).type).toBe(
      "continue",
    );
    draft = addPathClick(draft, "shape-polygon", { xPct: 0.5, yPct: 0.8 }, page).draft;
    expect(addPathClick(draft, "shape-polygon", { xPct: 0.105, yPct: 0.1 }, page)).toMatchObject({
      type: "finish",
     
    });
  });

  it("snaps an edge to 45 degrees with Shift", () => {
    const snapped = constrainPathPoint({ xPct: 0.1, yPct: 0.1 }, { xPct: 0.5, yPct: 0.12 }, 1000, 500);
    expect(snapped.yPct).toBeCloseTo(0.1, 6);
    const diagonal = constrainPathPoint({ xPct: 0, yPct: 0 }, { xPct: 0.2, yPct: 0.38 }, 1000, 500);
    expect(diagonal.xPct * 1000).toBeCloseTo(diagonal.yPct * 500, 6);
    const preview = pathPreviewPoints(
      { tool: "shape-polyline", points: [{ xPct: 0.1, yPct: 0.1 }] },
      { xPct: 0.5, yPct: 0.12 },
      { ...page, constrain: true },
    );
    expect(preview[1]!.yPct).toBeCloseTo(0.1, 6);
  });

  it("saves a polyline as open ink and a polygon as closed ink", () => {
    const corners = [
      { xPct: 0.1, yPct: 0.1 },
      { xPct: 0.5, yPct: 0.1 },
      { xPct: 0.5, yPct: 0.5 },
    ];
    const open = pathDraftStroke({ draft: { tool: "shape-polyline", points: corners }, ...style });
    expect(open?.points).toEqual(corners);
    expect(open?.shape).toEqual({ kind: "polyline" });
    const closed = pathDraftStroke({ draft: { tool: "shape-polygon", points: corners }, ...style });
    expect(closed?.points).toEqual([...corners, corners[0]]);
    expect(closed?.geometry).toEqual({ type: "centerline", segments: [closed?.points] });
    expect(closed?.shape).toEqual({ kind: "polygon" });
  });

  it("drops a polygon with no area, as the database would", () => {
    expect(
      pathDraftStroke({
        draft: {
          tool: "shape-polygon",
          points: [{ xPct: 0.1, yPct: 0.1 }, { xPct: 0.3, yPct: 0.1 }, { xPct: 0.5, yPct: 0.1 }],
        },
       
        ...style,
      }),
    ).toBeNull();
  });

  it("drops paths too short to keep", () => {
    expect(
      pathDraftStroke({ draft: { tool: "shape-polyline", points: [{ xPct: 0.1, yPct: 0.1 }] }, ...style }),
    ).toBeNull();
    expect(
      pathDraftStroke({
        draft: { tool: "shape-polygon", points: [{ xPct: 0.1, yPct: 0.1 }, { xPct: 0.2, yPct: 0.2 }] },
       
        ...style,
      }),
    ).toBeNull();
  });
});
