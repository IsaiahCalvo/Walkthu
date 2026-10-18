import {
  inversePageViewPoint,
  pageViewPoint,
  pageViewSize,
  type PageViewTransform,
} from "@/lib/page-view-transform";
import { calloutFromDrag, type CalloutLeader } from "./callout-geometry";
import { textBoxFromDrag, type TextBox } from "./text-box-geometry";
import type { StrokePoint } from "./stroke-path";
export function newTextGeometry(
  kind: "text" | "callout",
  start: StrokePoint,
  end: StrokePoint,
  width: number,
  height: number,
  fontSize: number,
  rotation: PageViewTransform["rotation"],
): { box: TextBox; leader?: CalloutLeader } {
  const view = { rotation },
    size = pageViewSize(width, height, view);
  const turn = (point: StrokePoint) => {
    const turned = pageViewPoint({ x: point.xPct, y: point.yPct }, view);
    return { xPct: turned.x, yPct: turned.y };
  };
  const draft =
    kind === "callout"
      ? calloutFromDrag(turn(start), turn(end), size.width, size.height)
      : {
          box: textBoxFromDrag(
            turn(start),
            turn(end),
            size.width,
            size.height,
            fontSize,
          ),
        };
  if (!rotation) return draft;
  const restore = (point: { x: number; y: number }) =>
    inversePageViewPoint(point, view);
  const origin = restore({
      x: draft.box.x / size.width,
      y: draft.box.y / size.height,
    }),
    right = restore({
      x: (draft.box.x + draft.box.width) / size.width,
      y: draft.box.y / size.height,
    });
  const leader = "leader" in draft ? draft.leader : undefined;
  const restorePoint = (point: StrokePoint) => {
    const restored = restore({ x: point.xPct, y: point.yPct });
    return { xPct: restored.x, yPct: restored.y };
  };
  return {
    box: {
      ...draft.box,
      x: origin.x * width,
      y: origin.y * height,
      angle:
        (Math.atan2(
          (right.y - origin.y) * height,
          (right.x - origin.x) * width,
        ) *
          180) /
        Math.PI,
    },
    ...(leader
      ? {
          leader: {
            tip: restorePoint(leader.tip),
            knee: restorePoint(leader.knee),
          },
        }
      : {}),
  };
}
