import { cloudOutline } from "./cloudOutline";
import type { MarkPoint, MarkStroke } from "./marks";

type Ending = "none" | "solidTriangle" | "openTriangle" | "openCircle" | "vShape" | "rOpenArrow" |
  "rClosedArrow" | "horizontalLine" | "diamond" | "square" | "slash";

export type LineShape = {
  kind: "line" | "arrow" | "polyline";
  midpoint?: MarkPoint;
  arrowheadStyle?: Ending;
  startArrowheadStyle?: Ending;
};

type Head = { points: MarkPoint[]; closed?: boolean; filled?: boolean; circle?: { cx: number; cy: number; r: number } };

// Match web's visibleLineSegments. A saved midpoint is on the curve,
// not the control point. Use the same samples for paint, tips and hits.
function visiblePaths(stroke: MarkStroke) {
  const paths = stroke.geometry?.segments ?? [stroke.points];
  const middle = stroke.shape && "midpoint" in stroke.shape ? stroke.shape.midpoint : undefined;
  if (!middle || paths[0]?.length !== 2) return paths;
  const start = paths[0][0]!, end = paths[0][1]!;
  const curve = Array.from({ length: 33 }, (_, index) => {
    const t = index / 32, u = 1 - t;
    const interpolate = (a: number, b: number, m: number) => u * a + t * b + 4 * t * u * (m - (a + b) / 2);
    return {
      xPct: interpolate(start.xPct, end.xPct, middle.xPct),
      yPct: interpolate(start.yPct, end.yPct, middle.yPct),
    };
  });
  return [curve, ...paths.slice(1)];
}

// Same page-point dimensions as web's markup-geometry/arrowheads. A head never
// takes more than 3/8 of its line (Survey's HEAD_LENGTH_SHARE), so a short
// arrow has a small one.
// Rotate in page points, then convert back to fractions for the eraser.
// Do not clamp: an ending at the page edge should clip, not change shape.
export function markLines(stroke: MarkStroke, width: number, height: number) {
  const paths = cloudOutline(stroke, width, height) ?? visiblePaths(stroke);
  const heads: Head[] = [];
  const shaft = paths[0];
  const shape = stroke.shape;
  if (!shaft || shaft.length < 2 || !shape || width <= 0 || height <= 0 ||
      !(shape.kind === "line" || shape.kind === "polyline" || shape.kind === "arrow")) return { paths, heads };

  const run = shaft.reduce((total, point, index) => index === 0 ? 0 : total +
    Math.hypot((point.xPct - shaft[index - 1]!.xPct) * width, (point.yPct - shaft[index - 1]!.yPct) * height), 0);

  function add(style: Ending | undefined, tip: MarkPoint, from: MarkPoint) {
    if (!style || style === "none") return;
    const dx = (tip.xPct - from.xPct) * width, dy = (tip.yPct - from.yPct) * height;
    const length = Math.hypot(dx, dy);
    if (!(length > 0)) return;
    const cos = dx / length, sin = dy / length;
    const size = Math.min(Math.max(8, 3 * stroke.widthPx), 0.375 * run), half = size / 2;
    const at = (x: number, y: number) => ({
      xPct: tip.xPct + (x * cos - y * sin) / width,
      yPct: tip.yPct + (x * sin + y * cos) / height,
    });
    const cos30 = Math.cos(Math.PI / 6);
    switch (style) {
      case "solidTriangle":
      case "openTriangle":
        heads.push({ points: [at(-size / 3, -half), at(2 * size / 3, 0), at(-size / 3, half)],
          closed: true, filled: style === "solidTriangle" });
        break;
      case "openCircle":
        heads.push({ points: [], circle: { cx: tip.xPct * width, cy: tip.yPct * height, r: half } });
        break;
      case "vShape":
        heads.push({ points: [at(-size * cos30, half), tip, at(-size * cos30, -half)] });
        break;
      case "rOpenArrow":
      case "rClosedArrow": {
        const filled = style === "rClosedArrow";
        const back = (filled ? 4.85 : 5.6 * cos30) * size / 8;
        heads.push({ points: [at(0, -0.35 * size), at(-back, 0), at(0, 0.35 * size)], closed: filled, filled });
        break;
      }
      case "horizontalLine":
        heads.push({ points: [at(0, half), at(0, -half)] });
        break;
      case "diamond":
        heads.push({ points: [at(half, 0), at(0, half), at(-half, 0), at(0, -half)], closed: true });
        break;
      case "square":
        heads.push({ points: [at(-half, -half), at(half, -half), at(half, half), at(-half, half)], closed: true });
        break;
      case "slash":
        heads.push({ points: [at(-half / 2, cos30 * half), at(half / 2, -cos30 * half)] });
        break;
    }
  }

  add(shape.startArrowheadStyle, shaft[0]!, shaft[1]!);
  // Old arrows have a separate three-point path containing the actual head.
  add(shape.arrowheadStyle, shaft[shaft.length - 1]!, shaft[shaft.length - 2]!);
  return { paths, heads };
}
