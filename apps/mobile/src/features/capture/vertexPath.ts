import type { MarkPoint } from "./marks";

// Keep the web mutation contract: at least three distinct corners and
// non-zero signed area for a polygon, two different points for a polyline.
// The input can be an unfinished path or a closed ring.
export function validVertices(kind: "polygon" | "polyline", points: MarkPoint[]) {
  const distinct = new Set(points.map(p => p.xPct + ":" + p.yPct));
  if (kind === "polyline") return distinct.size >= 2;
  if (distinct.size < 3) return false;
  let twiceArea = 0;
  for (let i = 0; i < points.length; ++i) {
    const a = points[i]!, b = points[(i + 1) % points.length]!;
    twiceArea += a.xPct * b.yPct - b.xPct * a.yPct;
  }
  return Math.abs(twiceArea) > 1e-10;
}
