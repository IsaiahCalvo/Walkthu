import { expect, it } from "vitest";
import {
  pageViewPoint,
  inversePageViewPoint,
  inversePageViewDelta,
  pageViewMatrix,
  pageViewSize,
  type PageViewTransform,
} from "./page-view-transform";
it("mirrors horizontally in the displayed page after turning it", () => {
  expect(
    pageViewPoint({ x: 0.2, y: 0.3 }, { rotation: 90, mirrorH: true }),
  ).toEqual({ x: 0.30000000000000004, y: 0.2 });
});
it("keeps pointer, drag and page bounds aligned for every turn and mirror", () => {
  for (const rotation of [undefined, 90, 180, 270] as const)
    for (const mirrorH of [undefined, true] as const)
      for (const mirrorV of [undefined, true] as const) {
        const view: PageViewTransform = { rotation, mirrorH, mirrorV },
          point = { x: 0.2, y: 0.7 },
          shown = pageViewPoint(point, view),
          restored = inversePageViewPoint(shown, view);
        expect(restored.x).toBeCloseTo(point.x);
        expect(restored.y).toBeCloseTo(point.y);
        const matrix = pageViewMatrix(800, 600, view),
          size = pageViewSize(800, 600, view);
        expect(
          matrix[0] * point.x * 800 + matrix[2] * point.y * 600 + matrix[4],
        ).toBeCloseTo(shown.x * size.width);
        expect(
          matrix[1] * point.x * 800 + matrix[3] * point.y * 600 + matrix[5],
        ).toBeCloseTo(shown.y * size.height);
        const delta = inversePageViewDelta(0.1, 0.2, view),
          origin = inversePageViewPoint({ x: 0, y: 0 }, view),
          end = inversePageViewPoint({ x: 0.1, y: 0.2 }, view);
        expect(delta).toEqual({ x: end.x - origin.x, y: end.y - origin.y });
      }
});
