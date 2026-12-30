import { HATCH_PATTERN_IDS, type HatchPattern } from "@/lib/markup-geometry/hatch";
import { hatchIconLines } from "@/vendor/survey-viewer/src/utils/hatchLines.js";

const BOX = "M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z";

/** Spaced by the code that hatches a shape, as Survey's icons are. */
const LINES = Object.fromEntries(HATCH_PATTERN_IDS.map((id) => [id, hatchIconLines(id).join("")])) as Record<HatchPattern, string>;

/** One fill pattern, or a struck-out box for none. */
export function HatchIcon({ pattern, size = 18 }: { pattern: HatchPattern | "none"; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={BOX} />
      {pattern === "none" ? <path d="M5 19L19 5" stroke="var(--danger-text)" /> : <path d={LINES[pattern]} />}
    </svg>
  );
}
