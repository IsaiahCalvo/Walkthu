/**
 * The plan's own lines, for drawing that snaps to them. The page engine holds
 * the PDFs, so it registers how to look one page up; the drawing layer asks by
 * page key and gets null until that page's lines have been read.
 */
export type PlanSnapIndex = {
  /** Points of the upright page, Y down. */
  query(
    x: number,
    y: number,
    tolerance: number,
    options?: { onSegment?: boolean },
  ): { x: number; y: number; kind: "end" | "mid" | "on"; segment: [number, number, number, number] } | null;
};
type Lookup = (pageKey: string) => PlanSnapIndex | null;

let lookup: Lookup | null = null;

export function registerPlanSnap(next: Lookup): () => void {
  lookup = next;
  return () => {
    if (lookup === next) lookup = null;
  };
}

export function planSnapIndex(pageKey: string): PlanSnapIndex | null {
  return lookup?.(pageKey) ?? null;
}
