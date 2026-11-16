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
};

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
