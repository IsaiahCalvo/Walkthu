type Box = { left: number; top: number; width: number; height: number };
export const ROTATION_PILL: { width: number; height: number; gap: number };
export function normalizeTypedDegrees(value: string | number): number | null;
export function computeInputPosition(
  handle: Box,
  host: Box,
  center: { x: number; y: number } | null,
): { left: number; top: number };
