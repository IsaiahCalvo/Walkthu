/** The smallest box a Redact area drag makes, in px, as Survey's (AreaRedactHost.jsx). */
export const AREA_REDACT_MIN_PX = 4;

/** The dark box under a Redact area drag, as Survey draws it. */
export function AreaRedactBox({ points, width, height }: {
  points: ReadonlyArray<{ xPct: number; yPct: number }>;
  width: number;
  height: number;
}) {
  const xs = points.map(({ xPct }) => xPct * width);
  const ys = points.map(({ yPct }) => yPct * height);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  return (
    <rect
      data-area-redact-preview=""
      x={left}
      y={top}
      width={Math.max(...xs) - left}
      height={Math.max(...ys) - top}
      fill="rgba(0, 0, 0, 0.55)"
      stroke="rgba(220, 38, 38, 0.95)"
      strokeWidth={1.5}
      strokeDasharray="4.5 3"
      pointerEvents="none"
    />
  );
}
