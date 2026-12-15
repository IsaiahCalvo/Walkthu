import { expect, it } from "vitest";
import { makeStroke, markPoint } from "./marks";
import { rotateMark, rotationCenter, rotationHandle } from "./markRotation";

const points = [markPoint(.4,.4), markPoint(.6,.6)];
for (const tool of ["pen","highlighter","line","arrow","rectangle","ellipse"] as const) {
  it("preserves the pivot, distances and stored points of " + tool, () => {
    const raw = makeStroke(tool, points);
    if (raw.shape?.kind === "arrow") raw.shape.midpoint = markPoint(.54,.47);
    for (const rotation of [0,90,180,270]) {
      const view = {width: 360, height: 700, rotation};
      const pivot = rotationCenter(raw, view);
      for (const angle of [1, 32.15, 90, 180, 270, 359]) {
        const rotated = rotateMark(raw,angle,view)!;
        const center = rotationCenter(rotated,view);
        expect(center.x).toBeCloseTo(pivot.x);
        expect(center.y).toBeCloseTo(pivot.y);
        expect(rotated.rotationDeg).toBe(angle);
        expect(rotated.geometry!.segments[0]).toBe(rotated.points);
        const unturned = rotateMark(rotated,0,view)!;
        expect(unturned.rotationDeg).toBeUndefined();
        raw.points.forEach((p,i) => {
          expect(unturned.points[i]!.xPct).toBeCloseTo(p.xPct, 9);
          expect(unturned.points[i]!.yPct).toBeCloseTo(p.yPct, 9);
        });
        if (unturned.shape?.kind === "arrow") expect(unturned.shape.midpoint?.xPct).toBeCloseTo(.54);
      }
    }
  });
}
it("refuses clipping and locked marks and keeps a reachable handle at the top edge", () => {
  const view = {width: 360, height: 700, rotation: 0};
  const raw = makeStroke("line", [markPoint(.2,.01),markPoint(.8,.01)]);
  expect(rotateMark(raw,90,view)).toBeNull();
  expect(rotateMark({ ...raw, locked:true },180,view)).toBeNull();
  expect(rotationHandle(raw,view,{x:0,y:0,scale:1},view,view)?.y).toBeGreaterThanOrEqual(22);
});

it("pivots an arrow around the visible curve instead of the chord", () => {
  const view = {width:360, height:700, rotation:0};
  const arrow = makeStroke("arrow", [markPoint(.38,.41),markPoint(.62,.59)]);
  arrow.shape = {kind:"arrow",arrowheadStyle:"vShape",midpoint:markPoint(.58,.31)};
  const center = rotationCenter(arrow,view);
  expect(center.x).toBeCloseTo(180.9);
  expect(center.y).toBeCloseTo(311.28125);
  const rotated = rotateMark(arrow,128,view)!;
  expect(rotationCenter(rotated,view).y).toBeCloseTo(center.y);
});

it("refuses a rotated curve whose visible points would fall off the page", () => {
  const view = {width:360, height:700, rotation:0};
  const arrow = makeStroke("arrow", [markPoint(.2,.3), markPoint(.55,.55)]);
  arrow.shape = {kind:"arrow",arrowheadStyle:"vShape",midpoint:markPoint(.14,.22)};
  expect(rotateMark(arrow,325,view)).toBeNull();
});
