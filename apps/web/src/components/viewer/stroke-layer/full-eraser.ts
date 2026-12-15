import { hitTestStrokePath, strokeHitPaths, type StrokeHitPath } from "../selection/stroke-hit-paths";
import type { CanonicalAnnotationStroke } from "./geometry-eraser";
import type { StrokePoint } from "./stroke-path";

type Point = { x: number; y: number };

function side(a: Point, b: Point, p: Point) {
  return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
}

function near(p: Point, a: Point, b: Point, rr: number) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len)) : 0;
  return (p.x - a.x - dx * t) ** 2 + (p.y - a.y - dy * t) ** 2 <= rr;
}

function hits(path: StrokeHitPath, a: Point, b: Point, radius: number) {
  const r = radius + path.width / 2;
  const { left, top, right, bottom } = path.bounds;
  if (Math.min(a.x, b.x) > right + r || Math.max(a.x, b.x) < left - r ||
      Math.min(a.y, b.y) > bottom + r || Math.max(a.y, b.y) < top - r) return false;

  if (!path.chains) {
    // Pressure ink, scallops and circles use the same Canvas path as picking.
    // Include both ends and overlap the disks even on a fast swipe.
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (r / 2)));
    for (let i = 0; i <= steps; i++) {
      if (hitTestStrokePath(path, a.x + (b.x - a.x) * i / steps, a.y + (b.y - a.y) * i / steps, radius)) return true;
    }
    return false;
  }
  const rr = r * r;
  let winding = 0;
  for (const chain of path.chains) {
    let c = path.fill ? chain.at(-1) : chain[0];
    if (!c) continue;
    for (const d of chain) {
      const ca = side(c, d, a);
      if (path.fill) {
        // A swipe can start and end within one fill. Respect outline holes.
        if (c.y <= a.y && d.y > a.y && ca > 0) winding++;
        if (c.y > a.y && d.y <= a.y && ca < 0) winding--;
      }
      // Interior crossings can have all four endpoints far apart. In every
      // other case a closest pair includes an endpoint, including a tap.
      if ((ca * side(c, d, b) < 0 && side(a, b, c) * side(a, b, d) < 0) ||
          near(a, c, d, rr) || near(b, c, d, rr) || near(c, a, b, rr) || near(d, a, b, rr)) return true;
      c = d;
    }
  }
  return path.fill === "evenodd" ? winding % 2 !== 0 : winding !== 0;
}

export function fullEraserSweep(
  start: StrokePoint, end: StrokePoint, w: number, h: number, radius: number, cloudScale: number,
) {
  const a = { x: start.xPct * w, y: start.yPct * h };
  const b = { x: end.xPct * w, y: end.yPct * h };
  const valid = w > 0 && h > 0 && radius > 0 && [a.x, a.y, b.x, b.y, radius].every(Number.isFinite);
  return (stroke: CanonicalAnnotationStroke) =>
    valid && !stroke.locked && stroke.opacity > 0 &&
    strokeHitPaths(stroke, w, h, cloudScale, "erase").some((path) => hits(path, a, b, radius));
}
