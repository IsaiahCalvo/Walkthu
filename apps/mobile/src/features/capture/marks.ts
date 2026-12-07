export type MarkPoint = { xPct: number; yPct: number };
export type DrawTool = "pen" | "line" | "arrow" | "callout" | "eraser";
export type MarkStroke = {
  points: MarkPoint[];
  color: string;
  widthPx: number;
  opacity: number;
  shape?: { kind: "line" | "arrow"; arrowheadStyle?: "vShape" };
  text?: { kind: "text" | "callout"; value: string; fontSizePx: number };
  geometry?: { type: "centerline"; segments: MarkPoint[][] };
};

export type PlanMark = {
  id: string;
  walkthrough_id: string;
  floor_id: string;
  page_index: number;
  version: number;
  deleted_at: string | null;
  stroke: MarkStroke;
};

export function markPoint(x: number, y: number): MarkPoint {
  "worklet";
  return { xPct: Math.max(0, Math.min(1, x)), yPct: Math.max(0, Math.min(1, y)) };
}

export function makeStroke(tool: Exclude<DrawTool, "eraser">, path: MarkPoint[], value = ""): MarkStroke {
  const first = path[0]!;
  const last = path[path.length - 1]!;
  const stroke = { points: path, geometry: { type: "centerline" as const, segments: [path] }, color: "#ba4f2c", widthPx: 3, opacity: 1 };
  if (tool === "pen") return stroke;
  if (tool === "line" || tool === "arrow") return { ...stroke, points: [first, last], geometry: { type: "centerline", segments: [[first, last]] }, shape: tool === "arrow" ? { kind: tool, arrowheadStyle: "vShape" } : { kind: tool } };
  const at = first.xPct === last.xPct && first.yPct === last.yPct
    ? markPoint(first.xPct + (first.xPct > 0.7 ? -0.2 : 0.08), first.yPct - 0.05)
    : last;
  const origin = markPoint(Math.min(at.xPct, 0.82), Math.min(at.yPct, 0.94));
  const right = origin.xPct + 0.18;
  const bottom = origin.yPct + 0.06;
  const points = [origin, markPoint(right, origin.yPct), markPoint(right, bottom), markPoint(origin.xPct, bottom), origin];
  const anchor = markPoint(first.xPct < origin.xPct ? origin.xPct : right, origin.yPct + 0.03);
  const knee = markPoint((first.xPct + anchor.xPct) / 2, anchor.yPct);
  return {
    ...stroke,
    points,
    text: { kind: "callout", value, fontSizePx: 16 },
    geometry: { type: "centerline", segments: [points, [first, knee, anchor]] },
  };
}

export function hitMark(stroke: MarkStroke, at: MarkPoint, width: number, height: number) {
  const paths = stroke.geometry?.segments ?? [stroke.points];
  return paths.some((path) => path.some((point, index) => {
    const end = path[index + 1] ?? point;
    const x = (at.xPct - point.xPct) * width;
    const y = (at.yPct - point.yPct) * height;
    const dx = (end.xPct - point.xPct) * width;
    const dy = (end.yPct - point.yPct) * height;
    const length = dx * dx + dy * dy;
    const t = length ? Math.min(1, Math.max(0, (x * dx + y * dy) / length)) : 0;
    return Math.hypot(x - t * dx, y - t * dy) <= 12;
  }));
}
