type HeldPoint = { x: number; y: number };
type HeldFit = {
  kind: string;
  start?: HeldPoint;
  end?: HeldPoint;
  vertices?: ReadonlyArray<HeldPoint>;
  wings?: ReadonlyArray<HeldPoint>;
  angle?: number;
};

export const HELD_SHAPE_SNAP_DEG: number;
export function adjustHeldShape<T extends HeldFit>(
  fit: T,
  grab: HeldPoint | null | undefined,
  point: HeldPoint | null | undefined,
): T & { angle?: number };
export function turnHeldShapeOutline<P extends HeldPoint>(
  points: P[],
  fit: HeldFit | null | undefined,
): HeldPoint[];
