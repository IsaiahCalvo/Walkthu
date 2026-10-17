import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { calculateCalloutConnection } from "../survey/utils/calloutGeometry";
import {
  textBoxFromStroke,
  textBoxPoints,
  type TextBox,
} from "./text-box-geometry";
import type { StrokePoint } from "./stroke-path";

export type CalloutLeader = { tip: StrokePoint; knee: StrokePoint };
const bounded = (n: number) => Math.max(0, Math.min(1, n));
const pct = (x: number, y: number, w: number, h: number): StrokePoint => ({
  xPct: bounded(x / w),
  yPct: bounded(y / h),
});

export function calloutFromDrag(
  start: StrokePoint,
  end: StrokePoint,
  width: number,
  height: number,
): { box: TextBox; leader: CalloutLeader } {
  // Survey's creation gesture: 120×32 page units, a 10px tip exclusion and
  // a knee 40px along the direction from the arrow to the textbox centre.
  const bw = Math.min(120, width),
    bh = Math.min(32, height),
    clearance = 10;
  const ax = start.xPct * width,
    ay = start.yPct * height;
  let x = end.xPct * width,
    y = end.yPct * height;
  const fx0 = ax - bw - clearance,
    fx1 = ax + clearance;
  const fy0 = ay - bh - clearance,
    fy1 = ay + clearance;
  if (x > fx0 && x < fx1 && y > fy0 && y < fy1) {
    const distances = [x - fx0, fx1 - x, y - fy0, fy1 - y];
    const side = distances.indexOf(Math.min(...distances));
    if (side === 0) x = fx0;
    else if (side === 1) x = fx1;
    else if (side === 2) y = fy0;
    else y = fy1;
  }
  x = Math.max(0, Math.min(width - bw, x));
  y = Math.max(0, Math.min(height - bh, y));
  const dx = x + bw / 2 - ax,
    dy = y + bh / 2 - ay;
  const distance = Math.hypot(dx, dy) || 1;
  return {
    box: { x, y, width: bw, height: bh, angle: 0 },
    leader: {
      tip: start,
      knee: pct(
        ax + (dx / distance) * 40,
        ay + (dy / distance) * 40,
        width,
        height,
      ),
    },
  };
}

export function calloutLeader(
  stroke: AnnotationStroke,
): CalloutLeader | undefined {
  const segment =
    stroke.geometry?.type === "centerline"
      ? stroke.geometry.segments[1]
      : undefined;
  return stroke.text?.kind === "callout" && segment?.length === 3
    ? { knee: segment[1]!, tip: segment[2]! }
    : undefined;
}

export function calloutBoxStroke(stroke: AnnotationStroke): AnnotationStroke {
  return stroke.text?.kind === "callout" &&
    stroke.geometry?.type === "centerline"
    ? {
        ...stroke,
        geometry: {
          type: "centerline",
          segments: [stroke.geometry.segments[0]!],
        },
      }
    : stroke;
}

export function calloutSegments(
  box: TextBox,
  leader: CalloutLeader | undefined,
  width: number,
  height: number,
): StrokePoint[][] {
  const rectangle = textBoxPoints(box, width, height);
  if (!leader) return [rectangle];
  // Route in the box's local axes so the same Survey math works after rotation.
  const angle = (-box.angle * Math.PI) / 180,
    cos = Math.cos(angle),
    sin = Math.sin(angle);
  const local = (point: StrokePoint) => {
    const x = point.xPct * width - box.x,
      y = point.yPct * height - box.y;
    return { x: x * cos - y * sin, y: x * sin + y * cos };
  };
  const connection = calculateCalloutConnection(
    0,
    0,
    box.width,
    box.height,
    local(leader.knee),
    local(leader.tip),
  );
  const global = (point: { x: number; y: number }) =>
    pct(
      box.x + point.x * cos + point.y * sin,
      box.y - point.x * sin + point.y * cos,
      width,
      height,
    );
  return [
    rectangle,
    [
      global(connection.line1Start),
      global(connection.effectiveKnee),
      leader.tip,
    ],
  ];
}

export function updateCalloutPart(
  stroke: AnnotationStroke,
  part: "tip" | "knee" | "box",
  point: StrokePoint,
  width: number,
  height: number,
): AnnotationStroke | null {
  const box = textBoxFromStroke(stroke, width, height),
    leader = calloutLeader(stroke);
  if (!box || !leader) return null;
  if (part === "box") {
    box.x = Math.max(0, Math.min(width - box.width, point.xPct * width));
    box.y = Math.max(0, Math.min(height - box.height, point.yPct * height));
  } else leader[part] = point;
  const segments = calloutSegments(box, leader, width, height);
  return {
    ...stroke,
    points: segments[0]!,
    geometry: { type: "centerline", segments },
  };
}
