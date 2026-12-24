import type { HatchPattern } from "@/lib/markup-geometry/hatch";

const BOX = "M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z";

/** Survey's hatch glyphs (src/Icons.jsx, hatchDiagonal to hatchGrid). */
const LINES: Record<HatchPattern, string> = {
  diagonal: "M4 12l8-8M5 19L19 5M12 20l8-8",
  "back-diagonal": "M12 4l8 8M5 5l14 14M4 12l8 8",
  crosshatch: "M4 12l8-8M5 19L19 5M12 20l8-8M12 4l8 8M5 5l14 14M4 12l8 8",
  horizontal: "M4 9.5h16M4 14.5h16",
  vertical: "M9.5 4v16M14.5 4v16",
  grid: "M4 9.5h16M4 14.5h16M9.5 4v16M14.5 4v16",
};

/** One fill pattern, or a struck-out box for none. */
export function HatchIcon({ pattern, size = 18 }: { pattern: HatchPattern | "none"; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={BOX} />
      {pattern === "none" ? <path d="M5 19L19 5" stroke="var(--danger-text)" /> : <path d={LINES[pattern]} />}
    </svg>
  );
}
