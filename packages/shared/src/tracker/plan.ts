// The plan the tracker walks on: walls (soft) per Floor, in metres, and how metres map to a
// Page (xPct/yPct are fractions 0..1, as Node coordinates are).

export type Wall = [number, number, number, number];
export type TrackerFloor = { pageId: string; name: string; level: number; walls?: Wall[] };
export type TrackerPlan = {
  pxPerM: number;
  pageW: number;
  pageH: number;
  originPx: [number, number];
  floorHeightM: number;
  floors: TrackerFloor[];
  /** walls shared by all Floors when a Floor has none of its own */
  walls: Wall[];
  /** false when nobody set the plan's scale (an aerial photo, a sketch): the tracker then works the scale out itself */
  scaleKnown?: boolean;
  /** how far to trust the walls, 0..1: a CAD export is about 0.95, a sketch about 0.35. Default 0.95. */
  wallTrust?: number;
  /** the building's outline in metres, when known. Without it the box around the walls is used. */
  outline?: [number, number][];
};

/** The directions the building's walls run in (radians, 0..PI/2), or null when the plan has no clear grid. */
export function planAxis(walls: Wall[]): number | null {
  const bins = new Float64Array(90);
  let total = 0;
  for (const w of walls) {
    const L = Math.hypot(w[2] - w[0], w[3] - w[1]);
    if (L < 0.5) continue;
    let a = (Math.atan2(w[3] - w[1], w[2] - w[0]) * 180) / Math.PI;
    a = ((a % 90) + 90) % 90;
    bins[Math.floor(a) % 90] += L;
    total += L;
  }
  if (total < 20) return null;
  let best = 0, bestSum = 0;
  for (let i = 0; i < 90; i++) {
    let sum = 0;
    for (let d = -4; d <= 4; d++) sum += bins[(i + d + 90) % 90];
    if (sum > bestSum) {
      bestSum = sum;
      best = i;
    }
  }
  if (bestSum / total < 0.6) return null;
  // weighted mean inside the winning window (wrapping at 90)
  let sx = 0, sy = 0;
  for (let d = -4; d <= 4; d++) {
    const b = (best + d + 90) % 90;
    const ang = ((b + 0.5) * 4 * Math.PI) / 180;
    sx += bins[b] * Math.cos(ang);
    sy += bins[b] * Math.sin(ang);
  }
  return ((Math.atan2(sy, sx) / 4) + Math.PI * 2) % (Math.PI / 2);
}

export function insidePolygon(poly: [number, number][], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function pctToMetres(plan: TrackerPlan, xPct: number, yPct: number): [number, number] {
  return [(xPct * plan.pageW - plan.originPx[0]) / plan.pxPerM, (yPct * plan.pageH - plan.originPx[1]) / plan.pxPerM];
}
export function metresToPct(plan: TrackerPlan, x: number, y: number): [number, number] {
  return [(plan.originPx[0] + x * plan.pxPerM) / plan.pageW, (plan.originPx[1] + y * plan.pxPerM) / plan.pageH];
}
export function floorOfPage(plan: TrackerPlan, pageId: string): number | null {
  const f = plan.floors.find((fl) => fl.pageId === pageId);
  return f ? f.level : null;
}
export function pageOfFloor(plan: TrackerPlan, level: number): string | null {
  return plan.floors.find((f) => f.level === level)?.pageId ?? null;
}

/** Grid index of walls so a step only checks walls near it. */
export class WallIndex {
  private cells = new Map<string, Wall[]>();
  constructor(
    walls: Wall[],
    private cell = 2,
  ) {
    for (const w of walls) {
      const x0 = Math.floor(Math.min(w[0], w[2]) / cell);
      const x1 = Math.floor(Math.max(w[0], w[2]) / cell);
      const y0 = Math.floor(Math.min(w[1], w[3]) / cell);
      const y1 = Math.floor(Math.max(w[1], w[3]) / cell);
      for (let i = x0; i <= x1; i++)
        for (let j = y0; j <= y1; j++) {
          const k = `${i},${j}`;
          const list = this.cells.get(k);
          if (list) list.push(w);
          else this.cells.set(k, [w]);
        }
    }
  }
  /** true if the move from (ax,ay) to (bx,by) passes through a wall */
  crosses(ax: number, ay: number, bx: number, by: number): boolean {
    const c = this.cell;
    const x0 = Math.floor(Math.min(ax, bx) / c);
    const x1 = Math.floor(Math.max(ax, bx) / c);
    const y0 = Math.floor(Math.min(ay, by) / c);
    const y1 = Math.floor(Math.max(ay, by) / c);
    for (let i = x0; i <= x1; i++)
      for (let j = y0; j <= y1; j++) {
        const list = this.cells.get(`${i},${j}`);
        if (!list) continue;
        for (const w of list) if (segmentsCross(ax, ay, bx, by, w[0], w[1], w[2], w[3])) return true;
      }
    return false;
  }
}

export function segmentsCross(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number): boolean {
  const den = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx);
  if (den === 0) return false;
  const ua = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / den;
  const ub = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / den;
  return ua > 0 && ua < 1 && ub >= 0 && ub <= 1;
}
