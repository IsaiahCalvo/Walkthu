import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import type { StrokePoint } from "./stroke-path";
import type { CalloutLeader } from "./callout-geometry";

export type TextBox = {
  x: number;
  y: number;
  width: number;
  height: number;
  angle: number;
};
export type TextBoxDraft = {
  annotationId?: string;
  kind: "text" | "callout";
  value: string;
  box: TextBox;
  placing?: boolean;
  leader?: CalloutLeader;
  caretPoint?: StrokePoint;
};

export function textBoxFromStroke(
  stroke: AnnotationStroke,
  width: number,
  height: number,
): TextBox | null {
  const points =
    stroke.geometry?.type === "centerline" ? stroke.geometry.segments[0] : null;
  if (!stroke.text || !points || points.length !== 5) return null;
  const [origin, right, , bottom] = points;
  if (!origin || !right || !bottom) return null;
  const dx = (right.xPct - origin.xPct) * width,
    dy = (right.yPct - origin.yPct) * height;
  return {
    x: origin.xPct * width,
    y: origin.yPct * height,
    width: Math.hypot(dx, dy),
    height: Math.hypot(
      (bottom.xPct - origin.xPct) * width,
      (bottom.yPct - origin.yPct) * height,
    ),
    angle: (Math.atan2(dy, dx) * 180) / Math.PI,
  };
}

export function textBoxFromDrag(
  start: StrokePoint,
  end: StrokePoint,
  width: number,
  height: number,
  fontSize: number,
): TextBox {
  const dragged =
    Math.hypot(
      (end.xPct - start.xPct) * width,
      (end.yPct - start.yPct) * height,
    ) > 4;
  const x =
    Math.min(
      dragged ? Math.min(start.xPct, end.xPct) : start.xPct,
      Math.max(0, 1 - 24 / width),
    ) * width;
  const y =
    Math.min(
      dragged ? Math.min(start.yPct, end.yPct) : start.yPct,
      Math.max(0, 1 - (Math.ceil(fontSize * 1.16 * 1.13 + 12)) / height),
    ) * height;
  return {
    x,
    y,
    width: Math.min(
      width - x,
      dragged ? Math.max(24, Math.abs(end.xPct - start.xPct) * width) : 240,
    ),
    height: Math.min(
      height - y,
      Math.max(
        Math.ceil(fontSize * 1.16 * 1.13 + 12),
        dragged ? Math.abs(end.yPct - start.yPct) * height : 0,
      ),
    ),
    angle: 0,
  };
}

export function textBoxPoints(
  box: TextBox,
  width: number,
  height: number,
): StrokePoint[] {
  const rad = (box.angle * Math.PI) / 180,
    cos = Math.cos(rad),
    sin = Math.sin(rad);
  return [
    [0, 0],
    [box.width, 0],
    [box.width, box.height],
    [0, box.height],
    [0, 0],
  ].map(([x, y]) => ({
    xPct: (box.x + x! * cos - y! * sin) / width,
    yPct: (box.y + x! * sin + y! * cos) / height,
  }));
}

export function fitTextBoxHeight(
  box: TextBox,
  desired: number,
  width: number,
  height: number,
): number {
  const rad = (box.angle * Math.PI) / 180,
    cos = Math.cos(rad),
    sin = Math.sin(rad);
  let limit = Infinity;
  for (const start of [
    [box.x, box.y],
    [box.x + box.width * cos, box.y + box.width * sin],
  ]) {
    for (const [p, step, edge] of [
      [start[0]!, -sin, width],
      [start[1]!, cos, height],
    ]) {
      if (step! > 0.00001) limit = Math.min(limit, (edge! - p!) / step!);
      else if (step! < -0.00001) limit = Math.min(limit, -p! / step!);
    }
  }
  return Math.max(1, Math.min(desired, limit));
}
