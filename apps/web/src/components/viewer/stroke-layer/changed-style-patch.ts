import type { WalkthroughStrokeStylePatch } from "@/lib/walkthrough-events";
import type { StrokeToolStyle } from "./stroke-style-store";

const KEYS = [
  "color", "widthPx", "opacity", "lineStyle", "startArrowhead", "endArrowhead",
  "fillColor", "fillOpacity", "cloudIntensity", "hatch", "curved",
] as const;

/** What changed between two styles of a shape tool, as a patch for a drawn shape. */
export function changedStylePatch(
  before: StrokeToolStyle,
  after: StrokeToolStyle,
): WalkthroughStrokeStylePatch | null {
  const patch: Record<string, unknown> = {};
  for (const key of KEYS) {
    if (before[key] === after[key]) continue;
    if (after[key] !== undefined) patch[key] = after[key];
    // A colour or a hatch taken away has a word of its own.
    else if (key === "fillColor" || key === "hatch") patch[key] = "none";
  }
  return Object.keys(patch).length > 0 ? (patch as WalkthroughStrokeStylePatch) : null;
}
