import { expect, it } from "vitest";
import {
  inversePageViewPoint,
  pageViewPoint,
  pageViewSize,
} from "@/lib/page-view-transform";
import { newTextGeometry } from "./new-text-geometry";
import { textBoxFromDrag, textBoxPoints } from "./text-box-geometry";
import { calloutFromDrag } from "./callout-geometry";
it("creates upright text and callouts in the displayed page's coordinates after a turn", () => {
  for (const rotation of [undefined, 90, 180, 270] as const)
    for (const kind of ["text", "callout"] as const) {
      const view = { rotation },
        size = pageViewSize(800, 600, view),
        start = { xPct: 0.2, yPct: 0.4 },
        end = { xPct: 0.55, yPct: 0.25 };
      const restore = (p: typeof start) => {
        const point = inversePageViewPoint({ x: p.xPct, y: p.yPct }, view);
        return { xPct: point.x, yPct: point.y };
      };
      const actual = newTextGeometry(
          kind,
          restore(start),
          restore(end),
          800,
          600,
          16,
          rotation,
        ),
        expected =
          kind === "callout"
            ? calloutFromDrag(start, end, size.width, size.height)
            : { box: textBoxFromDrag(start, end, size.width, size.height, 16) };
      const corners = textBoxPoints(actual.box, 800, 600).map((p) =>
          pageViewPoint({ x: p.xPct, y: p.yPct }, view),
        ),
        expectedCorners = textBoxPoints(expected.box, size.width, size.height);
      corners.forEach((p, i) => {
        expect(p.x).toBeCloseTo(expectedCorners[i].xPct);
        expect(p.y).toBeCloseTo(expectedCorners[i].yPct);
      });
      if (kind === "callout" && actual.leader && "leader" in expected) {
        for (const part of ["tip", "knee"] as const) {
          const p = actual.leader[part],
            shown = pageViewPoint({ x: p.xPct, y: p.yPct }, view);
          expect(shown.x).toBeCloseTo(expected.leader[part].xPct);
          expect(shown.y).toBeCloseTo(expected.leader[part].yPct);
        }
      }
    }
});
